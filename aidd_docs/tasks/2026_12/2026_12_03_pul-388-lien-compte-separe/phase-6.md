---
status: pending
---

# Instruction: PUL-393 shared : `holdingAccountId` et `fundedFromBudget` à la création, présence de la question B (jumeau Swift)

## Architecture projection

```txt
.
├── shared/
│   ├── schemas.ts ✏️
│   ├── index.ts ✏️
│   └── src/
│       ├── asset-schema.spec.ts ✏️
│       └── calculators/
│           ├── index.ts ✏️
│           ├── account-sides.ts ✏️
│           └── account-sides-transfer.spec.ts ✏️
└── ios/
    ├── Pulpe/Domain/Formulas/AccountSides+Transfer.swift ✏️
    └── PulpeTests/Domain/Formulas/AccountSidesTransferTests.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Cas 7 du jeu partagé de `planner-notes.md`, dans les deux suites | fixtures identiques | cli |
| Happy path | `offersBudgetFunding({ fundedFromAssetId: <Compte courant>, currency: 'CHF', baseCurrency: 'CHF' })` | vrai | cli |
| Happy path | `assetCreateSchema` de Chantier Dupont (séparé, 20 000, non financé) avec `holdingAccountId` Compte pro | passe | cli |
| Happy path | `assetCreateSchema` de Chantier Martin avec `fundedFromAssetId`, `fundedFromBudget: false` puis `true`, et `holdingAccountId` | passe | cli |
| Edge case  | Sans compte d'origine (`null`, `undefined`) ; compte en EUR pour un budget en CHF | faux ; faux | cli |
| Edge case  | `holdingAccountId: 'abc'` ; `fundedFromBudget: 'oui'` ; création sans aucun des deux | refusé ; refusé ; passe (requête des apps installées) | cli |
| Edge case  | Specs existantes `account-sides-transfer.spec.ts` et `AccountSidesTransferTests` | vertes, mêmes chiffres | cli |
| Teardown   | Fin des suites | rien à remettre | cli |

## Tasks to do

### `1)` Les champs de création

> La création porte le compte où l'argent se trouve et, quand la question s'applique, la réponse à « Cet argent compte-t-il déjà dans ton budget ? ».

1. `shared/schemas.ts` `assetCreateSchema` (`:3243-3253`) : `holdingAccountId: z.uuid().optional()` (« Son argent est sur », compte séparé `own` seulement, contrôlé par l'API) et `fundedFromBudget: z.boolean().optional()`, commentaire « réponse à « Cet argent compte-t-il déjà dans ton budget ? » : oui note une Dépense pointée ce mois-ci au lieu de la ligne de création ; l'API l'exige quand `offersBudgetFunding` est vrai et le refuse sinon ».
2. `shared/src/asset-schema.spec.ts` : chaque ligne de schéma de la Test Scope.

### `2)` Quand la question s'affiche

> Les trois apps et l'API décident de la même façon si la question se pose.

1. `account-sides.ts` : `offersBudgetFunding({ fundedFromAssetId, currency, baseCurrency })` selon `planner-notes.md`, à côté de la variante `creationSource` (`:293-314`), commentaire d'une ligne sur la devise (une Dépense du budget n'a pas de taux) ; exports dans `shared/src/calculators/index.ts` et `shared/index.ts`.
2. Swift : `AccountSides.offersBudgetFunding(fundedFromAssetId:currency:baseCurrency:)` dans `AccountSides+Transfer.swift`.

### `3)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois, des deux côtés.

1. Cas 7 dans `account-sides-transfer.spec.ts` et `AccountSidesTransferTests.swift`, mêmes chiffres.
2. Casser une fois puis rétablir, de chaque côté : la condition de devise ; la condition du compte d'origine ; côté schéma, le type uuid de `holdingAccountId`.
3. `cd shared && pnpm test && pnpm build:shared` ; `pnpm type-check` à la racine.
4. `cd ios && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountSidesTransferTests CODE_SIGNING_ALLOWED=NO`, nombre exécuté lu et non nul.
5. Commit `PUL-393 feat(shared): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | La création de Chantier Dupont (20 000, séparé, non financé) avec `holdingAccountId` Compte pro passe le schéma, comme celle de Chantier Martin (3 000) avec `fundedFromAssetId`, `fundedFromBudget` et `holdingAccountId` ; une création sans ces champs passe comme avant ; `holdingAccountId: 'abc'` et `fundedFromBudget: 'oui'` sont refusés. |
| 2    | La question s'affiche pour Chantier Martin en CHF financé par Compte courant dans un budget en CHF, jamais sans compte d'origine ni pour un compte en EUR ; TS et Swift répondent pareil. |
| 3    | Chaque cassure fait échouer au moins une assertion de chaque côté ; `pnpm test` (shared), `pnpm type-check` et la cible iOS (nombre exécuté > 0) sont verts. |
