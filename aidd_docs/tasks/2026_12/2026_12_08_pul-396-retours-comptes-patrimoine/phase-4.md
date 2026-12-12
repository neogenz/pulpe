---
status: pending
---

# Instruction: Phase 4 — iOS (SwiftUI) : skeletons `Mon patrimoine`, virements `Budget ↔ Séparé`, `assetId` dans `MovementSheet`, libellés directionnels, note « hors budget » et i18n

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/
    │   │   └── Localizable.xcstrings ✏️
    │   ├── Domain/
    │   │   └── Store/
    │   │       └── AssetStore.swift ✏️
    │   ├── Shared/
    │   │   └── Components/
    │   │       ├── AccountPickerField.swift ✏️
    │   │       ├── BudgetLineEditImpact.swift ✏️
    │   │       ├── EditBudgetLineSheet.swift ✏️
    │   │       ├── ImpactBlock.swift ✏️
    │   │       └── MovementSheet/
    │   │           ├── MonthLedger+Effect.swift ✏️
    │   │           ├── MovementImpact.swift ✏️
    │   │           ├── MovementSheet.swift ✏️
    │   │           ├── MovementSheet+Details.swift ✏️
    │   │           ├── MovementSheet+Question.swift ✏️
    │   │           └── MovementSheet+Submit.swift ✏️
    │   └── Features/
    │       ├── NetWorth/
    │       │   ├── NetWorthView.swift ✏️
    │       │   ├── NetWorthView+Skeleton.swift ✅
    │       │   ├── AssetDetailView.swift ✏️
    │       │   ├── AssetDetailView+Skeleton.swift ✅
    │       │   ├── TransferFormDraft.swift ✏️
    │       │   └── TransferFormSheet.swift ✏️
    │       ├── Budgets/
    │       │   └── BudgetDetails/
    │       │       ├── AddBudgetLineSheet.swift ✏️
    │       │       └── AddBudgetLineSheet+Parts.swift ✏️
    │       └── Templates/
    │           ├── TemplateDetails/
    │           │   └── EditTemplateLineSheet.swift ✏️
    │           └── TemplateList/
    │               └── CreateTemplateView.swift ✏️
    └── PulpeTests/
        ├── Features/
        │   ├── NetWorth/
        │   │   └── TransferFormDraftTests.swift ✏️
        │   ├── CurrentMonth/
        │   │   └── MovementSheetTests.swift ✏️
        │   └── Budgets/
        │       └── BudgetDetails/
        │           └── EditTransactionLogicTests.swift ✏️
        └── Shared/
            └── Components/
                ├── BudgetLineEditImpactTests.swift ✏️
                ├── EffectAnnouncementTests.swift ✏️
                ├── MovementImpactSeparatedTests.swift ✏️
                ├── MovementImpactTests.swift ✏️
                └── SeparatedAccountCopyTests.swift ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | `xcodegen generate --use-cache` après ajout des deux fichiers `*+Skeleton.swift`, simulateur iOS prêt avec compte test (`net_worth` actif) | projet Xcode généré, build et suite `PulpeTests` compilent sans warning Swift 6 ni SwiftLint | cli |
| Happy path | Ouvrir l'onglet `Mon patrimoine` puis taper un compte en chargement initial | `NetWorthSkeletonView` puis `AssetDetailSkeletonView` s'affichent avec `.shimmering()` (respect Reduce Motion) ; la pagination en bas d'historique garde son `ProgressView()` | system |
| Happy path | Ouvrir « Noter un virement » depuis `Compte courant`, choisir « Vers : 3ème pilier », saisir 4 500 CHF | sélecteur « Compté comme : Épargne (défaut) / Dépense » + description préremplie modifiable « Virement vers 3ème pilier » ; `ImpactBlock` affiche le mois cible et les deux comptes ; la validation crée la `Transaction` pointée via `AssetStore` et rafraîchit patrimoine + budgets | cli |
| Happy path | Ouvrir `MovementSheet` (`+` rapide), choisir Épargne 4 500 CHF, « Pris sur : Compte courant », « Versée sur : 3ème pilier » | `ExpenseSuggestion` affichée sans bloquer, `ImpactBlock` annonce Disponible −4 500 + les deux comptes, `TransactionCreate` porte `assetId` | cli |
| Happy path | Modifier une `Transaction` libre `income` déjà liée (`assetId = 3ème pilier`) dans `MovementSheet` | `AssetPickerField` (« Tiré de ») est affiché et éditable ; `TransactionUpdate` persiste le changement ou l'effacement (sans gel `lineAssetChange`) ; en création d'un Revenu dans `+`, « Tiré de » n'est pas affiché | cli |
| Happy path | Vérifier les libellés de `AccountPickerField` sur `MovementSheet`, `AddBudgetLineSheet`, `EditBudgetLineSheet`, `EditTemplateLineSheet` et `AddTemplateLineSheet` (`CreateTemplateView`) | `.expense` → « Payé depuis », `.saving` → « Pris sur », `.income` → « Reçu sur » (les 4 appels hors mouvements gardent leur libellé actuel) | cli |
| Happy path | Sélectionner un compte séparé comme compte principal sur les 4 écrans à `ImpactBlock` | note explicite « hors budget » affichée avec `noteHasAmount: false` (non floutée quand montants masqués) et incluse dans `accessibilitySummary` | cli |
| Edge case | Virement `Budget ↔ Séparé` sur une date sans budget existant ; ou comptes EUR avec budget CHF ; ou édition d'un `asset_transfer` existant | date sans budget : validation désactivée + message explicite ; EUR : conversion via `CurrencyConversionService.shared` ; édition d'un `asset_transfer` : « Vers » limité au même côté | cli |
| Teardown | Fin des suites `xcodebuild test` | aucun fichier temporaire laissé dans le dépôt | cli |

## Wireframe

```txt
┌────────────────────────────────────────┐
│ (1) PageHeader skeleton (titre + type) │
├────────────────────────────────────────┤
│ (2) Résumé skeleton :                  │
│     [ ██████████ ]  (amountHero)       │
│     [ ██████████████ ]  (légende)      │
│     [ ██████ ]  [ █████████ ] (boutons)│
├────────────────────────────────────────┤
│ (3) Section « Historique »             │
│     ┌────────────────────────────────┐ │
│     │ [ ████████ ]          [ ████ ] │ │
│     │ ────────────────────────────── │ │
│     │ [ ███████ ]           [ ████ ] │ │
│     │ ────────────────────────────── │ │
│     │ [ █████████ ]         [ ████ ] │ │
│     └────────────────────────────────┘ │
└────────────────────────────────────────┘

┌────────────────────────────────────────┐
│ (4) Sheet : Noter un virement (iOS)    │
│     HeroAmountField [ 4 500.00 CHF ]   │
│     FormCard : Date · De · Vers        │
│     (5) Si Budget↔Séparé :             │
│         Compté comme [Épargne|Dépense] │
│         Description [Virement vers…]   │
│     (6) ImpactBlock (mois + 2 comptes) │
│     [ Noter le virement ]              │
└────────────────────────────────────────┘
```

1. En-tête skeleton `PageHeader` (`AssetDetailSkeletonView` / `NetWorthSkeletonView`) utilisant `SkeletonShape` + `DesignTokens.Skeleton`.
2. Bloc résumé skeleton reflétant la géométrie de `AssetDetailView.summary` (ou `NetWorthHero` sur la liste) sans promesse d'éléments conditionnels (Sankey/projection omis).
3. Carte `.pulpeSurfaceCard()` avec 3–4 lignes d'historique (ou groupes d'actifs sur la liste), l'ensemble enveloppé dans `.shimmering()`.
4. Feuille `TransferFormSheet` avec montant hero, date et sélecteurs `De` / `Vers` (deux côtés à la création, même côté en édition).
5. Carte conditionnelle inter-côtés : sélecteur `Épargne` (défaut) / `Dépense` pour `Budget → Séparé`, champ description prérempli modifiable, ou erreur si aucun budget n'existe pour la date ou si la conversion FX échoue.
6. `ImpactBlock` montrant le mois cible (« Disponible de [mois] ») et les deux comptes.

## Tasks to do

### `1)` Créer les skeletons iOS pour `Mon patrimoine` (liste et détail)

> Les chargements initiaux de `NetWorthView` et `AssetDetailView` affichent des skeletons `.shimmering()` alignés sur le reste d'iOS.

1. Créer `ios/Pulpe/Features/NetWorth/NetWorthView+Skeleton.swift` (`NetWorthSkeletonView`) et `ios/Pulpe/Features/NetWorth/AssetDetailView+Skeleton.swift` (`AssetDetailSkeletonView`) avec `SkeletonShape`, `DesignTokens.Skeleton`, `.pulpeSurfaceCard()` et `.shimmering()` (respect Reduce Motion + labels d'accessibilité), en suivant `SavingsGoalsListView+Skeleton.swift`.
2. Remplacer `case .loading: LoadingView()` par `NetWorthSkeletonView()` dans `NetWorthView.swift` (L54) et par `AssetDetailSkeletonView()` dans `AssetDetailView.swift` (L20), en laissant `ProgressView()` dans `pageFooter` (L147) intact.
3. Exécuter `cd ios && xcodegen generate --use-cache` pour enregistrer les deux nouveaux fichiers dans le projet Xcode.

### `2)` Libellés directionnels et note « hors budget » sur iOS

> Chaque formulaire de mouvement nomme clairement la direction du compte principal et explique l'effet « hors budget » quand un compte séparé y est sélectionné.

1. Dans `ios/Pulpe/Shared/Components/AccountPickerField.swift`, ajouter une dérivation de libellé directionnel par `TransactionKind` (`.expense` → « Payé depuis », `.saving` → « Pris sur », `.income` → « Reçu sur ») et l'appliquer sur les 5 formulaires de mouvement (`MovementSheet.swift`, `AddBudgetLineSheet.swift`, `EditBudgetLineSheet.swift`, `EditTemplateLineSheet.swift`, `CreateTemplateView.swift` / `AddTemplateLineSheet`), sans changer les 4 appels hors mouvements.
2. Dans `ImpactBlock.swift` et `MovementImpact.swift`, ajouter le support de la note explicite « hors budget » (avec `noteHasAmount: false` et inclusion dans `accessibilitySummary`), différenciant `.income` vs `.expense`/`.saving`, et la brancher dans `MovementSheet+Question.swift`, `AddBudgetLineSheet+Parts.swift`, `EditBudgetLineSheet.swift` + `BudgetLineEditImpact.swift`, et `EditTemplateLineSheet.swift`.

### `3)` Ajouter `assetId` sur les mouvements libres dans `MovementSheet`

> Le `+` rapide iOS permet de lier une Épargne/Dépense libre à un compte d'en face et d'éditer « Tiré de » sur un Revenu libre déjà lié.

1. Dans `MonthLedger+Effect.swift` et `MovementImpact.swift`, transmettre `assetId` de `Transaction` / `MovementImpact.Draft` vers `MovementEffect.Item` (au lieu de `nil`).
2. Dans `MovementSheet.swift`, `MovementSheet+Details.swift`, `MovementSheet+Question.swift` et `MovementSheet+Submit.swift` :
   - Ajouter `@State var assetId: String?` (initialisé depuis `tx.assetId`).
   - Pour les mouvements libres (`selectedLineId == nil`), afficher `AssetPickerField` + `ExpenseSuggestion` pour `.expense`/`.saving`, et afficher `AssetPickerField` (« Tiré de ») pour `.income` **uniquement en mode édition quand `context.editing?.assetId != nil`** (jamais en création d'un Revenu).
   - Réconcilier `assetId` via `AccountSides.keptCounterpart` lors des changements de `kind` / `accountId`, passer `link:` / `counterpartId:` à `AccountPickerField`, et alimenter `MovementImpact.Draft` (`impact` et `unplannedSubtitle`).
   - À la soumission : envoyer `assetId` dans `TransactionCreate` (libre non-income) et émettre le diff tri-state `data.assetId` dans `TransactionUpdate` (y compris sur un revenu libre déjà lié, sans utiliser `lineAssetChange`, et en omettant `assetId` si `tx.sourceSavingsGoalId != null`).

### `4)` Supporter les virements `Budget ↔ Séparé` dans `TransferFormDraft`, `TransferFormSheet` et `AssetStore`

> Un virement inter-côtés à la création résout le budget cible, gère la conversion FX, montre l'aperçu complet et écrit une `Transaction` libre pointée.

1. Dans `TransferFormDraft.swift`, passer `allowCrossSide: !isEditing` à `.transferTo(...)`, `keptTransferTo` et `transferToHint` ; ajouter les propriétés et helpers inter-côtés (`isCrossSide`, `crossSideKind` par défaut `.saving`, description préremplie modifiable, résolution de période via `BudgetPeriodCalculator.periodForDate` + `payDayOfMonth`, validation « aucun budget pour ce mois », construction de `TransactionCreate` avec métadonnées FX et `transactionDate` + `checkedAt` alignés sur la date choisie : `now` pour aujourd'hui, début de journée locale pour un jour passé).
2. Dans `TransferFormSheet.swift`, lire `@Environment(BudgetListStore.self)` et `@Environment(UserSettingsStore.self)`, charger les budgets + les détails du budget cible (`BudgetDetailCache.shared` / `BudgetService.shared`), calculer la conversion FX via `CurrencyConversionService.shared`, afficher le bloc inter-côtés et `ImpactBlock` sur le mois cible, et soumettre via `AssetStore`.
3. Dans `AssetStore.swift`, exposer une écriture dédiée (ex. `createCrossSideTransfer(_:)`) qui appelle `TransactionService.shared.createTransaction(_:)`, rafraîchit `AssetStore` et déclenche `notifyBudgetDataMutation()` (invalidant `currentMonthStore`, `budgetListStore`, `dashboardStore` et `BudgetDetailCache.shared`).

### `5)` Traductions `Localizable.xcstrings` et tests iOS

> Toutes les chaînes iOS sont traduites en `fr`/`en`/`de`/`it` et les suites Swift Testing passent au vert.

1. Ajouter toutes les nouvelles chaînes dans `ios/Pulpe/Resources/Localizable.xcstrings` (`fr` + `de`, `en`, `it`).
2. Mettre à jour et compléter les tests dans `TransferFormDraftTests.swift`, `MovementSheetTests.swift`, `EditTransactionLogicTests.swift`, `BudgetLineEditImpactTests.swift`, `EffectAnnouncementTests.swift`, `MovementImpactSeparatedTests.swift`, `MovementImpactTests.swift` et `SeparatedAccountCopyTests.swift`.
3. Exécuter `xcodebuild test` sur le schéma de tests iOS (vérifier `** TEST SUCCEEDED **` et le nombre de tests exécutés > 0) ainsi que SwiftLint.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `NetWorthView` et `AssetDetailView` affichent leurs skeletons `.shimmering()` en état `.loading`, conservent `ProgressView()` pour `isLoadingMore`, et `xcodegen generate --use-cache` réussit sans erreur. |
| 2 | Les 5 formulaires de mouvement affichent `Payé depuis` / `Pris sur` / `Reçu sur` selon la nature ; `ImpactBlock` affiche la note « hors budget » (`noteHasAmount: false`) dès que le compte principal est séparé, et les tests d'accessibilité et de copie passent. |
| 3 | `MovementSheet` gère `assetId` sur les mouvements libres (`Versée sur`/`Dette remboursée` + `ExpenseSuggestion` en Épargne/Dépense ; `Tiré de` éditable uniquement en modification sur un Revenu déjà lié) et met à jour `ImpactBlock` et `TransactionCreate`/`TransactionUpdate`. |
| 4 | `TransferFormSheet` permet la création `Budget ↔ Séparé` (nature `Épargne` défaut / `Dépense`, description préremplie modifiable, aperçu du mois cible, conversion FX, blocage si mois sans budget) et met à jour `AssetStore` + stores budgétaires ; l'édition d'un `asset_transfer` reste même côté. |
| 5 | `Localizable.xcstrings` contient les 4 langues sans clé manquante, SwiftLint est propre et `xcodebuild test` affiche `** TEST SUCCEEDED **` avec toutes les suites ciblées exécutées. |
