---
status: pending
---

# Instruction: Contrat partagé : calcul à blanc d'un changement de côté

## Architecture projection

```txt
.
└── shared/
    ├── schemas.ts ✏️
    ├── index.ts ✏️
    └── src/asset-schema.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Charge utile du ticket : 3 mouvements, octobre 2026 à novembre 2026, mois en cours novembre 2026, disponible 11 000 → 6 000 | prête | system |
| Happy path | `assetBudgetImpactResponseSchema.parse` sur la charge de CA1 | objet typé, mêmes valeurs | system |
| Happy path | `assetBudgetImpactQuerySchema.parse({ separatedFromBudget: 'true' })`, puis `'false'` | acceptés | system |
| Edge case  | Charge sans budget pour le mois en cours (`available: null`) ; charge de CA8 (`movementCount: 0`, mois `null`) | acceptées | system |
| Edge case  | Requête sans `separatedFromBudget`, ou avec `'oui'` ; `movementCount: -1` ; `month: 13` | refusées | system |

## Tasks to do

### `1)` Les schémas du calcul à blanc

> Le serveur et les trois apps lisent la même forme de réponse.

1. `shared/schemas.ts`, section des avoirs, à côté de `assetHistoryQuerySchema` : `assetBudgetImpactQuerySchema` (`separatedFromBudget: z.enum(['true', 'false'])`, requis, comme `confirmLinks`), `assetBudgetImpactSchema` (`movementCount`, `firstMonth`, `lastMonth`, `currentMonth`, `available`) et `assetBudgetImpactResponseSchema = createSuccessResponse(...)`, avec leurs types ; `budgetPeriodSchema` réutilisé pour les trois mois. Forme exacte et sens de chaque champ : [planner-notes.md](./planner-notes.md#contract-between-layers-what-phase-2-exposes).
2. Commentaire du schéma de réponse : ce que compte `movementCount` (prévisions et mouvements libres du compte, un réel rattaché et une ligne de modèle non) et quand `available` vaut `null`.
3. Les exporter depuis `shared/index.ts`.

### `2)` Les cas du schéma

> Une forme qui dérive se voit en test.

1. `shared/src/asset-schema.spec.ts` : les cas de la Test Scope, chiffres du ticket.
2. Casser une fois chaque assertion nouvelle (retirer `.nullable()` de `available`, accepter toute chaîne), la voir rouge, rétablir.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd shared && pnpm build` vert ; `import { assetBudgetImpactResponseSchema } from 'pulpe-shared'` se résout côté serveur, web et Android. |
| 2 | `cd shared && pnpm test` vert, cas CA1, CA8 et « sans budget en cours » compris ; chaque assertion nouvelle vue rouge une fois. |
