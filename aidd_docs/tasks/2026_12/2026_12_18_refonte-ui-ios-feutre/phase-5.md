---
status: pending
---

# Instruction: Budgets, Objectifs, Modèles et leurs détails

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── DESIGN.md  ✏️
    ├── Pulpe/
    │   ├── Resources/
    │   │   └── Localizable.xcstrings  ✏️
    │   ├── Features/
    │   │   ├── Budgets/
    │   │   │   └── BudgetList/
    │   │   │       ├── BudgetListView.swift  ✏️
    │   │   │       ├── BudgetListView+Subviews.swift  ✏️
    │   │   │       ├── BudgetListView+YearComponents.swift  ✏️
    │   │   │       ├── BudgetListView+Skeleton.swift  ✏️
    │   │   │       └── BudgetListPresentation.swift  ✏️
    │   │   ├── SavingsGoals/
    │   │   │   ├── SavingsGoalsListView.swift  ✏️
    │   │   │   ├── SavingsGoalsListView+Rows.swift  ✏️
    │   │   │   ├── SavingsGoalsListView+Skeleton.swift  ✏️
    │   │   │   ├── SavingsGoalDetailView.swift  ✏️
    │   │   │   └── Components/
    │   │   │       └── GoalProgressHero.swift  ✏️
    │   │   └── Templates/
    │   │       ├── TemplateList/
    │   │       │   └── TemplateListView.swift  ✏️
    │   │       └── TemplateDetails/
    │   │           ├── TemplateDetailsView.swift  ✏️
    │   │           └── TemplateDetailsView+Content.swift  ✏️
    │   └── Shared/
    │       └── Components/
    │           └── HandRing.swift  ✅
    ├── PulpeTests/
    │   └── Features/
    │       └── Budgets/
    │           └── BudgetListPresentationTests.swift  ✏️
    └── PulpeUITests/
        └── XCUIApplication+BudgetList.swift  ✏️
```

## Test Scope

| Scenario     | Action                  | Observable outcome   | Actor                           |
| ------------ | ----------------------- | -------------------- | ------------------------------- |
| Setup        | Compte de test : onze mois sur douze en 2026, trois objectifs en cours, un en pause et un atteint, trois modèles | Les trois onglets ont du contenu | system |
| Happy path   | Ouvrir Budgets | Choix de l'année, grille de douze mois sur quatre colonnes avec le reste de chaque mois, novembre entouré à la main, puis « En cours » et « À venir » ; plus de bloc « Mois clos » | system |
| Happy path   | Ouvrir Objectifs | Sous le titre, « 9’400 mis de côté » surligné ; des tuiles sur deux colonnes qui se remplissent par le bas ; une tuile « Nouvel objectif » ; les listes « En pause » et « Atteints » | system |
| Happy path   | Ouvrir Modèles | Une liste simple : nom, « Par défaut », nombre de lignes, disponible ; « 3 modèles sur 5 possibles » ; « Nouveau modèle » | system |
| Happy path   | Ouvrir un objectif puis un modèle | Nom et légende au centre de la barre ; même haut que le mois : chiffre surligné, légende, jauge ; l'objectif porte la note « encore 7 mois » | system |
| Edge case    | Toucher la case d'un mois clos | Ce mois s'ouvre | system |
| Edge case    | Un mois à venir sans budget | Sa case est grisée avec un tiret, et la toucher ouvre la création de ce mois | system |
| Edge case    | Un mois passé sans budget | Sa case est grisée avec un tiret et ne réagit pas | system |
| Edge case    | Changer d'année | La grille montre les mois de cette année | system |
| Edge case    | Aucun objectif, aucun modèle | Les états vides des planches « Objectifs, aucun objectif » et « Modèles, aucun modèle » | system |
| Edge case    | Objectif à 0 % et objectif à 100 % | Tuile vide lisible, tuile pleine lisible | system |
| Edge case    | iPhone Duo ouvert, toucher une tuile | L'objectif s'ouvre à droite et la tuile est marquée sélectionnée | system |
| Edge case    | Lancer `SavingsGoalIntervalUITests` et `BudgetLineLongPressTests` sans les modifier | Les tests passent : identifiants `savingsGoalDeadlineDate`, `savingsGoalDeadlineRange`, `savingsGoalProgressCard`, `savingsGoalTargetProgressBar` gardés | cli |
| Edge case    | Lancer `BudgetOpensFromListUITests` | Le test passe : un mois clos s'ouvre par sa case | cli |

## Wireframe

```txt
┌─────────────────────────┐  ┌─────────────────────────┐  ┌─────────────────────────┐
│ (1) Budgets          (L)│  │ (5) Objectifs        (L)│  │ (9) Modèles          (L)│
│ (2) 2025 [2026] 2027    │  │     ▓9’400 mis de côté▓ │  ├─────────────────────────┤
│ (3) ┌───┬───┬───┬───┐   │  ├─────────────────────────┤  │ (10) Mois standard      │
│     │jan│fév│mar│avr│   │  │ (6) En cours            │  │      Par défaut · 11 l. │
│     ├───┼───┼───┼───┤   │  │  ┌────────┐ ┌────────┐ │  │               1’017.20  │
│     │mai│jui│jui│aoû│   │  │  │ Japon  │ │Coussin │ │  │      Mois de vacances   │
│     ├───┼───┼───┼───┤   │  │  │ 2’500  │ │ 4’800  │ │  │                 212.20  │
│     │sep│oct│(nov)│déc│ │  │  │▒▒▒▒▒▒▒▒│ │▒▒▒▒▒▒▒▒│ │  │      Mois serré         │
│     └───┴───┴───┴───┘   │  │  └────────┘ └────────┘ │  │                  1’480  │
│ (4) En cours            │  │ (7) ┌ + Nouvel objectif┐│  │ (11) 3 modèles sur 5    │
│     Novembre  1’357.20  │  │ (8) En pause · Atteints │  │      [ Nouveau modèle ] │
│     À venir             │  │     Vélo        1’500   │  │                         │
│     Décembre  1’180.40  │  │                         │  │                         │
└─────────────────────────┘  └─────────────────────────┘  └─────────────────────────┘
```

1. Titre de l'onglet Budgets et avatar.
2. Choix de l'année.
3. La grille des douze mois : chaque case donne le reste du mois et l'ouvre ; le mois en cours est entouré à la main, un mois manquant est grisé.
4. Les mois ouverts en liste : en cours avec sa barre d'engagement, à venir, puis la carte « Prochain mois libre ».
5. Titre de l'onglet Objectifs avec le total mis de côté, seul surlignage de l'écran.
6. Les objectifs en cours, en tuiles qui se remplissent par le bas à hauteur de leur avancement.
7. La tuile qui crée un objectif.
8. Les objectifs en pause et atteints, en liste.
9. Titre de l'onglet Modèles.
10. La liste des modèles : nom, étiquette « Par défaut », nombre de lignes, disponible.
11. Le compte des modèles et le bouton de création.

## Tasks to do

### `1)` Budgets : la grille de l'année

> Voir les douze mois d'un coup, et lequel manque.

1. Dans `BudgetListView+YearComponents`, remplacer la carte de récapitulatif de l'année par une grille de douze cases sur quatre colonnes : nom court du mois et reste, case grisée avec un tiret pour un mois sans budget ; chaque case porte l'identifiant `budgetMonthCell-<id>`.
2. Créer `HandRing`, une `Shape` d'un tracé fixe, et entourer la case du mois en cours.
3. Dans `BudgetListView`, garder le choix de l'année, retirer le bloc « Mois clos », et brancher le toucher d'une case : ouvrir le mois, ou la création existante (`createBudgetTarget`) pour un mois à venir sans budget.
4. Dans `BudgetListView+Subviews`, garder les lignes « En cours » et « À venir » avec leur identifiant `budgetMonthRow-<id>` et la carte « Prochain mois libre », et poser la légende « Reste à la fin de chaque mois » sous la grille.
5. Retirer de `BudgetListPresentation` l'en-tête et la phrase de récapitulatif (`recapEyebrow`, `recapSentence`) et leur test dans `BudgetListPresentationTests` ; aligner `BudgetListView+Skeleton` sur la grille.
6. Dans `XCUIApplication+BudgetList.swift`, ouvrir un mois par sa ligne ou, s'il est clos, par sa case, sans plus chercher `closedMonthsToggle`.

### `2)` Objectifs : des tuiles

> Un objectif en cours se lit à son niveau de remplissage.

1. Dans `SavingsGoalsListView+Rows`, remplacer la ligne d'un objectif en cours par une tuile : nom, échéance ou action à faire, montant épargné, « sur » la cible, fond qui monte à hauteur de l'avancement.
2. Remplacer la carte du total par une ligne sous le titre, surlignée avec `TextHighlight`.
3. Dans `SavingsGoalsListView`, poser les tuiles sur deux colonnes, la tuile « Nouvel objectif » en dernier ; garder « En pause » et « Atteints » en liste, et la sélection à côté du détail sur iPhone Duo.
4. Aligner `SavingsGoalsListView+Skeleton` sur la nouvelle disposition.

### `3)` Modèles : une liste simple

> Pas de héros, pas de surlignage sur cet onglet.

1. Dans `TemplateListView`, vérifier chaque ligne contre la planche « Modèles » (nom, « Par défaut », nombre de lignes, disponible) et ajouter le compte « N modèles sur 5 possibles ».

### `4)` Détails d'un objectif et d'un modèle

> Le même haut que le budget du mois.

1. Dans `SavingsGoalDetailView`, poser `NavTitle` (nom, échéance) dans la barre et retirer `PageHeader` ; la légende garde l'identifiant de l'échéance (`savingsGoalDeadlineDate` ou `savingsGoalDeadlineRange`).
2. Dans `GoalProgressHero`, retirer la carte blanche et composer `HeroAmount` surligné, note « encore N mois », légende « Épargné sur … » avec « Ajuster mon plan », barre de progression et ligne « 42 % · 500 par mois · Reste 3’500 » ; garder `savingsGoalProgressCard` et `savingsGoalTargetProgressBar`.
3. Dans `TemplateDetailsView`, poser `NavTitle` (nom du modèle, nombre de lignes) dans la barre.
4. Dans `TemplateDetailsView+Content`, retirer la carte blanche du haut et composer `HeroAmount` surligné, légende « Disponible de départ, hors report », `AvailableSplit`.

### `5)` Textes et règle écrite

> Les textes nouveaux existent dans les quatre langues et le document de design suit.

1. Ajouter à `Localizable.xcstrings`, avec l'allemand, l'anglais et l'italien : « Reste à la fin de chaque mois », « %lld modèles sur %lld possibles » et « encore %lld mois » (avec leurs formes de pluriel), « %@ mis de côté », « Disponible de départ, hors report » s'il manque.
2. Retirer les textes du récapitulatif de l'année et du bloc « Mois clos » qui n'ont plus d'appel.
3. Dans `ios/DESIGN.md`, décrire les quatre compositions d'onglet (Accueil, grille, tuiles, liste) et la règle « une composition par onglet ».

## Test acceptance criteria

| Task | Acceptance criteria              |
| ---- | -------------------------------- |
| 1    | Budgets ressemble à la planche « Budgets » ; toucher une case ouvre le bon mois, clos compris ; `BudgetOpensFromListUITests` et `BudgetListPresentationTests` passent |
| 2    | Objectifs ressemble à la planche « Objectifs » ; une tuile à 42 % est remplie à 42 % de sa hauteur ; un objectif en pause reste dans sa liste |
| 3    | Modèles ressemble à la planche « Modèles » |
| 4    | Les planches « Détail d'un objectif » et « Détail d'un modèle » sont reproduites, sans carte blanche en haut ; `SavingsGoalIntervalUITests` et `BudgetLineLongPressTests` passent sans modification |
| 5    | En allemand, anglais et italien, aucun texte nouveau n'apparaît en français ; `ios/DESIGN.md` décrit les quatre onglets |
