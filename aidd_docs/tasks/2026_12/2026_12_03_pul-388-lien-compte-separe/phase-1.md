---
status: pending
---

# Instruction: PUL-391 shared : liste « Son argent est sur », comptes portés, écart égal à un compte, solde bancaire, schémas (jumeaux Swift)

## Architecture projection

```txt
.
├── shared/
│   ├── schemas.ts ✏️
│   ├── index.ts ✏️
│   └── src/
│       ├── asset-schema.spec.ts ✏️
│       ├── reconciliation-schema.spec.ts ✏️
│       └── calculators/
│           ├── index.ts ✏️
│           ├── account-sides.ts ✏️
│           ├── account-sides.spec.ts ✏️
│           ├── account-reconciliation.ts ✏️
│           └── account-reconciliation.spec.ts ✏️
└── ios/
    ├── Pulpe/
    │   ├── Domain/
    │   │   ├── Formulas/AccountSides.swift ✏️
    │   │   └── Models/Asset.swift ✏️
    │   └── Features/CurrentMonth/Reconciliation/AccountReconciliation.swift ✏️
    └── PulpeTests/
        ├── Domain/
        │   ├── Formulas/AccountSidesTests.swift ✏️
        │   └── Models/AssetCodableTests.swift ✏️
        └── Features/CurrentMonth/AccountReconciliationSeparatedTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu de cas partagé de `planner-notes.md` (Compte pro, Revolut, Livret EUR, Carte, Ancien compte, Chantier Dupont porté par Compte pro, Compte commun) dans les suites TS et Swift | fixtures identiques des deux côtés | cli |
| Happy path | Cas 1 : `accountChoices(…, { list: 'holdingAccount', accountId: <Chantier Dupont>, currency: 'CHF' })` | own [Compte pro, Revolut], owe et separated vides ; EUR → [Livret EUR] ; `accountId` Compte pro → [Revolut] ; sans `accountId` (création, cas 1b) → [Compte pro, Revolut] | cli |
| Happy path | Cas 2 : `accountsHeldOn(tous, [Compte pro])` | [Chantier Dupont] | cli |
| Happy path | Cas 3 : `gapMatchingAccounts(20 000, [Chantier Dupont, Compte commun], [])` | [Chantier Dupont] | cli |
| Happy path | Cas 4 et 5 : `bankBalance(5 000, [20 000])`, `bankBreakdown` total 26 000 | 25 000 ; « Pour ton budget » 6 000 | cli |
| Happy path | Cas 6 : `rankedPointingCandidates(−3 000, [], [], separated)` avec « Carreleur » d'octobre non pointé sur Chantier Dupont choisi | une proposition, `remainingGap` 0, aussi dans `chosenUncheckedMovements` | cli |
| Edge case  | `selectedId` Ancien compte (archivé) ; compte séparé archivé ou revenu dans le budget avec un lien périmé | Ancien compte ajouté en fin de liste ; aucun compte porté | cli |
| Edge case  | Écart 0, écart 19 999.99, compte déjà choisi, Compte commun à −500 et écart −500 | [] ; [] ; [] ; [Compte commun] | cli |
| Edge case  | Le même « Carreleur » sur Compte commun (non choisi) | aucune proposition | cli |
| Edge case  | Réponse d'actif sans `holdingAccountId` (serveur `v0.67.0`) en TS et en Swift | lue, lien `undefined` / `nil` | cli |
| Edge case  | Specs existantes `account-sides*.spec.ts`, `account-reconciliation.spec.ts`, cibles Swift existantes | vertes sans changement de leurs chiffres | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Tasks to do

### `1)` Les schémas du lien et des mois précédents

> Le lien et les mouvements des mois précédents ont une seule forme sur le fil.

1. `shared/schemas.ts` : `assetRecordSchema` (`:3167-3180`) gagne `holdingAccountId: z.uuid().nullable().optional()` avec le commentaire « « Son argent est sur » : le compte du budget où cet argent se trouve à la banque ; absent d'un serveur plus ancien = aucun » ; `assetUpdateSchema` (`:3256-3265`) gagne `holdingAccountId: z.uuid().nullable().optional()`.
2. Après `separatedAccountMovementsSchema` (`:2281-2286`) : `earlierSeparatedMonthSchema` (`budgetId`, `month` 1-12, `year`, `separatedAccounts: z.array(separatedAccountMovementsSchema)`) et `earlierSeparatedMovementsResponseSchema = createSuccessResponse(z.array(earlierSeparatedMonthSchema))`, types exportés ; commentaire : mois strictement avant le mois demandé, du plus récent au plus ancien, seulement ce qui reste à pointer.
3. Exports dans `shared/index.ts`.
4. `asset-schema.spec.ts` : un actif avec `holdingAccountId` uuid, `null` et absent passe ; une chaîne qui n'est pas un uuid est refusée ; un patch `{ holdingAccountId: null }` passe. `reconciliation-schema.spec.ts` : une réponse des mois précédents avec un mois et un compte passe, `month` 13 est refusé.

### `2)` La liste « Son argent est sur » et les comptes portés

> Une seule fonction dit quels comptes peuvent porter l'argent d'un compte séparé, et lesquels un compte du budget porte.

1. `account-sides.ts` : variante `{ list: 'holdingAccount'; accountId?; currency; selectedId? }` d'`AccountListRequest` ; `accountChoices` la sert : `own` = comptes `own` actifs du côté budget dans la devise, jamais `accountId` lui-même (le formulaire peut séparer un compte encore du côté budget ; absent à la création), ordre reçu, plus `selectedId` s'il est l'un d'eux archivé ; `owe` et `separated` vides. `isAccountOffered` la sert sans changement.
2. `accountsHeldOn(accounts, holdingIds)` selon `planner-notes.md` : comptes `own` séparés actifs dont `holdingAccountId` est dans `holdingIds`, ordre reçu.
3. Exports dans `shared/src/calculators/index.ts` et `shared/index.ts`.
4. Swift : `AccountSides.swift` gagne `case holdingAccount(accountId: String?, currency: SupportedCurrency, selectedId: String?)` et `static func accountsHeldOn(_:holdingIds:)` ; `Asset.swift` gagne `var holdingAccountId: String?` lu par `decodeIfPresent` (comme `separatedFromBudget`, `:44-59`), dont `accountsHeldOn` a besoin ; l'écriture du lien (`AssetUpdate`) vient en phase 4.

### `3)` L'écart égal à un compte et le solde bancaire

> La comparaison et « Modifier » lisent les mêmes deux fonctions courtes, en centimes.

1. `account-reconciliation.ts` : `gapMatchingAccounts(gap, offered, chosenIds)` et `bankBalance(account, held)` selon `planner-notes.md`, à côté de `bankBreakdown` (`:145-175`), en centimes avec `toCents` / `toUnits`.
2. En-tête de `rankedPointingCandidates` (`:263-275`, phrase `:268`) : la phrase sur les mois précédents devient celle de `planner-notes.md` ; aucun changement de code.
3. Swift : `AccountReconciliation.swift` gagne `gapMatchingAccounts` et `bankBalance`, liste des fonctions miroirs de l'en-tête mise à jour, même phrase corrigée (`:228`).

### `4)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois, des deux côtés, avec les mêmes chiffres.

1. Cas 1, 1b et 2 dans `account-sides.spec.ts` / `AccountSidesTests.swift` ; cas 3 à 6 dans `account-reconciliation.spec.ts` / `AccountReconciliationSeparatedTests.swift` ; lecture avec et sans `holdingAccountId` dans `AssetCodableTests.swift`.
2. Casser une fois puis rétablir, de chaque côté : le filtre de devise de `holdingAccount` ; l'exclusion du compte lui-même ; l'exclusion des comptes séparés et des dettes ; l'ajout de `selectedId` archivé ; le filtre `archivedAt` d'`accountsHeldOn` ; le filtre `separatedFromBudget` d'`accountsHeldOn` ; l'égalité en centimes de `gapMatchingAccounts` (une tolérance d'un centime) ; l'exclusion des choisis ; la somme de `bankBalance`.
3. `cd shared && pnpm test`, puis `pnpm build:shared` ; `pnpm type-check` à la racine ; `cd backend-nest && bun run type-check:full`.
4. `cd ios && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountSidesTests -only-testing:PulpeTests/AccountReconciliationSeparatedTests -only-testing:PulpeTests/AssetCodableTests -only-testing:PulpeTests/AccountReconciliationTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu et non nul.
5. Commit `PUL-391 feat(shared): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Un actif avec `holdingAccountId` uuid, `null` ou absent passe `assetRecordSchema` ; `{ holdingAccountId: 'abc' }` est refusé par `assetUpdateSchema`, `{ holdingAccountId: null }` passe ; une réponse des mois précédents avec `month` 10 passe, avec `month` 13 est refusée. |
| 2    | En CHF, « Son argent est sur » de Chantier Dupont liste Compte pro puis Revolut, jamais Carte, Livret EUR, Chantier Dupont ni Compte commun ; celui de Compte pro ne liste jamais Compte pro ; à la création (sans `accountId`) il liste Compte pro et Revolut ; Ancien compte n'apparaît que s'il est déjà posé ; Compte pro porte Chantier Dupont, Revolut ne porte rien ; Swift rend les mêmes listes et lit un actif sans `holdingAccountId`. |
| 3    | Un écart de 20 000 désigne Chantier Dupont, 3 000 Compte commun, 19 999.99 et 0 personne ; Compte pro à 5 000 qui porte 20 000 donne un solde bancaire de 25 000, et 26 000 tapés donnent « Pour ton budget » 6 000 ; avec un écart de −3 000, « Carreleur » d'octobre (3 000, Chantier Dupont choisi) est proposé et ramène l'écart à 0 ; TS et Swift rendent les mêmes chiffres. |
| 4    | Chaque cassure listée fait échouer au moins une assertion de chaque côté ; `pnpm test` (shared), `pnpm type-check`, `bun run type-check:full` et les cibles iOS (nombre exécuté > 0) sont verts. |
