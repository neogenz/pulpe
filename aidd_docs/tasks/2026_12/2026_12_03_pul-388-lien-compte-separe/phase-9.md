---
status: pending
---

# Instruction: PUL-393 ios : « Son argent est sur » et la question « Cet argent compte-t-il déjà dans ton budget ? » à la création

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── Domain/
    │   │   ├── Models/Asset.swift ✏️
    │   │   └── Store/AssetStore.swift ✏️
    │   └── Features/NetWorth/
    │       ├── AssetFormDraft.swift ✏️
    │       ├── AssetFormSheet.swift ✏️
    │       ├── AssetCreationSourceField.swift ✏️
    │       └── AssetHoldingAccountField.swift ✏️
    └── PulpeTests/
        ├── Domain/
        │   ├── Models/AssetCodableTests.swift ✏️
        │   └── Store/AssetStoreTests.swift ✏️
        └── Features/NetWorth/AssetFormDraftTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Swift Testing, devise CHF, Compte courant (budget, 5 000), Compte pro (budget, 5 000), Revolut (budget, 200), Livret EUR (budget), `AppLocale` français | brouillon de création prêt | cli |
| Happy path | Chantier Dupont, 20 000, séparé, sans origine, « Son argent est sur » → Compte pro (Maya) | `AssetCreate` encodé avec `"holdingAccountId":"<Compte pro>"`, sans `fundedFromAssetId` ni `fundedFromBudget` | cli |
| Happy path | Chantier Martin, séparé, 3 000, origine Compte courant | `showsBudgetFunding` vrai, `fundedFromBudget` `nil`, `needsBudgetFundingAnswer` vrai (« Ajouter » grisé) ; lignes « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » et « Ton disponible ne bouge pas » ; `holdingAccountId` Compte courant | cli |
| Happy path | « Oui », « Ajouter » | `AssetCreate` encodé avec `"fundedFromBudget":true` et `holdingAccountId` Compte courant ; `notifyBudgetDataMutation` appelé | cli |
| Happy path | « Non », « Ajouter » | `"fundedFromBudget":false` ; aucune notification du budget | cli |
| Edge case  | « Son argent est sur » changé en Compte pro après l'origine | `holdingAccountId` Compte pro | cli |
| Edge case  | Après « Oui », origine changée en Revolut ; puis remise sur « Non » (aucune origine) | réponse `nil`, « Ajouter » grisé, lien Revolut ; question absente, lien reste Revolut, « Ajouter » actif | cli |
| Edge case  | EUR avec origine Livret EUR ; dette ; « Compter dans mon budget du mois » sur oui ; modification | question absente ; ni question ni champ de création ; idem ; seul le champ de la phase 4 | cli |
| Edge case  | Montant 3 500 avec « Oui » ; montants masqués | « … baisse de 3 500. » ; montant masqué comme la phrase existante | cli |
| Edge case  | Simulateur `Pulpe Tests` contre l'API locale : Chantier Martin « Oui », puis l'Accueil ; Chantier Dupont sur Compte pro | Dépense « Chantier Martin » 3 000 pointée, disponible baissé de 3 000 ; Chantier Dupont porte Compte pro à la réouverture | browser |
| Teardown   | Fin des tests | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ Nouvel élément                        │
│ (1) Nom · Type · 3 000 · séparé       │
│ (2) Cet argent est sur un de tes      │
│     comptes ?        Compte courant > │
│     Compte courant passera de 5 000   │
│     à 2 000                           │
│ (3) Cet argent compte-t-il déjà dans  │
│     ton budget ?                      │
│     Oui                            ○  │
│     Je le note en Dépense ce mois-ci :│
│     ton disponible baisse de 3 000.   │
│     Non                            ○  │
│     Ton disponible ne bouge pas       │
│ (4) Son argent est sur               │
│                      Compte courant > │
│ (5)                        [ Ajouter ]│
└──────────────────────────────────────┘
```

1. Champs existants de la création.
2. `AssetCreationSourceField` existant et sa phrase.
3. Question nouvelle dans le même champ : deux lignes « Oui » puis « Non », rond vide ou `checkmark.circle.fill` (comme `TagPickerField.swift:310`), ligne d'effet en légende, aucune choisie au départ, seulement quand `AccountSides.offersBudgetFunding` est vrai.
4. `AssetHoldingAccountField` de la phase 4, aussi en création, prérempli par l'origine.
5. « Ajouter » existant, grisé tant que (3) attend une réponse.

## Tasks to do

### `1)` « Son argent est sur » à la création

> Je dis où est l'argent d'un compte séparé dès que je le crée ; s'il vient d'un compte du budget, ce compte est proposé d'office.

1. `AssetFormDraft.swift` : `holdingAccountRequest` rend `.holdingAccount(accountId: nil, currency:, selectedId: nil)` en création ; `fundedFromAssetId` gagne un `didSet` qui pose `holdingAccountId` sur la nouvelle origine quand elle n'est pas `nil` et remet `fundedFromBudget` à `nil` ; la création (`:133-137`) porte `holdingAccountId` quand il est posé, le compte `own` et séparé, et la liste le propose.
2. `AssetHoldingAccountField.swift` : affiché aussi en création (flag allumé, `own`, réglage sur non) ; `AssetFormSheet.swift` le place sous `AssetCreationSourceField` en création.
3. `Asset.swift` `AssetCreate` (`:113-124`) : `var holdingAccountId: String?` et `var fundedFromBudget: Bool?`, omis quand `nil` comme `fundedFromAssetId`.

### `2)` La question B sans réponse par défaut

> Je choisis moi-même si cet argent comptait déjà dans mon budget, en lisant ce que fait chaque réponse.

1. `AssetFormDraft.swift` (section « Funded creation », `:163-200`) : `fundedFromBudget: Bool?`, `nil` au départ ; `showsBudgetFunding(accounts:baseCurrency:)` par `AccountSides.offersBudgetFunding` sur `offeredFundedFromAssetId` (`:183-187`) ; `needsBudgetFundingAnswer(accounts:baseCurrency:)` ; la création porte `fundedFromBudget` (vrai ou faux) seulement quand la question est affichée ; `budgetFundingEffect(accounts:rates:baseCurrency:)` rend la phrase de « Oui » avec le montant formaté comme `creationSourceSentence` (`:190-200`).
2. `AssetCreationSourceField.swift` : sous la phrase existante, titre « Cet argent compte-t-il déjà dans ton budget ? », deux lignes boutons « Oui » puis « Non » avec leur ligne d'effet en `PulpeTypography.captionRegular` / `Color.textSecondary` (comme la phrase existante), rond vide ou `checkmark.circle.fill`, `accessibilityAddTraits(.isSelected)` sur la ligne choisie ; montant masqué comme la phrase existante.
3. `AssetFormSheet.swift` `canSave` (`:324`) : faux tant que `draft.needsBudgetFundingAnswer`.
4. `AssetStore.swift` `create` (`:163-171`) : `notifyBudgetDataMutation()` (`:235`) après une création avec `fundedFromBudget == true`.
5. Chaînes dans `Localizable.xcstrings` (fr, en, de, it), textes de `planner-notes.md` ; la ligne de « Non » reprend la clé existante « Ton disponible ne bouge pas ».

### `3)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Tests : `AssetFormDraftTests` (chaque ligne de brouillon de la Test Scope, préremplissage, effacement, phrases 3 000 et 3 500), `AssetCodableTests` (`holdingAccountId` et `fundedFromBudget` encodés ou omis), `AssetStoreTests` (notification seulement après « Oui »).
2. Casser une fois puis rétablir : la condition d'affichage ; une réponse posée d'office ; le blocage de « Ajouter » ; l'effacement au changement d'origine ; le préremplissage ; la notification.
3. `cd ios && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AssetFormDraftTests -only-testing:PulpeTests/AssetCodableTests -only-testing:PulpeTests/AssetStoreTests CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu et non nul ; SwiftLint vert.
4. Simulateur : les deux créations vues, ou notées « non pilotées » avec les tests comme preuve.
5. Commit `PUL-393 feat(ios): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Chantier Dupont créé séparé à 20 000 sans origine avec « Son argent est sur » Compte pro envoie `holdingAccountId` Compte pro ; Chantier Martin 3 000 depuis Compte courant préremplit Compte courant, changé en Compte pro il envoie Compte pro ; le champ est absent pour une dette et un compte compté dans le budget. |
| 2    | Chantier Martin 3 000 depuis Compte courant montre la question sans réponse choisie, « Je le note en Dépense ce mois-ci : ton disponible baisse de 3 000. » sous « Oui », « Ton disponible ne bouge pas » sous « Non », et « Ajouter » grisé ; « Oui » envoie `fundedFromBudget: true` et rafraîchit le budget, « Non » envoie `false` ; changer d'origine efface la réponse ; la question est absente sans origine, en EUR et en modification. |
| 3    | Chaque cassure fait échouer au moins un test ; la cible iOS est verte avec un nombre exécuté non nul ; les créations sont vues sur le simulateur ou notées « non pilotées ». |
