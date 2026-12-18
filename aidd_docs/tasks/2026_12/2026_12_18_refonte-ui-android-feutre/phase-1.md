---
status: pending
---

# Instruction: Fondations : papier, Poppins, boutons

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── DESIGN.md  ✏️
└── android/
    ├── DESIGN.md  ✏️
    ├── app.json  ✏️
    ├── assets/
    │   └── fonts/
    │       ├── Manrope-Bold.ttf  ❌
    │       ├── Manrope-ExtraBold.ttf  ❌
    │       ├── OFL.txt  ✅
    │       ├── Poppins-Bold.ttf  ✅
    │       ├── Poppins-ExtraBold.ttf  ✅
    │       ├── Poppins-Medium.ttf  ✅
    │       └── Poppins-SemiBold.ttf  ✅
    └── src/
        ├── app/
        │   └── _layout.tsx  ✏️
        └── core/
            ├── navigation/
            │   └── app-entry.spec.tsx  ✏️
            └── ui/
                ├── action-button.spec.tsx  ✅
                ├── action-button.tsx  ✏️
                ├── amount.spec.tsx  ✏️
                ├── amount.tsx  ✏️
                ├── ledger.tsx  ✏️
                ├── section-header.spec.tsx  ✏️
                ├── section-header.tsx  ✏️
                ├── theme.spec.ts  ✏️
                └── theme.ts  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Build de preuve selon `android/scripts/store-screenshots.sh` (profil `development` d'`android/eas.json`, qui vise l'environnement local ; Supabase et backend locaux, compte de démonstration du seed), un seul émulateur, horloge fixée au 7 novembre 2026 | L'app s'ouvre sur l'Accueil du compte de test et `adb exec-out screencap` rend une image non noire | cli |
| Setup        | Rendre les 106 planches en PNG de 390 par 844 avec `dev-browser --headless` | 106 fichiers sous `evidence/planches/`, un par planche de `canvas.json` | cli |
| Happy path   | Capturer Accueil, Budgets, un mois, Objectifs, Modèles et la feuille d'ajout d'une dépense, en clair et en sombre, avant toute modification | 12 fichiers sous `evidence/avant/` | system |
| Happy path   | Après la phase, rouvrir les mêmes écrans | Fond `#F7F6F3` en clair, `#121611` en sombre ; titres de section et montants en Poppins ; le reste en Roboto ; cartes sans filet, rayon 22 | system |
| Edge case    | Dans `theme.spec.ts`, fausser un nom de famille Poppins | Le test échoue ; il repasse une fois le nom rétabli | cli |
| Edge case    | `grep -rn "Manrope" android/src android/assets android/app.json android/DESIGN.md` | Aucune ligne | cli |
| Edge case    | Saisir un montant chiffre par chiffre dans la feuille d'ajout, puis faire glisser le doigt sur la courbe de l'Accueil | Ce qui est observé (le montant bouge-t-il de côté ?) est écrit dans le message du commit | system |
| Edge case    | Taille de texte du système à 1.3 (`adb shell settings put system font_scale 1.3`) sur l'Accueil et un mois | Aucun titre ni montant Poppins coupé en haut ou en bas | system |
| Edge case    | Fermer l'app et la relancer à froid | L'écran de lancement a le fond `#F7F6F3`, sans saut de couleur avant le premier écran | system |
| Teardown     | Remettre `font_scale` à 1.0 et le thème clair | Émulateur comme avant | cli |

## Tasks to do

### `1)` Branche et point de départ

> La refonte vit sur sa branche, à jour de `main`.

1. Vérifier la branche : `git branch --show-current` rend `feat/android-refonte-feutre`.
2. Fusionner `origin/main` dans la branche.

### `2)` Rendus des planches et captures « avant »

> Garder les planches et l'avant, pour comparer chaque phase à quelque chose.

1. Rendre chaque planche du dossier d'export `ecrans-valides/project/` du brain de Maxime, hors du dépôt (ordre de `canvas.json`, 106 entrées) en PNG sous `evidence/planches/<Nom>.png` ; `Accueil-debut-sans-courbe.dc.html` n'est pas dans `canvas.json` et n'est pas rendu.
2. Si le dossier d'export n'existe plus, le réexporter depuis le canevas avant d'aller plus loin.
3. Construire le build de preuve en suivant `android/scripts/store-screenshots.sh` (variables de l'environnement `development` de `android/eas.json`, `pnpm build:shared`, `expo prebuild --platform android --clean --no-install`, `./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a` avec `-Xmx4g -XX:MaxMetaspaceSize=1g`, `adb reverse` des ports 3000 et 54321, JDK 17), sans la variable `EXPO_PUBLIC_DEV_FEATURE_FLAGS` : quatre onglets, comme les planches.
4. Fixer l'horloge de l'émulateur au 7 novembre 2026 comme le fait ce script (`adb shell cmd alarm set-time`), parce que le seed n'a que des budgets 2026 ; laisser les trois échelles d'animation à 1, sauf pour un contrôle qui les demande à 0. Ce réglage vaut pour les captures de toutes les phases.
5. Capturer les six écrans en clair et en sombre (`adb shell cmd uimode night yes|no`) sous `evidence/avant/`.

### `3)` Embarquer Poppins

> La police existe dans l'app, Manrope n'y est plus.

1. Ajouter `Poppins-Medium.ttf`, `Poppins-SemiBold.ttf`, `Poppins-Bold.ttf` et `Poppins-ExtraBold.ttf` (dépôt Google Fonts, dossier `ofl/poppins`, ou les mêmes fichiers que la branche iOS si elle les a déjà) sous `android/assets/fonts/`, avec `OFL.txt` à côté.
2. Dans `theme.ts`, donner à `DISPLAY_FAMILY` quatre entrées (`medium`, `semiBold`, `bold`, `extraBold`), une famille par fichier, toujours avec `fontWeight: "normal"`.
3. Dans `android/src/app/_layout.tsx`, charger les quatre fichiers avec `useFonts` à la place des deux Manrope.
4. Supprimer `Manrope-Bold.ttf` et `Manrope-ExtraBold.ttf`.
5. Mettre à jour `theme.spec.ts` (quatre noms attendus) et la simulation de `DISPLAY_FAMILY` dans `app-entry.spec.tsx` ; voir `theme.spec.ts` échouer une fois sur un nom faux.

### `4)` Rôles de titres et de montants

> Chaque taille des planches devient un rôle nommé, utilisé par les phases suivantes.

1. Dans `BRAND_TYPE` de `theme.ts`, déclarer les rôles mesurés sur les planches : titre de page 34 ExtraBold, titre de section 21 Bold, titre de barre et de feuille 17 SemiBold, chiffre du mois 60 ExtraBold avec centimes 32 et devise 16 Bold, chiffre de l'Accueil 78 ExtraBold avec centimes 40 et devise 20, chiffre de tuile 30 ExtraBold, grand montant à saisir 52 ExtraBold, montant de ligne 16 Bold, chiffre de légende 14 Bold, phrase d'état 20 SemiBold, note à la main 15 Medium.
2. Garder le passage des variantes `display*` et `headline*` de Paper par la famille de marque dans `pulpeFonts()`.
3. Dans `section-header.tsx`, passer le titre de section au rôle Poppins Bold 21.
4. Dans `amount.tsx`, passer les tailles `row` et `meta` aux rôles Poppins ; `hero` l'est déjà par sa variante.
5. Laisser `TABULAR_DIGITS` en place.

### `5)` Papier, cartes et boutons

> Le fond, la carte et le bouton des planches, une fois pour toute l'app.

1. Dans `theme.ts`, passer `PALETTE.light.background` et `HERO_COLORS.light.surfaceTop` de `#F2F1EC` à `#F7F6F3` ; le sombre `#121611` ne change pas.
2. Dans `android/app.json`, passer le fond de l'écran de lancement à `#F7F6F3`, et chercher toute autre occurrence de `#F2F1EC` sous `android/` hors `node_modules`.
3. Passer `RADIUS.card` de 18 à 22 et retirer le filet de `LedgerCard` dans `ledger.tsx`.
4. Dans `action-button.tsx`, donner les quatre formes des planches : pilule verte de 52 de haut (principal), pilule à fond `accentWash` (secondaire), texte vert seul, et pilule à fond rouge pâle et texte rouge (suppression) ; libellé 17 SemiBold en police du système ; cible de 48 dp et onde gardées. Écrire `action-button.spec.tsx` (rôle, état désactivé, les quatre formes).

### `6)` Règles écrites

> Plus aucun texte sous `android/` ne parle de Manrope ni de l'ancien fond.

1. `android/DESIGN.md` : fond papier `#F7F6F3`, Poppins pour les titres et les montants et Roboto pour le reste, sans promettre de chiffres tabulaires, rayon de carte 22, écran de lancement.
2. `DESIGN.md` à la racine : sortir Android de la règle « Manrope sur toutes les plateformes » et de la règle des chiffres tabulaires, sans toucher aux lignes d'iOS.

### `7)` Preuves et commit

> La phase est prouvée, puis commitée seule.

1. Lancer `cd android && pnpm run quality` puis `cd android && pnpm test`.
2. Reconstruire le build de preuve, capturer les six écrans sous `evidence/phase-1/`, en clair et en sombre.
3. Un commit local, sans pousser, dont le message dit les écarts constatés.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | `git log --oneline -1 origin/main` est un ancêtre de la branche (`git merge-base --is-ancestor origin/main HEAD` sort 0) |
| 2    | `ls evidence/planches | wc -l` rend 106 et `ls evidence/avant | wc -l` rend 12 ; aucune capture n'est noire |
| 3    | `cd android && pnpm exec jest src/core/ui/theme.spec.ts --coverage=false` affiche les tests de `theme.spec.ts` passés après avoir échoué une fois sur un nom faux ; la recherche de « Manrope » ne rend rien |
| 4    | Sur l'émulateur, « À faire » et les titres de section sont en Poppins Bold, les montants de ligne en Poppins, les sous-titres en Roboto |
| 5    | Captures de l'Accueil et d'un mois : fond `#F7F6F3` relevé à la pipette sur la capture, cartes sans filet ; `action-button.spec.tsx` passe |
| 6    | `android/DESIGN.md` et `DESIGN.md` ne citent plus Manrope pour Android |
| 7    | `pnpm run quality` sort 0 ; `pnpm test` affiche `Tests:` sans échec et aucun seuil de couverture franchi ; 12 captures sous `evidence/phase-1/` à côté des 12 « avant » ; `git status` propre et `git log origin/feat/android-refonte-feutre` introuvable (rien de poussé) |
