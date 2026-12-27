# iPhone : vérifier l'authentification et le verrou à la main

> À dérouler avant de livrer un changement de l'authentification, du code PIN, de Face ID ou du widget, sur un iPhone de préférence : le simulateur imite Face ID mais ne protège pas la clé comme l'appareil.
> Les scénarios suivent le parcours de l'utilisateur. Le code derrière est décrit dans [auth-state-machine.md](auth-state-machine.md).

## 1. Inscription — onboarding complet

**Workflow** : Ouvrir l'app pour la première fois > S'inscrire à la 3e étape > Terminer l'onboarding

**Détail technique** :
```
OnboardingFlow (7 étapes) :
  1. WelcomeStep       → Écran d'accueil
  2. FirstNameStep     → Prénom
  3. RegistrationStep  → Email + mot de passe (8+ chars, 1+ chiffre)
  4. IncomeStep        → Revenus
  5. ChargesStep       → Dépenses
  6. SavingsStep       → Épargne
     PIN + clé de récupération (n° 2), par-dessus l'aperçu
  7. BudgetPreviewStep → Aperçu du budget généré
```
Avec Apple ou Google, l'inscription est sautée, et le prénom aussi quand le fournisseur le donne.

À l'inscription puis à la fin de l'onboarding :
1. `AuthService.signup()` → Supabase crée le compte
2. Session sauvegardée par le SDK Supabase dans le Keychain régulier
3. `completeOnboarding()` (dernière étape) → sauvegarde `last_used_email` + `hasReturningUser = true`
4. `PostAuthResolver.resolve()` → `.authenticated` → création du budget, entrée directe dans l'app

**Critères** :
- L'inscription crée immédiatement une session (pas d'email de confirmation)
- `last_used_email` est persisté dans le Keychain (survit à la désinstallation, sert d'indicateur "returning user")
- Le code PIN est demandé avant l'aperçu du budget (n° 2), et la fin de l'onboarding entre directement dans l'app

## 2. Configuration du code PIN et création du budget

**Workflow** : Onboarding (n° 1), après l'épargne > PinSetupView > Saisir un code PIN (4 chiffres) > Sauvegarder la recovery key > Voir l'aperçu du budget > Arriver sur le dashboard

**Détail technique** :
1. PinSetupView → l'utilisateur crée son PIN (4 chiffres)
2. Dérivation PBKDF2-SHA256 (600k iterations) → clé client 256 bits
3. Le PIN n'est **jamais stocké**, seule la clé dérivée est conservée
4. Validation de la clé avec le serveur (endpoint key_check)
5. Stockage de la clé client dans le Keychain régulier + cache mémoire
6. Génération de la recovery key (52 caractères) → l'utilisateur doit la sauvegarder
7. Retour à l'aperçu du budget
8. Dernière étape de l'onboarding : création du template + budget du mois courant, puis entrée dans l'app

**Critères** :
- Le PIN n'est jamais stocké, seule la clé dérivée est conservée
- La recovery key doit être sauvegardée avant de continuer
- Le template "Mois standard" et le budget du mois courant sont créés
- Si la création du budget échoue deux fois de suite : toast « Erreur lors de la création du budget », puis alerte « Petit souci de connexion » avec « Réessayer »
- Face ID est proposé à l'entrée dans l'app (n° 3)

## 3. Activation de Face ID après le setup du PIN

**Workflow** : Après le setup PIN (n° 2) > iOS demande Face ID

**Détail technique** :
- `enterAuthenticated(context: .pinSetup)` → `runEnrollmentPipeline(context:hasActiveModal:)` ne propose Face ID que si :
  1. Le contexte le permet (`allowsAutomaticEnrollment` : tous sauf `.directAuthenticated`)
  2. L'utilisateur n'a pas désactivé Face ID lui-même (`enrollmentPolicy.userExplicitlyDisabled == false`)
  3. Aucune modale recovery n'est visible (`recoveryFlowCoordinator.isModalActive == false`)
- `BiometricManager.enable(source:reason:)` vérifie ensuite (par ordre) : appareil compatible Face ID / Touch ID, Face ID pas déjà activé, aucun prompt en cours
- Visage reconnu → `biometric.enable(source: .automatic, reason: "pin_setup")` :
  1. Prompt Face ID via `BiometricService.authenticate()`
  2. Sauvegarde de la clé client dans le Keychain biométrique
  3. `biometricEnabled = true` → persisté dans le Keychain via `BiometricPreferenceStore`
- Demande refusée ou fermée → aucun changement, l'utilisateur devra saisir son PIN à chaque retour
- Face ID ne touche pas à la session : elle reste celle du SDK Supabase, sous la clé `sb-<ref>-auth-token` du Keychain régulier

**Critères** :
- La demande d'iOS apparaît d'elle-même si Face ID est disponible et pas encore activé, sans écran Pulpe avant elle
- Visage reconnu : Face ID est configuré, seule la clé client est sauvée dans le Keychain biométrique
- Demande refusée : pas d'activation, PIN requis à chaque retour ; la demande réapparaît à la prochaine saisie du PIN
- Stockage biométrique protégé par `SecAccessControl(.biometryCurrentSet)` + `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`

## 4. Connexion email/mot de passe

**Workflow** : Écran de login > Saisir email + mot de passe > "Se connecter"

**Détail technique** :
- Champs email + mot de passe avec toggle oeil (afficher/masquer)
- "Mot de passe oublié ?" → `ForgotPasswordSheet`
- `AuthService.login(email, password)` → session sauvée par le SDK Supabase dans le Keychain régulier
- Email sauvegardé dans le Keychain (`last_used_email`) pour pré-remplissage au prochain login
- `resolvePostAuth()` route selon l'état du vault

**Critères** :
- Les champs ne sont pas effacés en cas d'erreur de connexion
- Le bouton "Se connecter" est désactivé tant que l'email n'est pas valide ou que le mot de passe fait moins de 8 caractères
- Après login réussi : PIN setup si premier login, PIN entry sinon
- "Nouveau sur Pulpe ? Créer un compte" renvoie vers l'onboarding
- En cas d'échec, l'erreur s'affiche dans la langue de l'app

## 5. Saisie du code PIN — connexion et erreurs

**Workflow** : Après connexion email/mot de passe (n° 4) ou retour dans l'app > Écran de saisie du PIN

**Détail technique** :
1. Le 4e chiffre lance la vérification, sans bouton à toucher
2. `getSalt()` → `deriveClientKey(pin, salt, iterations)` → `validateKey(clientKeyHex)`
3. Si valide : `store(clientKeyHex)` → cache + Keychain régulier → `completePinEntry()` → `transitionToAuthenticated()`
4. Si invalide : chiffres effacés, l'erreur reste affichée jusqu'au chiffre suivant
5. Aucune limite de tentatives côté client
6. Rate limiting côté serveur uniquement (`.rateLimited`)

**Critères** :
- PIN correct : transition vers le dashboard
- PIN incorrect : message "Ce code ne semble pas correct. Réessaie.", chiffres effacés
- Erreur réseau : "Erreur de connexion, réessaie"
- Rate limited (serveur) : "Trop de tentatives, patiente un moment"
- Sel ou nombre d'itérations invalide : "Erreur de sécurité, contacte le support"
- Pas de compteur de tentatives restantes visible
- Pas de lockout progressif côté client
- Actions disponibles : "Code PIN oublié ?" (recovery), "Se déconnecter" (logout), bouton Face ID du pavé (si biométrie activée)

## 6. Proposition d'activation de Face ID après saisie du PIN

**Workflow** : Saisie du PIN réussie (n° 5) > iOS demande Face ID

**Détail technique** :
- `enterAuthenticated(context: .pinEntry)` déclenche `runEnrollmentPipeline(context:hasActiveModal:)` (mêmes règles que le n° 3)
- Si une modale recovery key est visible au moment de la transition, la demande est différée jusqu'à la fermeture de la modale

**Critères** :
- La demande n'apparaît que si la biométrie n'est pas encore activée et que l'appareil est compatible
- Si l'utilisateur refuse, elle réapparaît à la prochaine saisie du PIN (pas de blocage permanent)
- Si un flow recovery key est en cours au moment du PIN, la demande attend la fin du flow (voir `RecoveryFlowState.isModalActive`)
- Même flow `biometric.enable(source: .automatic)` qu'au n° 3

## 7. Relance à froid avec Face ID activé

**Workflow** : Être connecté avec Face ID activé > Fermer l'app > Rouvrir l'app

**Détail technique** :
1. `checkAuthState()` charge `biometricEnabled` depuis le Keychain
2. `clearSession()` efface la clé client du Keychain régulier + cache (empêche un bypass avec une clé périmée)
3. `StartupCoordinator` valide uniquement la session persistée par le SDK Supabase
4. `resolvePostAuth()` route vers la saisie du PIN puisque la clé client de session a été effacée
5. L'écran du PIN demande Face ID une fois en s'ouvrant

**Critères** :
- Session Supabase valide : écran PIN directement, sans repasser par le login, avec une seule demande Face ID
- Face ID réussi : entrée dans l'app ; annulé : le PIN et le bouton Face ID du pavé restent disponibles
- Session absente ou expirée : aucune demande Face ID, écran de login avec "Ta session a expiré, connecte-toi avec ton mot de passe". La clé client biométrique est effacée, le réglage reste : Face ID revient après le prochain PIN

## 8. Verrouillage après grace period en arrière-plan

**Workflow** : Être authentifié > Mettre l'app en arrière-plan > Attendre >= 30 secondes (`AppConfiguration.backgroundGracePeriod`) > Revenir dans l'app

**Détail technique** :
1. `handleEnterBackground()` enregistre `backgroundDate = Date()`
2. Au retour : `backgroundLockApplies(authState:)` vérifie `elapsed >= 30s && authState == .authenticated`
3. `prepareForForeground()` active `isRestoringSession = true` (affiche le PrivacyShield, empêche le flash de contenu)
4. `handleEnterForeground()` :
   a. Demande au serveur s'il est en maintenance (n° 22)
   b. `clearCache()` efface la clé client en mémoire
   c. Si biométrique activée → Face ID lit la clé client (`biometric.resolveKey()`), que le serveur valide
   d. Si Face ID réussit → reprise transparente
   e. Si Face ID échoue, est annulé ou ne répond pas dans le délai (`AppConfiguration.foregroundUnlockTimeout`) → `authState = .needsPinEntry`
5. `AppRuntimeCoordinator.handleScenePhaseChange()` orchestre le cycle foreground/background et, si l'app est déverrouillée, appelle `loadIfNeeded()` sur `CurrentMonthStore` et `BudgetListStore`

**Critères** :
- L'écran de saisie du code PIN est affiché (pas le login)
- Si la biométrie est activée, Face ID se déclenche automatiquement **avant** d'afficher le PIN pad
- Si Face ID réussit, retour au dashboard instantanément (pas de flash du PIN pad)
- Si Face ID échoue/annulé, l'utilisateur peut saisir son PIN manuellement
- L'écran du PIN ne redemande pas Face ID de lui-même ; son bouton reste en bas à gauche du pavé
- La navigation est préservée (l'utilisateur revient où il était)

## 9. Retour avant la grace period — pas de verrouillage

**Workflow** : Être authentifié > Mettre l'app en arrière-plan > Revenir avant 30 secondes

**Critères** :
- L'utilisateur reste authentifié
- Pas de demande de code PIN ni de Face ID
- Le mois en cours et la liste des budgets sont relus si leur dernière lecture date de plus de 30 secondes (`loadIfNeeded()`)

## 10. Écran de confidentialité (app switcher)

**Workflow** : Être authentifié > Quitter l'app > Ouvrir le sélecteur d'apps (app switcher)

**Critères** :
- Un voile flou recouvre l'écran : les formes se devinent, aucun montant ne se lit dans l'aperçu de l'app switcher, même à la plus grande taille de texte
- L'écran disparaît quand l'app revient au premier plan
- Activé quand l'app passe en arrière-plan (`scenePhase == .background`) ET (`authenticated` OU `needsPinEntry`)
- Une notification, le centre de contrôle ou le sélecteur d'apps ouvert directement depuis Pulpe ne l'activent pas : l'écran reste lisible

## 11. Déconnexion avec biométrie activée

**Workflow** : Être connecté avec Face ID activé > Se déconnecter

**Détail technique** :
1. `authService.logout(scope: .local)` appelle `supabase.auth.signOut` et révoque le refresh token courant
2. `biometric.disable()` efface la clé client biométrique et passe `biometricEnabled` à `false`
3. `clearSession()` efface la clé client du cache et du Keychain régulier
4. Nettoyage UI : `currentUser = nil`, navigation reset, données du widget effacées

**Critères** :
- `signOut(scope: .local)` est appelé
- Le refresh token courant est révoqué côté serveur
- La clé client est effacée : mémoire, Keychain régulier et copie biométrique
- Face ID est désactivé jusqu'à une nouvelle activation après reconnexion
- Au prochain lancement, aucune réentrée Face ID n'est possible (n° 13)
- Aucun message « Ta session a expiré » n'apparaît
- Les données du widget sont effacées

## 12. Déconnexion sans biométrie

**Workflow** : Être connecté sans biométrie > Se déconnecter

**Détail technique** :
1. Même chemin que le n° 11 : `supabase.auth.signOut(scope: .local)`
2. La clé client est effacée, et sa copie biométrique aussi s'il en restait une

**Critères** :
- `signOut(scope: .local)` est appelé → le refresh token est révoqué côté serveur
- La session Supabase et la clé client sont effacées (copie biométrique comprise)
- L'écran de login est affiché (`hasReturningUser == true`, basé sur `last_used_email`)
- Aucun message « Ta session a expiré » n'apparaît
- Les données du widget sont effacées

## 13. Reconnexion après déconnexion

**Workflow** : S'être déconnecté (n° 11) > Rouvrir l'app

**Critères** :
- `biometricEnabled == false`
- Plus aucune session Supabase sur l'appareil : rien ne permet de la restaurer
- L'écran de login est affiché
- Après connexion puis PIN réussis, Face ID peut être réactivé selon la politique d'enrollment

## 14. Reconnexion après déconnexion — biométrie désactivée

**Workflow** : S'être déconnecté (n° 12) > Rouvrir l'app

**Critères** :
- `biometricEnabled == false` → `authState = .unauthenticated`
- Si `hasReturningUser == true` (basé sur `last_used_email`) → `LoginView` affichée
- Email pré-rempli avec le dernier email utilisé (sauvegardé dans le Keychain via `last_used_email`)
- Après login réussi : `resolvePostAuth()` → `.needsPinEntry` (clé client absente)
- PinEntryView affichée sans bouton Face ID tant que la biométrie n'a pas été réactivée

## 15. Kill de l'app et relance

**Workflow** : Être authentifié > Forcer la fermeture de l'app (swipe up dans l'app switcher) > Rouvrir l'app

**Détail technique** :
1. Le process est tué → cache mémoire perdu
2. Keychain régulier : session Supabase (`sb-<ref>-auth-token`) + clé client **présentes** (pas effacées par le kill)
3. Keychain biométrique : clé client biométrique **présente**
4. `checkAuthState()` commence par `clearSession()` → efface la clé client du Keychain régulier + cache
5. `StartupCoordinator` vérifie la session persistée par le SDK Supabase
6. Si session valide → `resolvePostAuth()` → écran PIN directement
7. Si session invalide → clé client biométrique effacée, puis LoginView ou OnboardingFlow selon `last_used_email`

**Critères** :
- Session valide : **écran PIN directement** (pas de login), qui demande Face ID une fois s'il est activé
- Session invalide + email sauvegardé : écran de login
- Session invalide + pas d'email : écran d'onboarding
- Les données ne sont pas perdues (API est la source de vérité)
- La navigation est réinitialisée (l'utilisateur arrive sur l'onglet "Accueil")

## 16. Désinstallation et réinstallation

**Workflow** : Être authentifié > Désinstaller l'app > Réinstaller depuis l'App Store ou TestFlight > Ouvrir l'app

**Détail technique** — ce qui survit à la désinstallation :

| Élément Keychain | Survit | Raison |
|------------------|--------|--------|
| `biometric_enabled` (préférence) | **Oui** | Keychain régulier persiste après désinstall |
| `last_used_email` | **Oui** | Keychain régulier persiste (sert d'indicateur "returning user") |
| `sb-<ref>-auth-token` (session Supabase) | **Oui** | Keychain régulier persiste, effacée à la réinstallation par `clearKeychainIfReinstalled()` |
| `access_token` / `refresh_token` | **Oui** | Anciens emplacements : plus rien ne les écrit, l'app les efface seulement |
| `client_key` | **Oui** | Keychain régulier persiste |
| `biometric_client_key` | **Oui** | Keychain biométrique persiste |

Ce qui est **perdu** :
- `UserDefaults` (effacé par iOS à la désinstallation)
- Cache mémoire, fichiers app (Documents/, Caches/)

**Critères** :
- `clearKeychainIfReinstalled()` détecte la réinstallation (`pulpe-has-launched-before` absent des `UserDefaults`) et efface tout le Keychain (`clearAllData()`) + `biometricEnabled = false` + `hasReturningUser = false`
- Aucune ancienne session ni configuration Face ID n'est restaurée après cette purge
- L'onboarding est affiché depuis le début

## 17. Désactivation de Face ID

**Workflow** : Compte > Sécurité > Couper l'interrupteur Face ID > « Désactiver »

**Détail technique** :
1. `enrollmentPolicy.markUserExplicitlyDisabled()` → retient le refus de l'utilisateur
2. `clientKeyManager.disableBiometric()` → efface `biometric_client_key` du Keychain
3. `biometricEnabled = false` → persisté dans le Keychain via `BiometricPreferenceStore`

**Critères** :
- La clé client biométrique est effacée du Keychain
- Au prochain lancement et au prochain retour d'arrière-plan, seul le PIN est demandé
- Le bouton Face ID disparaît du pavé de l'écran du PIN
- La demande d'activation ne réapparaît plus d'elle-même : Face ID se réactive dans Compte > Sécurité

## 18. Code PIN oublié

**Workflow** : Écran de saisie du PIN > "Code PIN oublié ?" > Saisir la recovery key > Créer un nouveau PIN > Confirmer

**Critères** :
- La recovery key est validée côté serveur
- Un nouveau PIN est configuré (nouveau clientKey dérivé, re-chiffrement des données)
- Une nouvelle recovery key est générée et affichée ; l'ancienne ne fonctionne plus
- Si la biométrie était activée, la clé client biométrique est sauvée de nouveau ; sinon Face ID est proposé (n° 3)

## 19. Réinitialisation du mot de passe

**Workflow** : LoginView > "Mot de passe oublié ?" > Saisir email > Recevoir deep link par email > Cliquer le lien > `ResetPasswordFlowView` s'ouvre en sheet > Saisir le nouveau mot de passe > Valider

**Détail technique** :
1. `ForgotPasswordSheet` → `AuthService.requestPasswordReset(email:)` → Supabase envoie un universal link `https://app.pulpe.app/reset-password`
2. Le routeur iOS accepte uniquement HTTPS + `app.pulpe.app` + `/reset-password`, puis `PulpeApp` ouvre `.resetPassword(url:)`
3. `AuthService.beginPasswordRecovery(from: url)` crée une session de recovery Supabase
4. `AuthService.updatePassword(newPassword)` met à jour le mot de passe
5. `completePasswordResetFlow()` :
   a. `authService.logout(scope: .global)` → révoque toutes les sessions
   b. `biometric.disable()` → efface `biometric_client_key` et passe `biometricEnabled` à `false`
   c. `clientKeyManager.clearSession()` → efface le client key (cache + Keychain)
   d. `resetSession(.passwordReset)` → vide les stores et ramène à l'écran de login

**Critères** :
- Si l'utilisateur est déjà connecté, écran du PIN compris, et touche le lien : il est ignoré silencieusement (pas de déconnexion surprise)
- La session et la clé client sont effacées, Face ID est désactivé (`biometricEnabled = false`)
- Les données du widget sont effacées
- L'utilisateur est redirigé vers l'écran de login avec un toast "Mot de passe réinitialisé, reconnecte-toi"
- L'utilisateur doit se reconnecter et saisir son PIN (la biométrie est à reconfigurer)
- Le dernier email utilisé (`last_used_email`) est **préservé** dans le Keychain (intentionnel : permet le pré-remplissage au prochain login après reset)
- Si l'utilisateur ferme la feuille après l'ouverture du lien : même nettoyage, sans toast de succès
- Lien expiré ou déjà utilisé : écran "Ce lien n'est plus valable", qui propose d'en demander un nouveau

## 20. Expiration de session en cours d'utilisation

**Workflow** : Être authentifié > La session expire (token invalide côté serveur)

**Détail technique** :
- **Rafraîchissement automatique** : le SDK Supabase rafraîchit les tokens expirés à l'accès à `supabase.auth.session`
- **Clé client périmée** : notification `.clientKeyCheckFailed` → `handleStaleClientKey()` → efface toutes les clés → `authState = .needsPinEntry`
- **401 non-récupérable en cours de session** : le serveur refuse le refresh token (`APIClient.refreshTokenForRetry()`) → `AuthService.shared.logout()` + notification `.sessionExpired` → `RootView.onReceive` → `appState.send(.sessionExpired)` → `resetSession(.sessionExpiry)` → `clearSession()`, `currentUser = nil`, `authState = .unauthenticated`, stores reset atomiquement via `SessionDataResetting`, `biometricError = "Ta session a expiré, reconnecte-toi"`
- **Refresh token invalide au cold start** : `PostAuthResolver` détecte un 401 sur vault-status → tente un refresh → si échec → `.unauthenticatedSessionExpired`

**Critères** :
- Si la clé client est périmée : l'utilisateur est renvoyé à l'écran PIN (pas le login)
- Si le refresh token expire en cours de session (401 non-récupérable) : notification `.sessionExpired` → l'UI passe à `.unauthenticated` avec message d'erreur
- Si le refresh token est expiré au cold start : `biometricError = "Ta session a expiré, connecte-toi avec ton mot de passe"` → écran de login
- Si la session a disparu pendant l'absence (retour par Face ID) : `biometricError = "Ta session a expiré, reconnecte-toi"` → écran de login
- Les tokens sont nettoyés automatiquement en cas d'expiration

## 21. Erreur réseau au lancement

**Workflow** : Ouvrir l'app sans connexion réseau

**Détail technique** :
1. `StartupCoordinator` vérifie la maintenance en premier
2. Si `URLError` → `isNetworkUnavailable = true` → `NetworkUnavailableView`
3. Si erreur serveur → `isInMaintenance = true` → `MaintenanceView`
4. Si OK → valide la session, puis `applyStartupResult()` choisit l'écran
5. `StartupCoordinator` impose un délai de 30 secondes. Si le démarrage ne termine pas à temps : résultat `.timeout` → `isNetworkUnavailable = true` → `NetworkUnavailableView`
6. Le `currentRunId` (UUID) bloque ce qu'écrirait un démarrage annulé ou trop long : seul le dernier `start()` peut écrire

**Critères** :
- L'écran "Connexion impossible" est affiché (pas l'écran de login)
- "Réessayer" et "Retour à la connexion" sont disponibles ; le second déconnecte
- `retryStartup()` re-vérifie la maintenance puis l'auth
- Si le réseau revient et que la maintenance est OK : l'auth check reprend normalement
- Aucune donnée locale n'est accessible hors-ligne (API-first)

## 22. Mode maintenance

**Workflow** : Ouvrir l'app pendant une maintenance serveur

**Critères** :
- `MaintenanceView` est affichée (pas l'écran de login)
- "Réessayer" interroge le serveur : toujours en maintenance → toast et l'écran reste ; terminée → l'app redémarre par `retryStartup()`
- En cours de session, une réponse 503 ne sort pas l'utilisateur de l'app
- Au retour après plus de 30 secondes d'arrière-plan : écran de maintenance, sans demande Face ID, et Face ID reste activé

## 23. Widget — données visibles même app verrouillée

**Workflow** : Être authentifié > Vérifier le widget sur l'écran d'accueil > Verrouiller l'app (background > grace period) > Vérifier le widget

**Critères** :
- Le widget affiche le montant "Disponible" du mois courant
- Le widget continue d'afficher les données même quand l'app est verrouillée
- Les données du widget sont mises à jour quand l'app passe en arrière-plan
- Au logout, les données du widget sont effacées et le widget se rafraîchit

## 24. Widget — « Noter une dépense » après le verrou

**Workflow** : Être authentifié > Passer l'app en arrière-plan plus de 30 s > Taper le « + » du widget

**Critères** :
- L'écran du code PIN (ou Face ID) s'affiche seul, sans feuille « Nouvelle dépense » par-dessus
- Une fois le code saisi (ou Face ID réussi), la feuille « Nouvelle dépense » s'ouvre
- En arrière-plan depuis moins de 30 s, la feuille s'ouvre directement
- Fermer la feuille sans enregistrer ne crée aucune dépense

## 25. Session expirée pendant la génération de la recovery key

**Workflow** : Accepter la création d'une recovery key > La génération est en cours (`setupRecoveryKey()`) > La session expire > La génération se termine (succès ou erreur)

**Détail technique** :
1. `acceptRecoveryKeyRepairConsent()` lance `recoveryFlowCoordinator.acceptConsent()`, qui crée un `currentOperationId` (UUID) et passe en `.generatingKey`
2. L'expiration appelle `resetSession()` → `coordinator.reset()`, qui remet `currentOperationId` à `nil`
3. Quand `setupRecoveryKey()` se termine, son identifiant ne correspond plus → `.error`, sans modifier l'état
4. Côté `AppState`, une réponse qui arrive hors de `.authenticated` ou `.needsPinEntry` est ignorée

**Critères** :
- `authState` reste `.unauthenticated` après l'expiration : pas de retour dans l'app, pas de recovery key affichée
- Une seconde acceptation, ou un refus pendant la génération, invalide la première

## 26. Remise à zéro à la fin d'une session

**Workflow** : Toute fin de session (déconnexion, session expirée, mot de passe réinitialisé, compte supprimé, inscription abandonnée) > Se connecter avec un autre compte

**Détail technique** : `resetSession(_:)` dans `AppState+SessionReset.swift` fait tout d'un coup :
1. `currentUser = nil`, `authState = .unauthenticated`
2. `sessionDataResetter?.resetStores()` vide tous les stores (la liste est dans `LiveSessionDataResetter`)
3. `RecoveryFlowCoordinator.reset()`
4. Navigation remise à l'accueil, sauf quand la session a expiré (`clearsNavigation`)
5. Montants du widget et du récap du lundi effacés, quelle que soit la raison

**Critères** :
- Aucune donnée du compte précédent n'apparaît, même un instant, ni dans l'app ni dans le widget
- Après une session expirée, l'utilisateur revient à la page où il était ; après une déconnexion, à l'accueil

## 27. Suppression de compte

**Workflow** : Compte > Sécurité > « Supprimer mon compte » > Confirmer

**Détail technique** :
1. `AuthService.deleteAccount()` → le serveur programme la suppression
2. `clearLastUsedEmail()` → efface le dernier email sauvegardé dans le Keychain
3. `hasReturningUser = false`, brouillon d'onboarding, rappels et préférence Face ID effacés
4. `logout(scope: .global)` → toutes les sessions sont révoquées, puis `resetSession(.accountDeleted)` (n° 26)

**Critères** :
- L'utilisateur arrive sur l'onboarding (pas le login : `last_used_email` est effacé)
- La session, la clé client et les données du widget sont effacées
- Si erreur : toast "La suppression du compte a échoué", pas de changement d'état
- Le compte est effacé pour de bon après 3 jours (`scheduledDeletionAt` dans la réponse)
