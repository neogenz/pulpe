---
status: pending
---

# Instruction: iOS : réglage, champ « Compte », sections, bloc d'effet, annonces

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── App/
    │   │   ├── FloatingAddFlow.swift ✏️
    │   │   ├── DeepLinkAddExpenseSheet.swift ✏️
    │   │   ├── GoalWithdrawalFlow.swift ✏️
    │   │   └── NetWorthAccountsUITestHarness.swift ✏️
    │   ├── Domain/
    │   │   ├── Models/
    │   │   │   ├── Asset.swift ✏️
    │   │   │   ├── Budget.swift ✏️
    │   │   │   └── BudgetTemplate.swift ✏️
    │   │   ├── Services/TemplateService.swift ✏️
    │   │   └── Store/
    │   │       ├── AssetStore.swift ✏️
    │   │       └── CurrentMonthStore.swift ✏️
    │   ├── Shared/Components/
    │   │   ├── AccountPickerField.swift ✏️
    │   │   ├── ImpactBlock.swift ✏️
    │   │   ├── EditBudgetLineSheet.swift ✏️
    │   │   ├── BudgetLineEditImpact.swift ✏️
    │   │   └── MovementSheet/
    │   │       ├── MovementImpact.swift ✏️
    │   │       ├── MovementSheet.swift ✏️
    │   │       ├── MovementSheet+Question.swift ✏️
    │   │       ├── MovementSheetContext.swift ✏️
    │   │       └── MovementLinePicker.swift ✏️
    │   └── Features/
    │       ├── Account/PreferencesView.swift ✏️
    │       ├── NetWorth/
    │       │   ├── AssetFormSheet.swift ✏️
    │       │   ├── AssetFormDraft.swift ✏️
    │       │   ├── NetWorthAssetRow.swift ✏️
    │       │   └── NetWorthView.swift ✏️
    │       ├── SavingsGoals/
    │       │   ├── Components/GoalDeletionSheet.swift ✏️
    │       │   ├── Simulator/GoalPlanApplyRecapSheet+V2.swift ✏️
    │       │   └── Simulator/GoalPlanSimulatorSheet+V2.swift ✏️
    │       ├── CurrentMonth/
    │       │   ├── CurrentMonthView+SavingsWithdrawal.swift ✏️
    │       │   ├── Pages/ToPointPage.swift ✏️
    │       │   └── Components/HomeTodoPresentation.swift ✏️
    │       ├── Templates/
    │       │   ├── TemplatePresentation.swift ✏️
    │       │   └── TemplateDetails/
    │       │       ├── TemplateDetailsView.swift ✏️
    │       │       ├── TemplateDetailsView+Content.swift ✏️
    │       │       ├── EditTemplateLineSheet.swift ✏️
    │       │       └── EditTemplateLineSheet+Propagation.swift ✏️
    │       └── Budgets/BudgetDetails/
    │           ├── AddBudgetLineSheet.swift ✏️
    │           ├── AddBudgetLineSheet+Parts.swift ✏️
    │           ├── BudgetMovementSheet.swift ✏️
    │           ├── BudgetDetailsView.swift ✏️
    │           ├── BudgetLineDetailPage+Hero.swift ✏️
    │           ├── DeleteForecastConfirmation.swift ✏️
    │           ├── PostponeConfirmation.swift ✏️
    │           ├── SeparatedAccountSection.swift ✅
    │           ├── Spread/SpreadExistingSheet.swift ✏️
    │           ├── Spread/SpreadExistingCalculator.swift ✏️
    │           ├── Routing/BudgetDetailSheetContent.swift ✏️
    │           ├── State/BudgetDataStore.swift ✏️
    │           ├── State/BudgetDataStore+Ledger.swift ✏️
    │           └── Projection/
    │               ├── BudgetDetailsProjector.swift ✏️
    │               ├── BudgetDetailsProjector+Sections.swift ✏️
    │               └── BudgetDetailsScreenState.swift ✏️
    └── PulpeTests/
        ├── Domain/
        │   ├── Models/
        │   │   ├── AccountLinkTests.swift ✏️
        │   │   ├── AssetCodableTests.swift ✏️
        │   │   └── SeparatedAccountsCodableTests.swift ✅
        │   └── Store/AssetStoreTests.swift ✏️
        ├── Shared/Components/
        │   ├── MovementImpactTests.swift ✏️
        │   └── BudgetLineEditImpactTests.swift ✏️
        └── Features/
            ├── NetWorth/
            │   ├── AssetFormDraftTests.swift ✏️
            │   ├── NetWorthAssetRowTests.swift ✏️
            │   └── NetWorthDefaultAccountTests.swift ✏️
            ├── CurrentMonth/ToPointPresentationTests.swift ✏️
            ├── Templates/
            │   ├── TemplatePresentationTests.swift ✏️
            │   └── EditTemplateLineSheetTests.swift ✏️
            └── Budgets/BudgetDetails/
                ├── CatchUpPlanTests.swift ✏️
                ├── BudgetDetailsCoordinatorTests.swift ✏️
                ├── Spread/SpreadExistingPresentationTests.swift ✏️
                └── Projection/BudgetDetailsScreenStateProjectionTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures Swift du jeu d'essai (mêmes chiffres que la phase 1) ; en local, schéma `PulpeLocal` sur l'API locale, flag `net_worth` allumé, simulateur `Pulpe Tests` | disponible 6 000, fortune 25 000 | system |
| Happy path | Décoder un détail et des lignes de modèle avec `separatedAccounts`, puis sans (CA32) | sections lues ; sans le champ, `[]` | system |
| Happy path | `AssetFormDraft` sur non, compte par défaut (CA1, CA6) ; `NetWorthAssetRow` (CA3) ; Préférences et menu (CA5) | texte CA1, « Revolut ne sera plus ton compte par défaut » ; badge ; Chantier Dupont absent | system |
| Happy path | Projection du détail (CA11, CA14, CA18) ; À pointer (CA30) | section après les autres, « Entrées 10 000 · Sorties 8 000 » ; groupe par compte, compté dans « … à pointer » | system |
| Happy path | `MovementImpact` et `ImpactBlock` : CA24–CA28 ; montants masqués | textes et chiffres du ticket ; noms gardés, chiffres cachés | system |
| Happy path | Annonces hors formulaire (CA29) : « Aucune prévision », suppression et report de Carreleur, propagation de modèle, lissage, dépassement de 500 | « Ton disponible ne bouge pas », « Chantier Dupont : 17 000 → 20 000 », « Carreleur est dépassée : le surplus sort de Chantier Dupont. », « Ces 500 sortent de Chantier Dupont. » ; « Rattraper le dépassement » ignore Carreleur | system |
| Happy path | Simulateur : parcours CA8, CA12, CA13, CA21, CA31 | section, prévision proposée sous Chantier Dupont, disponible 6 000 puis 1 000, modèle hors totaux, objectif 500 | system |
| Edge case  | Flag éteint (CA4, CA28) avec un mouvement séparé | ni réglage ni champ ; bloc limité au disponible ; section affichée | system |
| Edge case  | Création d'un mouvement séparé, avant le rechargement du détail | jamais inséré dans les listes du budget : le disponible ne bouge pas avant le rechargement | system |
| Teardown   | Tests sans état partagé ; base locale remise par `bun run supabase:reset` | état de départ | system |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ (1) Novembre · Disponible 6 000       │
├──────────────────────────────────────┤
│ (2) Prévisions / Mouvements (budget)  │
├──────────────────────────────────────┤
│ (3) Chantier Dupont [Séparé du budget]│
│     Ne compte pas dans Disponible…    │
│     Entrées 10 000 · Sorties 8 000    │
│     lignes : pointer, modifier, swipe │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ (4) MovementSheet : montant, nature   │
│ (5) AccountPickerField                │
│     … Séparés du budget               │
│ (6) ImpactBlock                       │
│     Ton disponible ne bouge pas       │
│     Une fois pointée :                │
│     Chantier Dupont : 20 000 → 17 000 │
│ (7) [Enregistrer]                     │
└──────────────────────────────────────┘
```

1. Hero du mois, calculé sur la part budget (inchangé).
2. Listes du budget existantes, sans mouvement séparé.
3. Section d'un compte séparé, sous les autres, ordre alphabétique, même flag éteint.
4. Champs existants de la feuille.
5. Champ « Compte » groupé par `AccountSides.accountChoices`.
6. `ImpactBlock` déplacé après le champ « Compte » : verdict, chiffres, lignes de compte.
7. Bouton d'enregistrement, jamais bloqué par le bloc.

## Tasks to do

### `1)` Modèles et lectures

> L'app lit les sections du serveur et écrit le réglage.

1. `Asset.swift` : `AssetCreate.separatedFromBudget`, `AssetUpdate.separatedFromBudget`, `NetWorth.rates` (`decodeIfPresent ?? [:]`).
2. `Budget.swift` : `SeparatedAccountMovements` et `separatedAccounts` sur `BudgetDetails` et `BudgetWithDetails` (`decodeIfPresent ?? []`).
3. `BudgetTemplate.swift` et `TemplateService.swift` : `SeparatedTemplateLines`, lecture de `separatedAccounts` sur `GET /budget-templates/:id/lines`.
4. `SeparatedAccountsCodableTests.swift` : avec et sans le champ.

### `2)` Le réglage et le compte par défaut

> Le réglage, son texte et le compte par défaut suivent la fonction partagée.

1. `AssetFormDraft.swift` et `AssetFormSheet.swift` : bascule « Compter dans mon budget du mois », texte CA1 sur non, avertissement CA6 ; absent flag éteint.
2. `NetWorthAssetRow.swift` : badge ; `NetWorthView.swift` : « Utiliser par défaut dans le budget » seulement si `AccountSides.isAccountOffered(…, .defaultAccount, id)`, réglages rechargés après une séparation.
3. `PreferencesView.swift` : liste = `AccountSides.accountChoices(assets, request: .defaultAccount)`.

### `3)` Le champ « Compte »

> Un seul appel décide de la liste.

1. `AssetStore.accountChoices` remplacé par `AccountSides.accountChoices(…, .account(selectedId:))` ; `AccountPickerField.swift` ajoute le groupe « Séparés du budget » et son badge.

### `4)` Sections du budget et À pointer

> Les mouvements séparés ont leur section, se pointent, se modifient, se suppriment.

1. `BudgetDataStore.swift` et `CurrentMonthStore.swift` : gardent `separatedAccounts` ; pointage, modification, suppression trouvent l'élément dans une section ; une création ou un changement de compte place l'élément par `AccountSides.movementSide`, puis le rechargement existant.
2. `BudgetDetailsProjector.swift`, `+Sections.swift`, `BudgetDetailsScreenState.swift` : une section par compte après les autres, filtre pointé et recherche appliqués ; `SeparatedAccountSection.swift` : titre, badge, ligne, « Entrées · Sorties » par `BudgetFormulas`.
3. `ToPointPage.swift`, `HomeTodoPresentation.swift` : groupe par compte séparé sous les autres, compté dans « … à pointer » et dans « Tout est pointé » (CA30).
4. `TemplateDetailsView.swift`, `+Content.swift` : sections du modèle, totaux sur les lignes du budget seulement (CA21).

### `5)` Bloc d'effet dans les formulaires

> Le bloc vient du calculateur partagé et se place après le champ « Compte ».

1. `ImpactBlock.swift` : lignes de compte, « Une fois pointée : » / « Une fois pointé : », négatif en ocre, devise du compte, `sensitiveAmount` sur les chiffres seulement, une lecture VoiceOver d'un seul tenant (CA28).
2. `MovementImpact.swift`, `BudgetLineEditImpact.swift` : calcul délégué à `MovementEffect.compute` (mois = budget + sections, `separatedIds` = sections ∪ comptes séparés chargés, fortune, `rates`) ; textes existants gardés pour le budget. Les mois passés aux calculs deviennent « budget + sections » partout où ils se construisent : `BudgetDataStore+Ledger.swift`, `BudgetDetailSheetContent.swift` (`monthLedger`), `SpreadExistingCalculator.swift`, `EditTemplateLineSheet+Propagation.swift`.
3. `MovementSheet.swift`, `AddBudgetLineSheet.swift`, `AddBudgetLineSheet+Parts.swift`, `EditBudgetLineSheet.swift` : `ImpactBlock` après `AccountPickerField` ; la note de modification d'une prévision passe dans le bloc (CA27).
4. `TemplatePresentation.availableImpact` → `MovementEffect.templateLine` ; `EditTemplateLineSheet.swift` : « Le disponible de départ du modèle ne bouge pas » pour une ligne séparée.

### `6)` Annonces hors formulaire

> Chaque annonce d'effet reprend le verdict du bloc et ses lignes de compte.

1. `MovementSheetContext.swift` gagne les sections, les comptes et `rates` ; ses constructeurs les passent (`FloatingAddFlow.swift`, `DeepLinkAddExpenseSheet.swift`, `GoalWithdrawalFlow.swift`, `CurrentMonthView+SavingsWithdrawal.swift`, `BudgetMovementSheet.swift`, `NetWorthAccountsUITestHarness.swift`) ; `MovementLinePicker.swift` : prévisions séparées sous leur compte (CA12) ; texte « Aucune prévision » selon l'effet.
2. `DeleteForecastConfirmation.swift`, `PostponeConfirmation.swift`, `EditTemplateLineSheet+Propagation.swift`, `SpreadExistingSheet.swift` : verdict et lignes de compte de `MovementEffect.compute`, calculés à l'affichage.
3. `MovementSheet+Question.swift`, `BudgetLineDetailPage+Hero.swift` : textes de dépassement nommant le compte séparé ; sur une prévision séparée, `BudgetLineDetailPage+Hero.swift` cache « Rattraper sur une autre prévision » (`onCatchUp`) et sa phrase ; `BudgetDetailsView.swift` « Rattraper le dépassement » ne lit que le budget (test).
4. `GoalDeletionSheet.swift` : le disponible libéré ignore les lignes `separated`. `GoalPlanApplyRecapSheet+V2.swift`, `GoalPlanSimulatorSheet+V2.swift` : vérifier si les lignes qu'écrit un plan peuvent porter un compte séparé ; si oui, ne compter que le budget, sinon une ligne de commentaire dit pourquoi rien ne change.

### `7)` Textes et preuves

> Les textes existent et chaque scénario est prouvé.

1. `Localizable.xcstrings` : chaînes nouvelles fr, en, de, it.
2. Tests listés dans la projection ; `xcodegen generate --use-cache`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeTests/SeparatedAccountsCodableTests -only-testing:PulpeTests/AssetCodableTests CODE_SIGNING_ALLOWED=NO` vert, nombre exécuté lu (CA32). |
| 2 | `-only-testing:PulpeTests/AssetFormDraftTests -only-testing:PulpeTests/NetWorthAssetRowTests -only-testing:PulpeTests/NetWorthDefaultAccountTests` vert : CA1, CA3, CA4, CA5, CA6. |
| 3 | `-only-testing:PulpeTests/AssetStoreTests -only-testing:PulpeTests/AccountLinkTests` vert : CA7, CA18. |
| 4 | `-only-testing:PulpeTests/BudgetDetailsScreenStateProjectionTests -only-testing:PulpeTests/BudgetDetailsCoordinatorTests -only-testing:PulpeTests/ToPointPresentationTests -only-testing:PulpeTests/TemplatePresentationTests` vert : CA11, CA13, CA14, CA18, CA21, CA22, CA30. |
| 5 | `-only-testing:PulpeTests/MovementImpactTests -only-testing:PulpeTests/BudgetLineEditImpactTests -only-testing:PulpeTests/EditTemplateLineSheetTests` vert : CA24–CA28 avec les textes du ticket. |
| 6 | `-only-testing:PulpeTests/SpreadExistingPresentationTests -only-testing:PulpeTests/CatchUpPlanTests -only-testing:PulpeTests/MovementImpactTests` vert : CA29 (dont « Rattraper sur une autre prévision » caché et le disponible libéré d'un objectif sans ligne séparée) ; au simulateur, la suppression de Carreleur pointée annonce « Chantier Dupont : 17 000 → 20 000 » et « Dans quelle prévision ? » propose Carreleur depuis le bouton d'ajout flottant. |
| 7 | `xcodebuild build -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' CODE_SIGNING_ALLOWED=NO` vert, widget compris ; parcours CA8, CA12, CA13, CA21, CA31 faits au simulateur. |
