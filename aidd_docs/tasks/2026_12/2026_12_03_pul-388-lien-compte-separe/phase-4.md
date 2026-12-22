---
status: pending
---

# Instruction: PUL-391 ios : champ du compte séparé, « Modifier » d'un compte qui porte, comparaison (coche d'office, alerte, mois précédents)

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── Core/Network/Endpoints.swift ✏️
    │   ├── Domain/
    │   │   ├── Models/Asset.swift ✏️
    │   │   ├── Models/Budget.swift ✏️
    │   │   └── Services/BudgetService.swift ✏️
    │   └── Features/
    │       ├── NetWorth/
    │       │   ├── AssetHoldingAccountField.swift ✅
    │       │   ├── AssetFormDraft.swift ✏️
    │       │   └── AssetFormSheet.swift ✏️
    │       └── CurrentMonth/Reconciliation/
    │           ├── ReconcileAccountsFlow.swift ✏️
    │           ├── ReconcileAccountsFlow+Comparison.swift ✏️
    │           ├── ReconcileAccountsSheet.swift ✏️
    │           ├── ReconcileCompareStepView.swift ✏️
    │           └── ReconcileCompareStepView+Cards.swift ✏️
    └── PulpeTests/
        ├── Domain/Models/AssetCodableTests.swift ✏️
        ├── Domain/Models/SeparatedAccountsCodableTests.swift ✏️
        └── Features/
            ├── NetWorth/AssetFormDraftTests.swift ✏️
            └── CurrentMonth/
                ├── ReconcileAccountsFlowTests.swift ✏️
                ├── ReconcileComparisonTests.swift ✏️
                └── ReconcileSeparatedReloadTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Swift Testing, jeu d'essai de la phase 3 (Compte pro 5 000 suivi, Chantier Dupont 20 000 séparé, Compte commun 3 000 séparé, solde pointé 5 000), `now` au 12 novembre, `AppLocale` français | brouillons et flux prêts | cli |
| Happy path | `AssetFormDraft` de Chantier Dupont, lien posé sur Compte pro | `submission` → `AssetUpdate(holdingAccountId: .some("pro"))` seul | cli |
| Happy path | `AssetFormDraft` de Compte pro qui porte Chantier Dupont | valeur préremplie 25 000, lignes « Dont Chantier Dupont −20 000 » et « Pour ton budget 5 000 » ; 26 000 → photo 6 000 | cli |
| Happy path | `ReconcileAccountsFlow` avec la ligne Compte pro | `chosenSeparatedIds` = [Chantier Dupont] dès l'ouverture ; 25 000 → aucun écart | cli |
| Happy path | Sans lien, 25 000 (décision C) | alerte « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » ; « Oui, le retirer » → coché, écart 0 | cli |
| Happy path | « Carreleur » 3 000 d'octobre non pointé, Chantier coché, 22 000 (décision D) | proposition « Carreleur, octobre » (mois par `Formatters.monthNameInText`) ; pointée par `TransactionService.toggleCheck(id:)`, Chantier relu 17 000, écart 0 | cli |
| Edge case  | Champ sur un compte du budget, une dette, flag éteint, création (reçu en phase 9) ; lien inchangé ; « Aucun » ; réglage repassé à oui | absent ; aucun `AssetUpdate` ; `.some(nil)` encodé `null` ; lien non envoyé | cli |
| Edge case  | Modifier Compte pro intact ; 15 000 | `.close` ; photo −5 000 | cli |
| Edge case  | Retrait de la ligne Compte pro ; ajout par `addAsset` ; brouillon de verrouillage avec Chantier décoché | Chantier décoché ; recoché ; reste décoché | cli |
| Edge case  | Montants masqués (`amountsHidden`) avec un écart de 20 000 | « Chantier Dupont a la valeur de l'écart : son argent est sur ce compte ? » | cli |
| Edge case  | Octobre 2025 ; mois suivant ; lecture en échec ; aucun compte séparé | « Carreleur, octobre 2025 » ; jamais ; aucune ligne, rien bloqué ; route jamais appelée | cli |
| Edge case  | Simulateur `Pulpe Tests`, app `PulpeLocal` contre l'API locale : les trois scénarios principaux | mêmes chiffres à l'écran | browser |
| Teardown   | Fin des tests ; flag `pulpe.feature_flags.net_worth` remis | rien à remettre | cli |

## Wireframe

```txt
┌──────────────────────────────────────┐
│ Modifier Chantier Dupont              │
│ (1) Compter dans mon budget  ( off )  │
│ (2) Son argent est sur   Compte pro > │
│     Le compte du budget où cet argent │
│     se trouve à la banque.            │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ Modifier Compte pro                   │
│ (3) À la banque           25 000 CHF  │
│ (4) Dont Chantier Dupont     −20 000  │
│     Pour ton budget            5 000  │
└──────────────────────────────────────┘
┌──────────────────────────────────────┐
│ Comparer · étape 2                    │
│ (5) Compte commun vaut 3 000 : son    │
│     argent est sur ce compte ?        │
│     [ Oui, le retirer ]               │
│ (6) Carreleur, octobre  −3 000  ( ✓ ) │
└──────────────────────────────────────┘
```

1. Réglage existant du formulaire.
2. `AssetHoldingAccountField` : `AccountPickerField` avec la liste `holdingAccount`, « Aucun » en premier, et son aide.
3. Champ valeur existant, titre « À la banque » quand le compte porte un compte séparé actif.
4. Lignes en lecture recalculées à chaque frappe, mêmes chaînes que la comparaison.
5. Carte de l'alerte C sous l'écart, avec la variante montants masqués.
6. Proposition existante, libellé « {nom}, {mois} » pour un mois précédent.

## Tasks to do

### `1)` « Son argent est sur » dans le formulaire d'un compte séparé

> Le lien se pose et se change là où le compte se dit séparé.

1. `Asset.swift` `AssetUpdate` (`:128-133`) : `var holdingAccountId: String??` avec un `encode(to:)` écrit à la main qui envoie `null` pour `.some(nil)` et rien pour `nil` (comme `BudgetLine.swift:196`). `AssetFormDraft.swift` : `holdingAccountId: String?` lu de l'actif ; `holdingAccountRequest` = `.holdingAccount(accountId: original.id, currency:, selectedId: original.holdingAccountId)` ; `submission(original:)` (`:148-160`) pose `updates.holdingAccountId = .some(holdingAccountId)` quand il diffère de l'enregistré et que `countsInBudget` est faux.
2. `AssetHoldingAccountField.swift` (modèle `AssetCreationSourceField.swift`) : `AccountPickerField(selection:title:request:noneTitle:)` titre « Son argent est sur », aide en légende ; affiché en modification, flag allumé, `own`, réglage sur non ; branché dans `AssetFormSheet.swift` sous le réglage.
3. `cd ios && xcodegen generate --use-cache` pour le fichier nouveau ; chaînes « Son argent est sur » et l'aide dans `Localizable.xcstrings` (fr, en, de, it).

### `2)` « Modifier » d'un compte qui porte de l'argent séparé

> Je tape ce que la banque affiche ; Pulpe retire ce qui est aux comptes séparés et garde le reste.

1. `AssetFormDraft.swift` : `held` (`AccountSides.accountsHeldOn(assets, holdingIds: [id])`) ; valeur initiale `AccountReconciliation.bankBalance` ; tant que `countsInBudget` reste vrai (repassé à faux dans la même modification, la valeur tapée est enregistrée entière), `submission` enregistre `bankBreakdown(…).forBudget` seulement s'il diffère de `latestValue`.
2. `AssetFormSheet.swift` : titre du champ « À la banque », puis une ligne « Dont %@ » avec `−valeur` par compte porté et « Pour ton budget », chaînes déjà dans `Localizable.xcstrings`.

### `3)` La comparaison coche d'office et signale l'écart égal à un compte

> Les comptes séparés liés aux lignes de solde partent cochés, et un écart qui vaut exactement un compte séparé non coché le dit.

1. `ReconcileAccountsFlow.swift` : hors brouillon, `chosenSeparatedIds` (`:68`) démarre à `accountsHeldOn(separatedAccounts, holdingIds: assetIds.values)` (`:96-101`) ; `addAsset` (`:203-208`) ajoute ce que le compte porte, `removeAccount` (`:219-222`) le retire ; un brouillon garde son choix ; commentaire de `:67` mis à jour.
2. `ReconcileAccountsFlow+Comparison.swift` : `gapMatches` par `AccountReconciliation.gapMatchingAccounts` ; `take(id:)` ajoute l'id puis relit les valeurs comme après « Choisir ».
3. `ReconcileCompareStepView.swift` / `+Cards.swift` : carte sous l'écart, « %@ vaut %@ : son argent est sur ce compte ? » ou « … sur un de ces comptes ? », variante `amountsHidden` « %@ a la valeur de l'écart : son argent est sur ce compte ? », bouton « Oui, le retirer » ; chaînes dans `Localizable.xcstrings` (fr, en, de, it).

### `4)` Les mouvements non pointés des mois précédents

> Sous chaque compte séparé coché, ce qui reste à pointer d'avant est proposé avec son mois.

1. `Endpoints.swift` : `case earlierSeparatedMovements(budgetId: String)` → `/budgets/\(id)/earlier-separated-movements`, à côté de `.budgetDetails` (`:30`, `:151`) ; `Budget.swift` : `struct EarlierSeparatedMonth: Decodable` (`budgetId`, `month`, `year`, `separatedAccounts: [SeparatedAccountMovements]`) ; `BudgetService.swift` : `fetchEarlierSeparatedMovements(budgetId:)`.
2. `ReconcileAccountsFlow.swift` : `earlier: [EarlierSeparatedMonth]` lu à l'ouverture quand `separatedAccounts` n'est pas vide (`loadEarlier(using:)`, appelé par `ReconcileAccountsSheet.swift`), échec silencieux ; ses sections rejoignent les candidats séparés dans `+Comparison.swift` ; `Suggestion` gagne le mois.
3. Libellé « %@, %@ » avec `Formatters.monthNameInText(for:)` (`Shared/Formatters/Formatters.swift:159`), année ajoutée si elle diffère du mois comparé ; aucune ligne « prévue ce mois » pour une prévision d'avant ; chaîne « %@, %@ » dans `Localizable.xcstrings` (fr, en, de, it).
4. `ReconcileAccountsSheet.swift` `ReconciliationChecking.check` (`:16-21`) : une cible d'un mois précédent passe par `BudgetLineService.shared.toggleCheck(id:)` ou `TransactionService.shared.toggleCheck(id:)`, sort de `earlier`, puis la route et les valeurs des comptes choisis sont relues.

### `5)` Preuves de la couche

> Chaque comportement nouveau a vu son test rouge une fois.

1. Tests : `AssetCodableTests` (`AssetUpdate` : `.some(nil)` → `"holdingAccountId":null`, `nil` → clé absente), `AssetFormDraftTests` (lien, préremplissage 25 000, 26 000 → 6 000, 15 000 → −5 000, intact → `.close`), `ReconcileAccountsFlowTests` (amorce, ajout, retrait, brouillon), `ReconcileComparisonTests` (alerte, deux formulations, masquée, libellés avec et sans année construits par `Formatters`, jamais en dur), `ReconcileSeparatedReloadTests` (pointage d'avant puis relecture, échec silencieux), `SeparatedAccountsCodableTests` (décodage d'`EarlierSeparatedMonth`).
2. Casser une fois puis rétablir : l'amorce ; le retrait ; la condition `held` ; la soustraction ; l'égalité de l'alerte ; le routage du pointage d'avant.
3. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AssetCodableTests -only-testing:PulpeTests/AssetFormDraftTests -only-testing:PulpeTests/ReconcileAccountsFlowTests -only-testing:PulpeTests/ReconcileComparisonTests -only-testing:PulpeTests/ReconcileSeparatedReloadTests -only-testing:PulpeTests/SeparatedAccountsCodableTests CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu et non nul ; SwiftLint du dépôt vert.
4. Simulateur `Pulpe Tests`, flag posé par `xcrun simctl spawn 'Pulpe Tests' defaults write app.pulpe.ios pulpe.feature_flags.net_worth -bool YES` : les trois scénarios principaux de la Test Scope vus à l'écran.
5. Commit `PUL-391 feat(ios): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le formulaire de Chantier Dupont propose « Son argent est sur » avec « Aucun », Compte pro et Revolut ; choisir Compte pro envoie `holdingAccountId` seul, « Aucun » envoie `null` ; le champ est absent sur Compte pro, une dette et flag éteint ; la création le reçoit en phase 9. |
| 2    | Compte pro qui porte Chantier Dupont s'ouvre sur « À la banque » 25 000, « Dont Chantier Dupont −20 000 », « Pour ton budget 5 000 » ; 26 000 enregistre 6 000, 15 000 enregistre −5 000, intact n'enregistre rien. |
| 3    | Avec la ligne Compte pro et 25 000, Chantier Dupont est coché et l'écart est nul ; décoché, l'alerte dit « Chantier Dupont vaut 20 000 : son argent est sur ce compte ? » (ou la variante masquée) et « Oui, le retirer » ramène l'écart à 0 ; retirer la ligne décoche Chantier ; un brouillon garde son choix. |
| 4    | « Carreleur, octobre » est proposé avec 22 000 ; le pointer passe Chantier Dupont à 17 000 et l'écart à 0 ; rien d'un mois à venir ni d'un compte non coché ; une lecture en échec ne bloque rien. |
| 5    | Chaque cassure fait échouer au moins un test ; la cible iOS est verte avec un nombre exécuté non nul ; les scénarios sont vus sur le simulateur ou notés « non pilotés » avec leurs tests comme preuve. |
