---
status: implemented
---

# Instruction: Branche : vérifications d'ensemble, ticket rejoué sur les trois apps, mouvements réduits et lecteur d'écran

## Architecture projection

```txt
.
└── aidd_docs/tasks/2026_12/2026_12_02_pul-394-guide-comptes-separes/
    ├── plan.md ✏️
    └── planner-notes.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 à 4 en place ; tâche 1 finie avant de lancer le web local (l'e2e démarre son propre serveur sur 4200 et refuse un port pris, `frontend/playwright.config.ts:76-79`) ; API locale et web local sur un autre port (comme PUL-393, `assert.md:30`), base locale partagée sans migration ni reset ; flag web par `localStorage.setItem('pulpe-dev-feature-flags','{"version":1,"data":{"net_worth":true},"updatedAt":""}')` puis rechargement ; Android : `android/.env` copié de `android/.env.example` (valeurs locales déjà là) avec `EXPO_PUBLIC_DEV_FEATURE_FLAGS=net_worth` décommenté (`:32`), émulateur `pulpe_light`, `adb reverse tcp:3000 tcp:3000` et `adb reverse tcp:54321 tcp:54321`, client Expo de développement déjà installé et bundle de la branche par `pnpm --dir android start` ; iOS : `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd` (avec `API_BASE_URL=http://127.0.0.1:<port>/api/v1` si l'API n'est pas sur 3000), `xcrun simctl boot 'Pulpe Tests'`, `xcrun simctl install 'Pulpe Tests' <scratchpad>/ios-dd/Build/Products/Local-iphonesimulator/Pulpe.app`, flag par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES`, puis `xcrun simctl launch 'Pulpe Tests' app.pulpe.ios` ; un utilisateur local par cas de CA8 (inscription locale, ou compte du seed `backend-nest/supabase/seed.sql` ; connexion web par `.claude/skills/drive-local-app`) : A avec Compte courant (défaut, suivi par `PATCH /v1/assets/:id { "inPulpe": true }`) et Compte commun, B sans compte suivi, C sans compte par défaut avec un compte suivi ; clés « vu » absentes sur chaque appareil | apps prêtes, aucun guide ni message vu | system |
| Happy path | `pnpm quality`, `pnpm test`, `pnpm test:lexicon`, `pnpm deps:check` à la racine ; `ng build` ; e2e de la comparaison ; cible iOS entière ; Android `quality` | verts ; nombre de tests iOS lu et non nul | cli |
| Happy path | CA1 à CA9 rejoués sur le web, le simulateur iOS et l'émulateur Android | textes, chiffres et comportements du ticket ; événements PostHog vus dans les journaux de capture locaux ou leurs specs | browser |
| Edge case  | Mouvements réduits sur les trois apps (CA7) | chaque scène s'affiche dans son état final, sans compte ni glissement | system |
| Edge case  | Lecteur d'écran sur les trois apps (CA7) | une phrase par exemple, scène 2 = phrase du ticket ; points lus « Étape N sur 3 » | system |
| Edge case  | CA8 sans compte suivi, puis comparaison suivante ; sans compte par défaut ; flag éteint | pas de message, puis toujours pas ; texte sans compte par défaut ; pas de message, clé non écrite | browser |
| Teardown   | Mouvements réduits et lecteur d'écran remis ; flags iOS et web retirés ; utilisateurs du jeu d'essai supprimés (aucun reset sans l'accord du conducteur) | appareils et base remis | system |

## Tasks to do

### `1)` Vérifications de la branche

> Toute la branche passe les contrôles du dépôt sur le HEAD final.

1. `pnpm quality`, `pnpm test`, `pnpm test:lexicon`, `pnpm deps:check` à la racine.
2. `cd frontend && pnpm exec ng build && pnpm exec playwright test tests/features/account-reconciliation.spec.ts`, avec le port 4200 libre (`lsof -nP -iTCP:4200 -sTCP:LISTEN` vide), avant de lancer le web local de la tâche 2.
3. iOS : `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu ; `swiftlint` sur les fichiers touchés.
4. `pnpm --dir android quality` et `pnpm --dir android exec jest --coverage=false`.

### `2)` Le ticket dans les trois apps

> Chaque critère est vu dans l'app réelle, avec les chiffres du ticket.

1. Web, iOS et Android, dans l'ordre du ticket, chacun repartant des clés absentes sauf mention :
   - CA1 en modification de Compte commun, puis en création d'un compte ; flag éteint : ni réglage, ni lien, ni guide.
   - CA2 à CA4 : titres, phrases, 3 000 et 4 000 avec le badge, 4 000 → 1 600 et « Ton disponible ne bouge pas », 3 000 → 1 500 et 1 600 → 3 100, « Compris » ferme.
   - CA5 : « Passer » à la scène 2, puis une autre sortie (Échap ou clic dehors sur le web, glissement sur iOS, retour sur Android) : formulaire tel quel, réglage sur non ; `GET /v1/assets` relu : Compte commun toujours dans le budget tant que « Enregistrer » n'est pas touché.
   - CA6 : oui puis non sans ouverture ; « Comment ça marche ? » sur oui et sur non.
   - CA8 : utilisateur A, première comparaison terminée (texte du ticket, « Compris ») puis deuxième sans message ; utilisateur B (aucun message, ni à cette comparaison ni à la suivante) ; utilisateur C, clé remise (texte sans compte par défaut).
   - CA9 : « Noter un virement » et « Modifier le virement » portent le sous-titre ; « Création de … » non.
2. Les clés « vu » se remettent entre deux cas : web `localStorage.removeItem('pulpe-separated-guide-seen')` et `'pulpe-reconcile-values-notice-seen'` ; iOS `xcrun simctl spawn 'Pulpe Tests' defaults delete app.pulpe.ios hasSeenSeparatedGuide` et `hasSeenReconcileValuesNotice` ; Android : effacer les données de l'app de développement puis se reconnecter avec le compte du jeu d'essai.
3. Événements : une ouverture donne `separated_account_guide_viewed` puis une seule fin, avec `source` `auto` ou `help` (journal de capture local ou spec de la phase si la capture est éteinte en local).
4. Chaque CA noté piloté à la main, couvert par un test, ou non vérifié, dans `planner-notes.md` « CA traceability ».
5. Si l'émulateur Android ou le simulateur iOS ne démarre pas : noter « non piloté » avec les specs de la phase comme preuve.

### `3)` Mouvements réduits et lecteur d'écran (CA7)

> Le guide se lit sans animation et sans écran.

1. Mouvements réduits : web par `page.emulateMedia({ reducedMotion: 'reduce' })` (dev-browser) ; iOS par Réglages › Accessibilité › Mouvement › Réduire les animations du simulateur ; Android par `adb shell settings put global transition_animation_scale 0` (remis à 1 après), le réglage que lit `useReducedMotion` de Reanimated (`NativeProxy.kt:324-331`). Chaque scène s'affiche d'emblée dans son état final.
2. Lecteur d'écran : web par l'arbre d'accessibilité (dessin caché, phrase `sr-only`, points nommés) ; iOS par l'Inspecteur d'accessibilité sur le simulateur (VoiceOver ne tourne pas dans le simulateur) ; Android par `uiautomator dump` (`content-desc` de la carte) ou TalkBack. La scène 2 lit « Exemple : le loyer de 2 400 fait passer le compte commun de 4 000 à 1 600, ton disponible ne bouge pas. », au format de la devise.

### `4)` Clôture du plan

> Le plan dit ce qui est livré.

1. Reporter dans `planner-notes.md` « CA traceability » le mode de preuve de chaque CA par app, et dans « Risks » ce que le rejeu a confirmé ou démenti.
2. `status: implemented` dans `plan.md` une fois les tâches 1 à 3 vertes.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chaque commande listée est verte sur le HEAD final, et le nombre de tests iOS exécutés est lu et non nul. |
| 2    | CA1 à CA6, CA8 et CA9 sont vus avec les textes et chiffres du ticket sur le web, iOS et Android, ou notés « non pilotés » avec leur preuve ; rien n'est enregistré avant « Enregistrer » ; le message ne paraît qu'une fois par appareil et seulement à qui suivait un compte. |
| 3    | Sous mouvements réduits, chaque scène est dans son état final sur les trois apps ; le lecteur d'écran lit une phrase par exemple, celle du ticket pour la scène 2. |
| 4    | `planner-notes.md` porte la preuve de chaque CA par app ; `plan.md` porte `status: implemented`. |
