---
status: in-progress
---

# Instruction: Fondations : papier et Poppins

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── DESIGN.md  ✏️
└── ios/
    ├── DESIGN.md  ✏️
    ├── project.yml  ✏️
    ├── .impeccable/
    │   └── surfaces/
    │       └── pulpewidget.md  ✏️
    ├── Pulpe/
    │   ├── Resources/
    │   │   ├── Info.plist  ✏️
    │   │   └── Fonts/
    │   │       ├── Manrope-VariableFont_wght.ttf  (supprimé par cette phase)
    │   │       ├── Poppins-Medium.ttf  ✅
    │   │       ├── Poppins-SemiBold.ttf  ✅
    │   │       ├── Poppins-Bold.ttf  ✅
    │   │       └── Poppins-ExtraBold.ttf  ✅
    │   └── Shared/
    │       ├── Components/
    │       │   └── HeroAmountField.swift  ✏️
    │       ├── Design/
    │       │   └── DesignTokens+Onboarding.swift  ✏️
    │       ├── Extensions/
    │       │   └── Color+Pulpe.swift  ✏️
    │       └── Styles/
    │           └── Typography.swift  ✏️
    ├── PulpeWidget/
    │   └── Info.plist  ✏️
    └── PulpeTests/
        └── Shared/
            └── Design/
                └── TypographyTests.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Créer la branche de refonte, `xcodegen generate --use-cache`, puis lancer `PulpeLocal` sur le simulateur « Pulpe Tests » avec le compte de test | App ouverte sur l'Accueil | cli |
| Happy path   | Ouvrir Accueil, Budgets, un mois, Objectifs, Modèles | Titres et montants en Poppins, fond `#F7F6F3`, libellés et textes courants en SF | system |
| Happy path   | Pousser la branche et ouvrir la PR en brouillon vers `main` | Les contrôles automatiques se lancent sur la PR et passent | cli |
| Edge case    | Retirer une graisse de `UIAppFonts` et lancer `TypographyTests` | Le test échoue en nommant la police manquante | cli |
| Edge case    | Poser le widget « Ajout et pointage » sur l'écran d'accueil du simulateur | Ses montants sont en Poppins, pas en police système | system |
| Edge case    | Taper 1, 11, 111 puis 1114 dans une nouvelle dépense | Le chiffre grandit sans saut gênant ; sinon l'écart est noté pour décision | system |
| Edge case    | Passer le simulateur en sombre | Fond `#121611` inchangé, textes lisibles | system |
| Teardown     | Retirer le widget et annuler la dépense de test | Simulateur et compte comme avant | system |

## Tasks to do

### `1)` Branche de refonte

> Toute la refonte vit sur une branche à part, pour ne pas bloquer `main` pendant plusieurs semaines.

1. Créer la branche : `git switch -c feat/ios-refonte-feutre --no-track origin/main`.
2. Premier commit : ce plan et l'audit (`aidd_docs/tasks/2026_12/2026_12_15_audit-ui-natif/` et `2026_12_18_refonte-ui-ios-feutre/`), aujourd'hui non suivis par git.

### `2)` Captures de référence

> Garder l'avant, pour comparer chaque phase à quelque chose.

1. Capturer Accueil, Budgets, un mois, Objectifs, Modèles et une feuille d'ajout, en clair et en sombre.
2. Les ranger dans `evidence/avant/` du dossier de la tâche (dossier ignoré par git).

### `3)` Embarquer Poppins

> La police existe dans l'app et dans le widget, Manrope n'y est plus.

1. Ajouter `Poppins-Medium.ttf`, `Poppins-SemiBold.ttf`, `Poppins-Bold.ttf` et `Poppins-ExtraBold.ttf` (dépôt Google Fonts, dossier `ofl/poppins`) sous `ios/Pulpe/Resources/Fonts/`.
2. Vérifier que la licence OFL figure dans les métadonnées des fichiers ; sinon poser `OFL.txt` à côté.
3. Dans `ios/project.yml`, lister les quatre fichiers dans `UIAppFonts` de l'app et du widget et dans les sources du widget, et retirer Manrope de ces trois endroits.
4. Lancer `xcodegen generate --use-cache` : les deux `Info.plist` suivent.
5. Supprimer `Manrope-VariableFont_wght.ttf`.

### `4)` Basculer les rôles de titres et de montants

> Un rôle demande une graisse par son nom PostScript, et chaque fichier embarqué a un rôle.

1. Dans `Typography.swift`, remplacer chaque `Font.custom("Manrope", …).weight(.heavy)` par `Font.custom("Poppins-ExtraBold", …)` et chaque `.weight(.bold)` par `Font.custom("Poppins-Bold", …)`, en gardant `relativeTo:`.
2. Passer `pageTitle` en Poppins ExtraBold 34 et `sectionTitle` en Poppins Bold 21.
3. Ajouter deux rôles : la note à la main (Poppins Medium 15) et la phrase d'état de l'Accueil (Poppins SemiBold 20).
4. Faire le même remplacement pour `entryTitle`, `entryGreeting` et `ringAmount` dans `DesignTokens+Onboarding.swift`.
5. Dans `TypographyTests`, attendre les quatre noms PostScript Poppins à la place des sept noms Manrope, et voir le test échouer une fois sur un nom faux.

### `5)` Fond papier

> Le papier de la direction validée, en clair seulement.

1. Dans `Color+Pulpe.swift`, passer la valeur claire de `appBackground` de `#F2F1EC` à `#F7F6F3` ; la valeur sombre `#121611` ne change pas.

### `6)` Chiffres qui changent sous le doigt

> Savoir si l'absence de chiffres à largeur fixe gêne, au lieu de le supposer.

1. Sur le simulateur, saisir des montants dans une feuille d'ajout et faire défiler la courbe de l'Accueil du doigt.
2. Laisser les `.monospacedDigit()` en place et écrire ce qui a été observé dans la description de la PR.

### `7)` Règles écrites

> Plus aucun texte sous `ios/` ne parle de Manrope.

1. `ios/DESIGN.md` : fond papier `#F7F6F3` dans la section 2, Poppins pour les titres et les montants et SF pour le reste dans la section 3, sans promettre de chiffres tabulaires, et les 17 mentions de Manrope remplacées dans tout le document.
2. `DESIGN.md` à la racine : sortir iOS de la règle « Manrope sur toutes les plateformes » et de la règle des chiffres tabulaires.
3. `ios/.impeccable/surfaces/pulpewidget.md` et le commentaire d'en-tête de `HeroAmountField.swift` : Poppins à la place de Manrope.

### `8)` PR en brouillon

> Une seule PR porte toute la refonte, parce que les contrôles automatiques ne tournent que sur les PR qui visent `main` (`.github/workflows/ci.yml`).

1. Commiter la phase, puis pousser : `git push -u origin feat/ios-refonte-feutre`.
2. Ouvrir une PR en brouillon vers `main` ; elle reste en brouillon jusqu'à la fin de la phase 7.
3. Attendre que les contrôles passent sur ce premier push.

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | `git branch --show-current` rend `feat/ios-refonte-feutre` ; le premier commit ne contient que les deux dossiers de `aidd_docs/tasks/2026_12/` |
| 2    | Douze captures (six écrans, deux thèmes) existent dans `evidence/avant/` et `git status` ne les liste pas |
| 3    | `TypographyTests` trouve les quatre polices Poppins dans l'app ; le widget affiche ses montants en Poppins |
| 4    | Sur les cinq écrans principaux, titres et montants sont en Poppins ; aucun `Font.custom("Manrope"` ne reste |
| 5    | Le fond des écrans clairs vaut `#F7F6F3` à la pipette sur une capture ; le fond sombre est inchangé |
| 6    | La PR dit, capture ou vidéo à l'appui, si un chiffre saute pendant la saisie et sur l'Accueil |
| 7    | `grep -ri manrope ios/` ne rend plus rien hors dossiers de build ; `DESIGN.md` à la racine donne `#F7F6F3` et Poppins pour iOS |
| 8    | La PR en brouillon existe, vise `main`, et son contrôle « CI Success » est vert |
