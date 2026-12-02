---
status: pending
---

# Instruction: Couche D : iOS

## Architecture projection

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Domain/Store/AssetStore.swift ✏️
    │   ├── Resources/Localizable.xcstrings ✏️
    │   ├── Features/Budgets/BudgetDetails/BudgetDetailsRealizedBalanceSheet.swift ✏️
    │   └── Features/CurrentMonth/Reconciliation/
    │       ├── AccountReconciliation.swift ✏️
    │       ├── CurrentMonthReconcileSheet.swift ✏️
    │       ├── ReconcileLinkedAccountsGate.swift ✏️
    │       ├── ReconcileAccountsFlow.swift ✏️
    │       ├── ReconcileAccountsFlow+Comparison.swift ✏️
    │       ├── ReconcileAccountsSheet.swift ✏️
    │       ├── ReconcileAccountsSheet+AccountLink.swift ✏️
    │       ├── ReconcileAccountsSheet+LinkedAccounts.swift ✏️
    │       ├── ReconcileAccountsStepView.swift ✏️
    │       ├── ReconcileAddAccountSheet.swift ✏️
    │       ├── ReconcileCompareStepView.swift ✏️
    │       ├── ReconcileCompareStepView+Cards.swift ✏️
    │       └── ReconcileSeparatedSheet.swift ✅
    └── PulpeTests/Features/CurrentMonth/
        ├── AccountReconciliationTests.swift ✏️
        ├── ReconcileAccountsFlowTests.swift ✏️
        ├── ReconcileAdjustmentRequestTests.swift ✏️
        ├── ReconcileComparisonTests.swift ✏️
        ├── ReconcileCompareFiguresTests.swift ✏️
        └── ReconcileLinkedAccountsTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 et 2 en place, `xcodegen generate --use-cache`, schéma `PulpeLocal` sur le simulateur `Pulpe Tests`, flag `net_worth` allumé, jeu d'essai du ticket sur l'API locale | Accueil de novembre, solde pointé 5’000 | system |
| Happy path | Comparer : 25’000 sur Compte pro, « Choisir » → Chantier Dupont, « Comparer » (CA2, CA3) | « À la banque 25’000 », « Dont Chantier Dupont −20’000 », « Pour ton budget 5’000 », pas d'écart | system |
| Happy path | Ajouter puis retirer Compte commun (CA4) | 2’000 et « Tes comptes ont 3’000 de moins que Pulpe », puis 5’000 | system |
| Happy path | 22’000, Chantier choisi, pointer Carreleur proposé (CA8) | « Dont Chantier Dupont −17’000 », plus d'écart | system |
| Happy path | 24’940, Chantier choisi, noter l'écart, terminer (CA9, CA10) | Compte pro 4’940 dans Mon patrimoine, aucune photo ; disponible −60 | system |
| Edge case  | Flag éteint ou aucun compte séparé `own` actif en CHF (CA2) | question absente | system |
| Edge case  | Compte suivi séparé ; comparaison suivante ; verrouillage pendant la comparaison (CA1, CA6) | ni ligne ni prérempli, « · à la comparaison » disparu ; rien de choisi d'office ; le brouillon de verrouillage garde le choix de cette comparaison | system |
| Edge case  | Échec de l'écriture du suivi (CA9) | « Comparaison faite, mais je n'ai pas pu retenir tes comptes. » | system |
| Teardown   | `bun run supabase:reset` | jeu d'essai remis | system |

## Wireframe

```txt
┌───────────────────────────────────────┐   ┌───────────────────────────────────────┐
│ (1) Comptes                            │   │ (5) Comptes séparés            [OK]    │
│     Compte pro            25’000       │   │ Coche ceux dont l'argent est sur un    │
│     Ajouter un compte                  │   │ compte que tu compares.                │
│ (2) En tout               25’000       │   │ ✓ Chantier Dupont           20’000     │
│ (3) Une partie de cet argent est à un  │   │   Compte commun              3’000     │
│     compte séparé ?        Choisir     │   └───────────────────────────────────────┘
│     Chantier Dupont                    │
│ (4)              [ Comparer ]          │
└───────────────────────────────────────┘
┌───────────────────────────────────────┐
│ (6) Pareil des deux côtés              │
│ (7) À la banque              25’000    │
│     Dont Chantier Dupont    −20’000    │
│     Pour ton budget           5’000    │
│ (8) Dans Pulpe, déjà coché    5’000    │
│ (9) Propositions (Carreleur)           │
└───────────────────────────────────────┘
```

1. `accountsCard` : lignes de solde du côté budget seulement (CA1), préremplies par les comptes suivis.
2. `totalCard` « En tout », inchangée.
3. La question et « Choisir » sous « En tout », seulement avec le flag et un compte séparé proposé (CA2) ; les noms choisis en dessous.
4. `footer` existant.
5. `ReconcileSeparatedSheet` : une ligne cochable par compte (nom, valeur à jour), « OK » (CA7).
6. Titre d'écart d'aujourd'hui (CA4).
7. Remplace « Sur tes comptes » dans `figures(_:)` et `matchedCard` quand au moins un compte est choisi (CA3).
8. Le solde pointé, inchangé.
9. Propositions du budget et des comptes choisis (CA8).

## Tasks to do

### `1)` Les listes par la fonction partagée (CA1, CA2, CA7)

> La comparaison ne propose jamais un compte séparé comme ligne de solde, et « Choisir » ne propose que les comptes séparés permis.

1. `ReconcileLinkedAccountsGate` : remplacer le filtre local par `AccountSides.accountChoices(assetStore.activeAssets, request: .reconcile(currency: userSettingsStore.currency))`. Il passe `own + owe` comme aujourd'hui, et `separated` à côté.
2. `ReconcileAccountsFlow.init` ne préremplit que depuis `own + owe` ; `ReconcileAddAccountSheet` ne liste que ces comptes.
3. Tests dans `ReconcileLinkedAccountsTests` : un compte séparé suivi n'est ni ligne ni prérempli, et la liste `separated` suit CA7.

### `2)` La valeur à jour à l'ouverture et après chaque pointage (CA5, CA8)

> La déduction lit `latestValue` d'un `assetStore.forceRefresh()` fait à l'ouverture (déjà le cas) et après chaque pointage.

1. Après chaque `checking.toggle` réussi dans la comparaison, `await assetStore.forceRefresh()`.
2. Le flow relit ses comptes séparés avant de libérer le pointage en cours.
3. Les comptes choisis restent l'intersection du choix et de `separated` relu.

### `3)` « Choisir » (CA2, CA4, CA6, CA7)

> Sous « En tout », la question ouvre une feuille où je coche les comptes séparés.

1. `ReconcileAccountsStepView.totalCard` : « Une partie de cet argent est à un compte séparé ? » et « Choisir », seulement si `separated` n'est pas vide (le gate passe `nil` flag éteint) ; les noms choisis en dessous.
2. `ReconcileSeparatedSheet.swift`, en `.sheet` avec `standardSheetPresentation`, `List` en `.scrollContentBackground(.hidden)` + `.pulpeBackground()`.
   - Titre « Comptes séparés », aide « Coche ceux dont l'argent est sur un compte que tu compares. ».
   - Une ligne par compte avec coche, nom et `latestValue.asCurrency(currency)` ; libellé VoiceOver « {nom}, {valeur} », trait sélectionné.
   - Bouton « OK ».
3. `ReconcileAccountsFlow` porte `chosenSeparatedIds`, gardé par son `Draft` de verrouillage (même comparaison), jamais au-delà (CA6).
4. `xcodegen generate --use-cache` pour le fichier nouveau.

### `4)` L'étape de comparaison (CA3, CA4, CA5)

> Avec un compte choisi, « Sur tes comptes » laisse place à « À la banque », une ligne « Dont » par compte et « Pour ton budget ».

1. `ReconcileAccountsFlow+Comparison.comparison(...)` appelle `AccountReconciliation.bankBreakdown`.
   - `gap` et `compared` viennent de lui, et `verdict`, `canSubmitAdjustment` et `adjustmentPayload` lisent cet écart.
   - `matchedBreakdown` lit le solde pointé.
2. `ReconcileCompareStepView.figures(_:)` et `+Cards.matchedCard` : les trois lignes quand `deductions` n'est pas vide (valeur opposée au format signé, un découvert s'affiche en plus), sinon « Sur tes comptes ».
3. Tests dans `ReconcileComparisonTests` et `ReconcileCompareFiguresTests` : CA3, CA4, sans choix.

### `5)` Les propositions des comptes choisis (CA8)

> Les mouvements non pointés des comptes choisis sont proposés et se pointent depuis la comparaison.

1. `ReconciliationChecking` (`ReconcileAccountsSheet.swift`) porte aussi les sections séparées du mois, depuis `CurrentMonthReconcileSheet` (`store.separatedSections`) et `BudgetDetailsRealizedBalanceSheet` (sections de son store).
2. `comparison(...)` passe `separated:` (comptes choisis, mouvements de toutes les sections séparées, devise, maintenant) à `rankedPointingCandidates`, qui garde seule ceux des comptes choisis.
3. Une proposition se retrouve par son id dans le budget ou ces sections ; elle se pointe par `toggleBudgetLine` / `toggleTransaction`, qui servent déjà « À pointer » pour les mouvements séparés.
4. Test dans `ReconcileComparisonTests` : Carreleur proposé ; après pointage et relecture, plus d'écart.

### `6)` L'écart noté prend le compte par défaut (CA10)

> L'app n'envoie plus de compte vide pour l'écart.

1. `AccountReconciliation.adjustmentPayload` : `accountId` reste `nil` (clé absente) flag allumé comme éteint ; retirer le paramètre `statesAccount` s'il ne sert plus, avec ses appelants.
2. `ReconcileAdjustmentRequestTests` (suite « CA44 ») et les tests `adjustmentPayload_*` de `AccountReconciliationTests` s'inversent : le corps ne contient jamais `accountId`.

### `7)` La comparaison n'enregistre plus les soldes (CA9)

> Terminer ne retient que les comptes suivis, sans montant.

1. `LinkPlan` perd `snapshots`, et `AssetStore.followAccounts(links:unlinks:)` n'appelle plus `recordSnapshots`.
2. Retirer `followedCaption` (« Mis à jour dans Mon patrimoine, où il vaut aujourd'hui … ») et l'aide « Mis à jour avec ce que tu tapes » de `ReconcileAddAccountSheet`, avec leurs entrées de `Localizable.xcstrings`.
3. Le toast d'échec de `+LinkedAccounts` devient « Comparaison faite, mais je n'ai pas pu retenir tes comptes. ».
4. Inverser `completion_linksThenUnlinksThenOneBatch`, `aDebtIsSnapshottedAsWhatRemains…`, `followedAccountCaption_…`.
5. Casser une fois : remettre une photo dans le plan, le test doit échouer.

### `8)` Preuves de la couche

> Les tests iOS touchés passent sur l'état final.

1. `cd ios && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountReconciliationTests -only-testing:PulpeTests/ReconcileAccountsFlowTests -only-testing:PulpeTests/ReconcileAdjustmentRequestTests -only-testing:PulpeTests/ReconcileComparisonTests -only-testing:PulpeTests/ReconcileCompareFiguresTests -only-testing:PulpeTests/ReconcileLinkedAccountsTests CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu.
2. SwiftLint vert sur les fichiers touchés ; un fichier qui passe 500 lignes s'extrait en `Type+Concern.swift`.
3. Rejouer CA1 à CA10 au simulateur contre l'API locale (Test Scope).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Un compte séparé n'est jamais ligne de solde, prérempli ni dans « Ajouter un compte » ; « Choisir » ne liste que les comptes séparés `own` actifs en CHF. |
| 2    | Après Menuisier pointé hors comparaison, la ligne lit −15’000 ; après Carreleur pointé dedans, −17’000 sans rouvrir la feuille. |
| 3    | La question et « Choisir » apparaissent sous « En tout » avec le flag et un compte séparé, jamais sinon ; le choix tient après un verrouillage et disparaît à la comparaison suivante ; VoiceOver lit « Chantier Dupont, 20’000 », coché. |
| 4    | 25’000 et Chantier : les trois lignes et pas d'écart ; avec Compte commun : 2’000 et « Tes comptes ont 3’000 de moins que Pulpe » ; sans choix : l'étape d'aujourd'hui. |
| 5    | 22’000 et Chantier : Carreleur proposé ; pointé, plus d'écart ; un mouvement d'un compte non choisi n'est jamais proposé. |
| 6    | Le corps de la requête de l'écart ne porte jamais `accountId` ; noté, Compte pro passe à 4’940. |
| 7    | Terminer n'écrit aucune photo et garde le suivi ; les deux textes ont disparu ; l'échec affiche « … je n'ai pas pu retenir tes comptes. ». |
| 8    | La commande lance plus de zéro test, tous verts ; SwiftLint vert ; chaque critère rejoué est noté piloté à la main ou couvert par un test. |
