---
status: done
---

# Instruction: Compte et système

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/
    ├── DESIGN.md  ✏️
    └── src/
        ├── app/
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/change-pin.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/connection/[id].tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/connections.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/currency.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/default-account.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/index.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/language.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/pay-day.tsx  ❌
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/preferences.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/security.tsx  ✏️
        │   ├── (main)/(tabs)/(home,budgets,goals,templates)/settings/tags.tsx  ✏️
        │   ├── _layout.tsx  ✏️
        │   └── index.tsx  ✏️
        ├── core/
        │   ├── i18n/
        │   │   ├── settings-account-i18n.spec.ts  ✏️
        │   │   ├── settings-preferences-i18n.spec.ts  ✏️
        │   │   ├── settings-security-access-i18n.spec.ts  ✏️
        │   │   ├── settings-security-recovery-i18n.spec.ts  ✏️
        │   │   ├── settings-tags-i18n.spec.ts  ✏️
        │   │   ├── system-surfaces-i18n.spec.ts  ✏️
        │   │   └── catalogs/
        │   │       ├── de.json  ✏️
        │   │       ├── en.json  ✏️
        │   │       ├── fr.json  ✏️
        │   │       └── it.json  ✏️
        │   ├── navigation/
        │   │   └── app-entry.spec.tsx  ✏️
        │   ├── system/
        │   │   ├── system-gate-screen.spec.tsx  ✏️
        │   │   ├── system-gate-screen.tsx  ✏️
        │   │   ├── whats-new-sheet.spec.tsx  ✏️
        │   │   └── whats-new-sheet.tsx  ✏️
        │   └── ui/
        │       ├── placeholder-screen.tsx  ✏️
        │       ├── screen-app-bar.tsx  ✏️
        │       ├── segmented-picker.spec.tsx  ✏️
        │       └── segmented-picker.tsx  ✏️
        └── features/
            ├── account/
            │   ├── pay-day-settings-screen.spec.tsx  ❌
            │   ├── security-settings-screen.spec.tsx  ✏️
            │   └── components/
            │       ├── change-password-sheet.tsx  ✏️
            │       ├── pay-day-sheet.spec.tsx  ✅
            │       ├── pay-day-sheet.tsx  ✅
            │       ├── confirm-password-sheet.tsx  ✏️
            │       ├── profile-sheet.tsx  ✏️
            │       └── settings-section.tsx  ✏️
            ├── connections/
            │   └── connections-screens.spec.tsx  ✏️
            ├── feedback/
            │   └── components/
            │       ├── feedback-sheet.spec.tsx  ✏️
            │       └── feedback-sheet.tsx  ✏️
            └── tags/
                └── tags-settings-screen.spec.tsx  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test connecté, avec des tags et deux assistants autorisés | L'Accueil s'ouvre | system |
| Happy path   | Toucher l'avatar | Compte : flèche de retour, grand titre « Compte » en Poppins ; carte du profil à gauche avec la pilule « Modifier » ; sections « Réglages », « Aide », « Légal » en gris ; lignes à carré d'icône gris, sous-titre et chevron ; carte « Se déconnecter » ; pied « Pulpe … · Android … » | system |
| Happy path   | Ouvrir Sécurité | Bandeau gris d'introduction ; sections « Déverrouillage », « Connexion », « Clé de récupération », « Zone de danger » avec les textes de la planche ; la ligne « Verrouiller maintenant » reste | system |
| Happy path   | Changer le mot de passe | La feuille ressemble à `Compte-mdp` ; le mot de passe change comme avant | system |
| Happy path   | Ouvrir Préférences, changer de devise | Préférences sur papier avec ses sections ; l'alerte ressemble à `Devise` : « Afficher en EUR » en pilule, « Garder CHF » en texte dessous | system |
| Happy path   | Changer le jour de paie | Page avec le contenu de `Jour-paie` : « Ton mois commence le… », grille de jours ronds, jour choisi en vert pâle, bloc « Ton budget « Novembre » », bouton « Commencer le 25 » | system |
| Happy path   | Ouvrir Mes tags, Connexions, une connexion | Les écrans ressemblent à `Tags`, `Connexions-ia`, `Compte-connexion` ; ajouter, renommer et supprimer un tag marchent toujours | system |
| Happy path   | « Donner mon avis », puis la feuille des nouveautés | Les feuilles ressemblent à `Avis` et `Nouveautes` | system |
| Edge case    | « Supprimer mon compte » | Alerte centrée comme `Supprimer-compte`, bouton rouge pâle, « Annuler » dessous ; annuler ne supprime rien | system |
| Edge case    | Forcer la mise à jour requise, puis la maintenance (réponse du backend local) | Écrans pleins comme `Maj-requise` et `Maintenance` : disque, titre Poppins, texte, bouton en bas | system |
| Edge case    | Couper le réseau au lancement | L'écran d'erreur de session ressemble à `Erreur-reseau` : disque gris, titre Poppins, « Réessayer », action secondaire dessous | system |
| Edge case    | Passer l'app en allemand depuis Langue | Les titres et les lignes tiennent sans coupure ; `settings-language-de` répond | system |
| Edge case    | `maestro test maestro/i18n.yaml` | Le parcours passe : « Langue », « Language », « Sprache », « Lingua », « My account » | cli |
| Teardown     | Remettre la devise, la langue et le jour de paie du compte de test | Compte comme avant | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) ←                                │
│ Compte                               │
│ (2) ┌──────────────────────────────┐ │
│     │ (L)  Léa            [Modifier]│ │
│     │      lea@exemple.ch          │ │
│     └──────────────────────────────┘ │
│ (3) Réglages                         │
│ (4) ▢ Sécurité                     › │
│       Code PIN, mot de passe, biométrie │
│     ▢ Préférences                  › │
│     ▢ Mes tags                     › │
│ (5) Se déconnecter                   │
│ (6) Pulpe 0.59.0 · Android 15        │
└──────────────────────────────────────┘
```

1. Flèche de retour Material, puis le grand titre Poppins dans le contenu.
2. Carte du profil : avatar, nom, e-mail, pilule « Modifier ».
3. Titre de section en gris, pas en vert.
4. Ligne : carré d'icône gris, titre, sous-titre, chevron ; filets entre les lignes.
5. « Se déconnecter » dans sa propre carte, en vert.
6. Pied avec la version et la version d'Android.

## Tasks to do

### `1)` Grand titre, lignes de réglages, états pleins

> Trois pièces partagées par tous les écrans de la phase.

1. Reprendre sur chaque écran de la phase la forme « grand titre » de `screen-app-bar.tsx`, posée en phase 4 pour Mouvements : barre avec la flèche de retour seule, puis le titre au rôle Poppins ExtraBold 34 dans le contenu.
2. Dans `settings-section.tsx`, titre de section en gris (13, graisse 600), ligne à carré d'icône de 32 à fond `sunk`, sous-titre, valeur, chevron sur une ligne qui ouvre un écran, flèche externe sur un lien, filet entre les lignes ; interrupteur Material gardé.
3. Dans `placeholder-screen.tsx`, disque de 96, titre au rôle Poppins ExtraBold 28, texte 17, bouton principal en bas, action secondaire en texte dessous.
4. Dans `segmented-picker.tsx`, prendre la forme en pilule des planches ; adapter `segmented-picker.spec.tsx`.

### `2)` Compte et Sécurité

> Les deux écrans suivent leurs planches, les fonctions Android en plus restent.

1. Dans `settings/index.tsx`, suivre `Compte` : carte du profil, sections « Réglages », « Aide », « Légal », sous-titres de la planche (« S'ouvre sur pulpe.app », légal sans sous-titre), carte « Se déconnecter », pied ; la ligne « Noter Pulpe » reste dans « Aide » ; « Nouveautés » garde son comportement actuel ; garder `settings-preferences`, `settings-feedback`, `settings-rate-app`.
2. La confirmation de déconnexion et celle de la biométrie passent à `ConfirmAlert`.
3. Dans `settings/security.tsx`, suivre `Securite` : bandeau d'introduction, sections et textes de la planche, « biométrie » à la place de « Face ID », zone de danger en ligne blanche avec la pilule « Supprimer » ; « Verrouiller maintenant » reste ; garder les morceaux de code exigés par `settings-security-access-i18n.spec.ts` et `settings-security-recovery-i18n.spec.ts`.
4. Suppression du compte : `ConfirmAlert` avec le titre et le texte de `Supprimer-compte`.
5. Dans `change-password-sheet.tsx`, suivre `Compte-mdp` ; `confirm-password-sheet.tsx` et `profile-sheet.tsx`, sans planche, prennent la même feuille ; `settings/change-pin.tsx` reprend l'écran du code de la phase 9.
6. Adapter `security-settings-screen.spec.tsx` et `settings-account-i18n.spec.ts`.

### `3)` Préférences et ses pages

> Préférences garde ses pages Android ; chacune prend le contenu de sa planche.

1. Dans `settings/preferences.tsx`, suivre `Preferences` pour les textes et l'ordre des sections qui existent (Devise, Langue, « Ton mois », Rappels, « Données et confidentialité »), avec les pieds de section de la planche ; les lignes ouvrent toujours les pages Devise, Langue et Compte par défaut, « Jour de paie » ouvre sa feuille ; « Masquer les montants » reste.
2. Dans `settings/currency.tsx`, garder le choix de devise, « Saisir dans une autre devise » et le convertisseur ; l'alerte de changement suit `Devise` avec `ConfirmAlert`.
3. Dans `pay-day-sheet.tsx`, qui remplace la page `settings/pay-day.tsx`, suivre `Jour-paie` en feuille : titre, légende, jours en ronds blancs, jour choisi en vert pâle à chiffre vert, bloc d'impact à deux dates, bouton « Commencer le %{day} » ; garder `t("settings.payDay.dayLabel", { day })` exigé par `settings-preferences-i18n.spec.ts`.
4. `settings/language.tsx` et `settings/default-account.tsx`, sans planche : grand titre, lignes de la direction ; garder `settings-language-fr|en|de|it`.
5. Remplacer `pay-day-settings-screen.spec.tsx` par `pay-day-sheet.spec.tsx`, adapter `settings-preferences-i18n.spec.ts`.

### `4)` Tags et Connexions

> Trois planches.

1. Dans `settings/tags.tsx`, suivre `Tags` pour le titre, le compte « %{count} tags personnels » et les lignes ; l'ajout, le renommage et la suppression restent, avec leurs confirmations en `ConfirmAlert` ; le pied de la planche, qui renvoie au web, n'est pas repris ; garder les morceaux de code exigés par `settings-tags-i18n.spec.ts`.
2. Dans `settings/connections.tsx`, suivre `Connexions-ia` : sous-titre, lignes avec chevron, pied, bandeau d'information gris.
3. Dans `settings/connection/[id].tsx`, suivre `Compte-connexion` : grand titre au nom de l'assistant, date à droite de chaque action, pastille ocre « Échec », carte « Couper l'accès » en rouge, pied ; la confirmation passe à `ConfirmAlert`.
4. Adapter `tags-settings-screen.spec.tsx` et `connections-screens.spec.tsx`.

### `5)` Avis, nouveautés, écrans du système

> Cinq planches.

1. Dans `feedback-sheet.tsx`, suivre `Avis` : disque, « Ton avis sur Pulpe » en Poppins, ligne de confidentialité (« Play Store »), carte de la question et des étoiles, ligne « Préciser mon avis », boutons « Envoyer » et « Plus tard ».
2. Dans `whats-new-sheet.tsx`, suivre `Nouveautes` : « Version … » au-dessus, « Nouveau dans Pulpe » en Poppins 34, légende, notes, « C'est parti ».
3. Dans `system-gate-screen.tsx`, suivre `Maj-requise` et `Maintenance` avec `placeholder-screen.tsx` ; l'animation de maintenance et son identifiant `maintenance-animation` restent dans le disque, ou le test change dans le même commit.
4. Dans `android/src/app/_layout.tsx` et `android/src/app/index.tsx`, donner aux erreurs de session et de coffre la forme de `Erreur-reseau` ; leurs actions (« Réessayer », « Se déconnecter ») ne changent pas.
5. Ne pas construire `Maj-dispo` : l'app ne connaît que la mise à jour requise et la maintenance.
6. Adapter `feedback-sheet.spec.tsx`, `whats-new-sheet.spec.tsx`, `system-gate-screen.spec.tsx`, `app-entry.spec.tsx`, `system-surfaces-i18n.spec.ts`.

### `6)` Textes et règle écrite

> Les textes changés existent dans les quatre langues et le document de design suit.

1. Ajouter ou changer dans les quatre catalogues les textes des quinze planches qui diffèrent (« Réglages », « Aide », bandeau et sous-titres de Sécurité, « Déverrouillage », « Connexion », « Supprimer ton compte ? », « Ton mois commence le… », « Commencer le %{day} », « %{count} tags personnels », « Nouveau dans Pulpe », « Mise à jour requise », « Maintenance en cours », « Connexion impossible »), avec leurs pluriels ; retirer les clés sans appel ; corriger `android/maestro/i18n.yaml` si un texte lu change.
2. Dans `android/DESIGN.md`, réécrire les réglages : titres de section gris, carré d'icône, chevron, grand titre, états pleins.

### `7)` Preuves et commit

> Chaque planche de la phase a sa capture.

1. Lancer `cd android && pnpm run quality` et `cd android && pnpm test`.
2. Capturer sous `evidence/phase-10/`, à côté du rendu de la planche : `Compte`, `Securite`, `Compte-mdp`, `Supprimer-compte`, `Preferences`, `Devise`, `Jour-paie`, `Tags`, `Connexions-ia`, `Compte-connexion`, `Nouveautes`, `Avis`, `Maj-requise`, `Maintenance`, `Erreur-reseau`, en clair, et Compte en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts, dont `Maj-dispo` non construite et les fonctions Android gardées.

### `8)` Reports de la phase 9

> Trois écarts laissés par la phase 9, repris dans ce commit.

1. `app/(auth)/forgot-password.tsx` : « Mot de passe oublié » et « E-mail envoyé » (`Mdp-oublie`, `Mdp-envoye`) passent de page pleine à feuille posée sur l'écran de connexion (`FormModal`, route en modale transparente dans `app/(auth)/_layout.tsx`), clavier compris ; « Nouveau mot de passe » et « Lien expiré » (`reset-password.tsx`, ouverts depuis le lien du mail, rien derrière) restent des pages.
2. `ui/recovery-key-notice.tsx` : la clé de `Cle-presentation` en monospace gras comme la planche ; ajouter un test sur le style.
3. Preuves : refaire la paire `evidence/phase-9/Mdp-nouveau.png` avec la vraie capture de « Nouveau mot de passe », et recapturer `Mdp-oublie` clavier fermé.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Chaque écran de réglages montre un grand titre Poppins sous la flèche de retour ; `segmented-picker.spec.tsx` passe |
| 2    | Les captures ressemblent à `Compte`, `Securite`, `Compte-mdp` et `Supprimer-compte` ; `security-settings-screen.spec.tsx` et les deux tests `settings-security-*-i18n.spec.ts` passent |
| 3    | Les captures ressemblent à `Preferences`, `Devise` et `Jour-paie` (en feuille) ; changer de devise et de jour de paie marche comme avant ; `pay-day-sheet.spec.tsx` passe |
| 4    | Les captures ressemblent à `Tags`, `Connexions-ia` et `Compte-connexion` ; un tag s'ajoute, se renomme et se supprime |
| 5    | Les captures ressemblent à `Avis`, `Nouveautes`, `Maj-requise`, `Maintenance` et `Erreur-reseau` ; `system-gate-screen.spec.tsx` et `app-entry.spec.tsx` passent |
| 6    | `cd android && pnpm exec jest src/core/i18n --coverage=false` passe ; `android/DESIGN.md` décrit les réglages livrés |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; les quinze paires capture et planche existent ; le parcours `i18n` passe |
| 8    | Les captures ressemblent à `Mdp-oublie`, `Mdp-envoye` (feuille sur la connexion), `Mdp-nouveau` et `Cle-presentation` (clé en gras) ; `forgot-password-sheet.spec.tsx` et `recovery-key-notice.spec.tsx` passent |
