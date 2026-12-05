---
status: pending
---

# Instruction: Couche E : iOS

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Domain/Models/Asset.swift ✏️
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── Shared/Components/
    │   │   ├── AssetPickerField.swift ✏️
    │   │   ├── AccountPickerField.swift ✏️
    │   │   └── EditBudgetLineSheet.swift ✏️
    │   └── Features/
    │       ├── Budgets/BudgetDetails/
    │       │   ├── AddBudgetLineSheet.swift ✏️
    │       │   ├── AddBudgetLineSheet+Parts.swift ✏️
    │       │   └── AddBudgetLineSheet+IncomeOrigin.swift ✏️
    │       └── Templates/TemplateDetails/EditTemplateLineSheet.swift ✏️
    └── PulpeTests/
        ├── Domain/Models/AssetLinkTests.swift ✏️
        ├── Features/Budgets/BudgetDetails/AddBudgetLineIncomeOriginTests.swift ✏️
        ├── Shared/Components/EditBudgetLineSheetTests.swift ✏️
        └── Features/Templates/EditTemplateLineSheetTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Suites Swift Testing avec le jeu d'essai du ticket (fixtures `Asset` des tests de la phase 1) ; simulateur `Pulpe Tests`, `-derivedDataPath` dans le scratchpad | cibles compilées | cli |
| Happy path | `AssetPickerField` d'une Dépense sur Compte courant ou « Aucun » (CA1) | titre « Versée sur », sections « Ce que je dois » (Crédit auto) et « Séparés du budget » (Chantier Dupont, Compte commun, sous-titre « Séparé du budget ») ; pas de Livret | cli |
| Happy path | Épargne puis Revenu « Tiré de » (CA2) | Compte courant, Livret, puis la section séparée | cli |
| Happy path | Dépense « Versée sur » Compte commun 1 500 sur Compte courant (CA4, CA11) | `MovementImpact.forecast` rend Compte courant 5 000 → 3 500 puis Compte commun 4 000 → 5 500 | cli |
| Happy path | Épargne 1 500 « Versée sur » Compte commun sans objectif, « En faire une Dépense » (CA10) | phrase et bouton ; nature Dépense, montant, « Compte » et lien gardés | cli |
| Edge case  | « Compte » passé sur Chantier Dupont (CA3) | Dépense : « Dette remboursée », Compte commun effacé ; Épargne : champ caché, lien effacé ; Revenu : le segment « patrimoine » disparaît, l'origine revient à l'habituelle | cli |
| Edge case  | `lineAssetChange` sur un changement de nature Dépense → Épargne qui garde Compte commun (CA9) | `.some("compte-commun")`, plus `nil` (que le serveur lisait comme un effacement) | cli |
| Edge case  | Modification d'un Revenu tiré de Chantier Dupont (CA3) | `DrawnFromAssetCard` en lecture seule ; `AccountPickerField` reçoit `counterpartId` et n'offre plus de compte séparé ; aucun `assetId` envoyé | cli |
| Edge case  | Modification de la Dépense de CA5 après CA14 | Compte commun affiché sous « Versée sur » ; le montant change sans envoyer `assetId` | cli |
| Edge case  | Dépense « Versée sur » Crédit auto (CA12) | plus de texte « Une fois pointée… » sous le champ | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────────┐
│ Nouvelle prévision                        │
│ (1) Dépense · Épargne · Revenu            │
│ (2) 1 500                                 │
│ ┌──────────────────────────────────────┐ │
│ │ (3) Objectif            Aucun      › │ │
│ │ (4) Versée sur          Compte commun│ │
│ │ (5) Si ces 1 500 paient un loyer ou  │ │
│ │     des courses, c'est une Dépense.  │ │
│ │     [En faire une Dépense]           │ │
│ └──────────────────────────────────────┘ │
│ (6) Compte              Compte courant ›  │
│ (7) Ton disponible baisse de 1 500        │
│     6 000 → 4 500                         │
│     Compte courant : 5 000 → 3 500        │
│     Compte commun : 4 000 → 5 500         │
└──────────────────────────────────────────┘
```

1. Nature ; la changer passe par `keptCounterpart`.
2. Montant.
3. Objectif d'une Épargne, inchangé.
4. `AssetPickerField` : menu en trois sections de la liste partagée, titre par `counterpartLabel` ; caché quand la liste est vide.
5. Proposition CA10 sous le champ.
6. `AccountPickerField`, inchangé ; le changer passe par `keptCounterpart`.
7. Bloc d'effet, comptes dans le sens de l'argent (phase 1).

## Tasks to do

### `1)` Le champ d'en face lit la liste partagée (CA1, CA2, CA3, CA12, CA14)

> `AssetPickerField` affiche la liste partagée, avec le même découpage que « Compte ».

1. `AssetPickerField.swift` : nouveau paramètre `accountId: String?` ; le menu (`:62-82`) lit `store.accountChoices(.counterpart(kind:accountId:selectedId: selection))` en sections « Ce que j'ai », « Ce que je dois », « Séparés du budget » (sous-titre « Séparé du budget »), rendues par une petite vue `AccountChoiceSections(choices:selection: Binding<String?>)` extraite de la méthode privée `section` d'`AccountPickerField` (`AccountPickerField.swift:186-197`, qui lit et écrit sa propre `selection`) et posée dans le même fichier, pour servir les deux champs sans recopie.
2. Titre : `AccountSides.counterpartLabel` → « Versée sur », « Dette remboursée », « Tiré de » (`:33-36`) ; `drawn` et `direction` (`:11`, `:22`) disparaissent.
3. Retirer les deux aides (`:42-56`) et leurs entrées de `Localizable.xcstrings` (`:21289`, `:47114`) ; l'anglais de « Versée sur » devient « Paid into ».
4. `isShown(kind:flagEnabled:)` (`:18-20`) devient `isShown(flagEnabled:choices:)` : flag allumé et liste non vide.
5. `Asset.swift` : retirer `TransactionKind.assetDirection` (`:165-174`) ; `assetLink(_:)` (`:176-179`) rend `nil` pour un Revenu, l'`assetId` sinon.

### `2)` Le lien gardé à travers un changement de nature (CA9)

> Un changement de nature dit au serveur le lien qu'il garde.

1. `lineAssetChange` (`Asset.swift:190-195`) : nature inchangée → `assetLinkChange` d'aujourd'hui ; nature changée → `.some(kind.assetLink(assetId))`, `nil` compris (le serveur effaçait sinon un lien gardé, `asset-link.ts:12-19`).
2. `AssetLinkTests.swift:13-28` : retirer les cas d'`assetDirection` et d'`isShown(kind:)` ; ajouter le changement de nature qui garde et celui qui efface.

### `3)` Le formulaire de création (CA1 à CA3, CA9 à CA11)

> La nouvelle prévision pose son compte d'en face depuis la liste partagée.

1. `AddBudgetLineSheet+Parts.swift:133-165` : `AssetPickerField(selection: $assetId, kind: kind, accountId: accountId)` pour Épargne et Dépense, et pour Revenu dans l'origine `.asset` ; `showsAssetPicker` lit `isShown(flagEnabled:choices:)`.
2. `AddBudgetLineSheet+IncomeOrigin.swift:62-69` : `offersAsset` vrai si la liste `counterpart` du Revenu pour le « Compte » courant n'est pas vide ; `resetIncompatibleOriginState` (`:110-116`) remet l'origine habituelle quand l'origine `.asset` n'est plus offerte.
3. `AddBudgetLineSheet.swift:182-189` : le changement de nature pose `assetId = AccountSides.keptCounterpart(...)` (nature d'avant, `stored: nil`) au lieu de `nil` ; ajouter `.onChange(of: accountId)` qui fait de même et rappelle `resetIncompatibleOriginState`.
4. `AddBudgetLineIncomeOriginTests.swift` (suite `AddBudgetLineAssetOriginTests`, `:5-33`) : `offersAsset` sur « Compte » séparé ; le cas « cold store » (`:6`) reste vrai.

### `4)` Les formulaires de modification (CA3, CA9, CA12, CA14)

> Une prévision ou une ligne de modèle enregistrée montre son compte d'en face, et un Revenu garde son origine figée.

1. `EditBudgetLineSheet.swift:136-141` : `AssetPickerField(…, accountId: accountId)` pour Épargne et Dépense ; `AccountPickerField(selection: $accountId, link: linkedAssetId, counterpartId: …)`, qui reçoit `budgetLine.assetId` tant que la ligne reste un Revenu tiré d'un compte.
2. `AccountPickerField.swift:71-73` : paramètre `counterpartId: String? = nil` passé à `.account(selectedId:counterpartId:)`.
3. `EditBudgetLineSheet.swift:174-178` et `EditTemplateLineSheet.swift:179-183` : changement de nature et de « Compte » par `keptCounterpart`, `stored` = la ligne ouverte ; `assetChange` (`:400-402`, `:373-375`) passe par le `lineAssetChange` corrigé.
4. `EditTemplateLineSheet.swift:149-157` : même champ, sans Revenu (`:370-371` inchangé).
5. `EditBudgetLineSheetTests.swift:252-264`, `EditTemplateLineSheetTests.swift:329` : garder « un Revenu figé n'envoie rien » ; ajouter CA9 (Dépense → Épargne garde Compte commun et l'envoie) et CA14 (montant seul : aucun `assetId`).

### `5)` La proposition « En faire une Dépense » (CA10)

> Une Épargne versée sur un compte séparé, sans objectif, propose de devenir une Dépense.

1. Dans `AssetPickerField.swift` (aucun fichier nouveau, donc aucun `xcodegen` requis) : vue `ExpenseSuggestion(kind:savingsGoalId:amount:counterpartId:onConvert:)`, montrée si Épargne, sans objectif, montant > 0 et compte d'en face séparé ; texte « Si ces \(montant) paient un loyer ou des courses, c'est une Dépense. » (montant formaté comme `ImpactBlock`) et bouton « En faire une Dépense ».
2. Placée sous le champ dans la création, la modification et la ligne de modèle ; `onConvert` pose `kind = .expense`, ce qui passe par le gestionnaire de changement de nature.
3. Entrées fr/en/de/it dans `Localizable.xcstrings` ; une fonction statique `ExpenseSuggestion.isShown(...)` testée : montrée, cachée avec objectif, sur Livret, montant 0.

### `6)` Preuves de la couche

> iOS compile, ses suites passent, et chaque règle nouvelle a vu son test rouge.

1. Casser une fois puis rétablir : `lineAssetChange` (le cas CA9 échoue) ; le passage d'`accountId` à la liste ; la condition « sans objectif ».
2. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AssetLinkTests -only-testing:PulpeTests/AddBudgetLineAssetOriginTests -only-testing:PulpeTests/AddBudgetLineIncomeOriginTests -only-testing:PulpeTests/EditBudgetLineSheetTests -only-testing:PulpeTests/EditTemplateLineSheetTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu et non nul.
3. `pnpm test:lexicon` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le menu d'en face montre les listes de CA1 et CA2 en trois sections, le titre suit la liste, aucune aide ne reste sous le champ, et Compte commun enregistré en CA14 est affiché. |
| 2    | Un changement de nature envoie le lien gardé ou `null` ; une modification sans changement de nature ni de lien n'envoie pas `assetId`. |
| 3    | En création, CA1 à CA3, CA9 et CA11 se voient comme le ticket les décrit ; le segment « patrimoine » d'un Revenu disparaît sur un « Compte » séparé. |
| 4    | En modification, le Revenu figé garde sa carte en lecture seule et son « Compte » n'offre plus de compte séparé ; CA9 et CA14 tiennent sur la prévision et la ligne de modèle. |
| 5    | La proposition CA10 apparaît sous le champ et change la nature en gardant montant, « Compte » et lien ; elle ne s'affiche ni avec un objectif ni sur Livret. |
| 6    | Chaque cassure fait échouer un test ; la commande ciblée exécute plus de zéro test et est verte ; `pnpm test:lexicon` est vert. |
