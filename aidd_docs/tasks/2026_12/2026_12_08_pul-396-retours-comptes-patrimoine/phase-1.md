---
status: pending
---

# Instruction: Phase 1 — Shared & miroirs Swift : `assetId` sur `Transaction`, virements inter-côtés à la création, effets et schémas

## Architecture projection

```txt
.
├── shared/
│   ├── schemas.ts ✏️
│   └── src/
│       └── calculators/
│           ├── account-sides.ts ✏️
│           ├── account-sides-transfer.spec.ts ✏️
│           ├── account-value.ts ✏️
│           ├── movement-effect.ts ✏️
│           └── movement-effect.spec.ts ✏️
└── ios/
    ├── Pulpe/
    │   └── Domain/
    │       ├── Models/
    │       │   └── Transaction.swift ✏️
    │       └── Formulas/
    │           ├── AccountSides.swift ✏️
    │           ├── AccountSides+Transfer.swift ✏️
    │           └── MovementEffect.swift ✏️
    └── PulpeTests/
        ├── Helpers/
        │   └── TestDataFactory.swift ✏️
        └── Domain/
            ├── Models/
            │   └── TransactionTests.swift ✏️
            └── Formulas/
                ├── AccountSidesTransferTests.swift ✏️
                └── MovementEffectCounterpartTests.swift ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | Jeu de cas partagé TS et Swift : Compte courant (budget, CHF), Livret budget (budget, CHF), 3ème pilier (séparé, CHF), Chantier EUR (séparé, EUR), Crédit (owe, CHF), Ancien compte (archivé, CHF) | fixtures identiques en TypeScript et en Swift | cli |
| Happy path | `accountChoices(..., { list: 'transferTo', fromId: Compte courant, allowCrossSide: true })` | `own: [Livret budget]`, `owe: []`, `separated: [3ème pilier]` (EUR, dette, archivé et `fromId` exclus) | cli |
| Happy path | `accountChoices(..., { list: 'transferTo', fromId: 3ème pilier, allowCrossSide: true })` | `own: [Compte courant, Livret budget]`, `owe: []`, `separated: []` | cli |
| Happy path | `movementEffect` pour création d'une `Transaction` libre `saving` de 4 500 CHF (`accountId: Compte courant`, `assetId: 3ème pilier`, `checkedAt != null`) | `available.delta = -4500`, `accounts` = `[Compte courant (-4500), 3ème pilier (+4500)]`, `onceChecked = false` | cli |
| Happy path | `movementEffect` pour création d'une `Transaction` libre `income` de 2 000 CHF (`accountId: Compte courant`, `assetId: 3ème pilier`, `checkedAt != null`) | `available.delta = +2000`, `accounts` = `[3ème pilier (-2000), Compte courant (+2000)]` | cli |
| Edge case | `accountChoices(..., { list: 'transferTo', fromId: Compte courant, allowCrossSide: false })` (édition d'un `asset_transfer`) | `separated: []` (même côté uniquement) ; `transferToHint` avec `allowCrossSide: true` retourne `null` quand d'autres comptes de même devise existent de l'autre côté, et `noOtherInCurrency` s'il n'y en a aucun | cli |
| Edge case | `Transaction` libre avec `accountId: null` et `assetId: 3ème pilier` (`saving`, 500 CHF) dans `movementEffect` et `retainedMoves` | `available.delta = -500`, `accounts` = `[3ème pilier (+500)]` (sans crash ni omission malgré `accountId: null`) | cli |
| Edge case | Suppression d'une prévision portant `accountId` et `assetId` ayant une `Transaction` rattachée pointée dans `applied()` (TS et Swift) | la transaction libérée hérite de `accountId` et `assetId` ; les deux comptes ne perdent pas l'effet du réel pointé | cli |
| Edge case | `transactionCreateSchema` avec `sourceSavingsGoalId` ET `assetId` renseignés ensemble | validation Zod refusée (origines mutuellement exclusives) | cli |
| Edge case | Réponse `Transaction` sans `assetId` (ancien backend `v0.67.0`) en TS et Swift (`Transaction.toggled()` préserve `assetId`) | décodage valide avec `assetId: undefined / nil` ; `toggled()` conserve `assetId` | cli |
| Teardown | Fin des suites Vitest et Swift Testing | aucun état persistant à nettoyer | cli |

## Tasks to do

### `1)` Étendre les schémas `Transaction` et les modèles Swift avec `assetId`

> Un mouvement libre transporte `assetId` sur le fil de façon non cassante, en TS et en Swift.

1. Dans `shared/schemas.ts`, ajouter `assetId: z.uuid().nullable().optional()` à `transactionSchema`, `transactionCreateSchema` et `transactionUpdateSchema`.
2. Dans `transactionCreateSchema.superRefine`, refuser la combinaison `sourceSavingsGoalId != null && assetId != null` avec une erreur de validation explicite sur `['assetId']`.
3. Dans `ios/Pulpe/Domain/Models/Transaction.swift`, ajouter `var assetId: String?` sur `Transaction` (décodé optionnellement pour compatibilité `v0.67.0`), copier `assetId: assetId` dans `toggled()`, ajouter `let assetId: String? = nil` sur `TransactionCreate` et `var assetId: String??` (tri-state, comme `accountId`) sur `TransactionUpdate`.
4. Dans `ios/PulpeTests/Helpers/TestDataFactory.swift`, ajouter le paramètre optionnel `assetId: String? = nil` à `createTransaction(...)`, et vérifier décodage + `toggled()` dans `ios/PulpeTests/Domain/Models/TransactionTests.swift`.

### `2)` Étendre `transferTo` / `transferToHint` / `keptTransferTo` pour la création inter-côtés (TS + miroir Swift)

> La création d'un virement propose les deux côtés dans la même devise, tandis que l'édition d'un `asset_transfer` existant reste au même côté.

1. Dans `shared/src/calculators/account-sides.ts`, ajouter `allowCrossSide?: boolean` (défaut `false`) sur la variante `{ list: 'transferTo' }` d'`AccountListRequest`, sur `transferToChoices`, `transferToHint` et `keptTransferTo` (plus un petit helper pur `isCrossSideTransfer(accounts, fromId, toId): boolean` si utile aux 3 clients).
2. Quand `allowCrossSide === true`, `transferToChoices` retourne tous les comptes actifs `own` de même devise que `from` sauf `from.id` (groupés en `own` et `separated`) ; `transferToHint` ne retourne `separatedNotOffered` / `budgetNotOffered` que lorsque `allowCrossSide === false` (édition) et garde `noOtherInCurrency` dans tous les cas.
3. Miroir 1:1 dans `ios/Pulpe/Domain/Formulas/AccountSides.swift` et `ios/Pulpe/Domain/Formulas/AccountSides+Transfer.swift`, commentaires d'en-tête mis à jour.

### `3)` Prendre en compte `assetId` sur les mouvements libres dans `account-value.ts` et `movement-effect.ts` (TS + miroir Swift)

> Les calculateurs de valeur et d'effet lisent `assetId` sur une `Transaction` libre exactement comme sur une `BudgetLine`.

1. Dans `shared/src/calculators/account-value.ts`, élargir `FreeMovement.accountId` à `string | null` et ajouter `assetId?: string | null` (vérifier que `linkSign` et `retainedMoves` le traitent déjà sans filtre réducteur).
2. Dans `shared/src/calculators/movement-effect.ts`, ajouter `assetId?: string | null` sur `LedgerTransaction`, conserver `assetId: after.assetId` dans `applied()` pour `after.type === 'transaction'`, et copier `assetId: stored?.assetId ?? null` aux transactions libérées lors de la suppression d'une prévision.
3. Miroir 1:1 dans `ios/Pulpe/Domain/Formulas/MovementEffect.swift` : passer `assetId: transaction.assetId` dans `addedSince` (au lieu de `nil`), passer `assetId: item.assetId` dans `transactionRow`, et propager `assetId` dans `applied()` lors de la suppression d'une prévision.

### `4)` Vérifier la parité TS ↔ Swift sur les mêmes jeux de cas

> Chaque nouvelle règle est prouvée des deux côtés avec les mêmes chiffres.

1. Ajouter les cas de test dans `shared/src/calculators/account-sides-transfer.spec.ts`, `shared/src/calculators/movement-effect.spec.ts`, `ios/PulpeTests/Domain/Formulas/AccountSidesTransferTests.swift`, `ios/PulpeTests/Domain/Formulas/MovementEffectCounterpartTests.swift` et `ios/PulpeTests/Domain/Models/TransactionTests.swift`.
2. Exécuter `cd shared && pnpm test`, `pnpm build:shared`, `pnpm type-check`, et `xcodebuild test` sur les cibles `AccountSidesTransferTests`, `MovementEffectCounterpartTests` et `TransactionTests` (vérifier `** TEST SUCCEEDED **` et le nombre de tests exécutés > 0).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `transactionSchema` accepte `assetId` UUID, `null` ou absent ; `transactionCreateSchema` rejette `sourceSavingsGoalId` + `assetId` combinés ; `Transaction.toggled()` en Swift préserve `assetId` et `TransactionUpdate` encode le tri-state (`absent` / `null` / UUID). |
| 2 | Avec `allowCrossSide: true`, `transferTo` depuis Compte courant (CHF) renvoie `[Livret budget]` en `own` et `[3ème pilier]` en `separated`, jamais EUR/dette/archivé/lui-même ; avec `allowCrossSide: false`, `separated` est vide ; TS et Swift renvoient des listes et hints identiques. |
| 3 | `movementEffect` pour une transaction libre `saving` 4 500 (`accountId: Compte courant`, `assetId: 3ème pilier`) annonce `available.delta = -4500`, `Compte courant -4500`, `3ème pilier +4500` ; avec `accountId: null` et `assetId: 3ème pilier`, annonce `3ème pilier +4500` ; la suppression d'une prévision libère ses transactions avec leur `assetId` en TS et en Swift. |
| 4 | `cd shared && pnpm test`, `pnpm build:shared`, `pnpm type-check` et les suites Swift Testing ciblées passent toutes au vert sans divergence TS ↔ Swift. |
