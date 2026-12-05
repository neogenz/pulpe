---
status: pending
---

# Instruction: Serveur : lectures par côté, totaux, export, assistant, écritures

## Architecture projection

```txt
.
├── backend-nest/src/
│   ├── common/utils/
│   │   ├── side-accounts.ts ✅
│   │   └── side-accounts.spec.ts ✅
│   └── modules/
│       ├── asset/
│       │   ├── domain/asset.entity.ts ✏️
│       │   ├── domain/ports/asset-repository.port.ts ✏️
│       │   ├── application/create-asset.use-case.ts ✏️
│       │   ├── application/create-asset.use-case.spec.ts ✅
│       │   ├── application/update-asset.use-case.ts ✏️
│       │   ├── application/update-asset.use-case.spec.ts ✅
│       │   ├── application/get-net-worth.use-case.spec.ts ✏️
│       │   ├── infrastructure/http/dto/asset-swagger.dto.ts ✏️
│       │   ├── infrastructure/mappers/asset.mapper.ts ✏️
│       │   ├── infrastructure/persistence/supabase-asset.repository.ts ✏️
│       │   └── infrastructure/persistence/supabase-asset.repository.spec.ts ✏️
│       ├── budget/
│       │   ├── domain/budget.entity.ts ✏️
│       │   ├── domain/ports/budget-repository.port.ts ✏️
│       │   ├── domain/separated-sections.ts ✅
│       │   ├── domain/separated-sections.spec.ts ✅
│       │   ├── application/find-budget-with-details.use-case.ts ✏️
│       │   ├── application/find-budget-with-details.use-case.spec.ts ✏️
│       │   ├── application/export-all-budgets.use-case.ts ✏️
│       │   ├── application/export-all-budgets.use-case.spec.ts ✅
│       │   ├── application/read-budget-month.use-case.spec.ts ✏️
│       │   ├── infrastructure/http/dto/budget-swagger.dto.ts ✏️
│       │   ├── infrastructure/mappers/budget.mapper.ts ✏️
│       │   ├── infrastructure/mappers/budget.mapper.spec.ts ✏️
│       │   ├── infrastructure/persistence/supabase-budget.repository.ts ✏️
│       │   └── infrastructure/persistence/supabase-budget.repository.spec.ts ✏️
│       ├── budget-template/
│       │   ├── domain/ports/budget-template-repository.port.ts ✏️
│       │   ├── application/find-template-lines.use-case.ts ✏️
│       │   ├── application/find-template-lines.use-case.spec.ts ✅
│       │   ├── application/read-templates-in-process.use-case.ts ✏️
│       │   ├── application/read-templates-in-process.use-case.spec.ts ✏️
│       │   ├── application/create-template-line.use-case.ts ✏️
│       │   ├── application/update-template-line.use-case.ts ✏️
│       │   ├── application/update-template-line.use-case.spec.ts ✏️
│       │   ├── application/bulk-template-line-operations.use-case.ts ✏️
│       │   ├── infrastructure/http/budget-template.controller.ts ✏️
│       │   ├── infrastructure/http/dto/budget-template-swagger.dto.ts ✏️
│       │   ├── infrastructure/mappers/budget-template.mapper.ts ✏️
│       │   ├── infrastructure/mappers/budget-template.mapper.spec.ts ✏️
│       │   └── infrastructure/persistence/supabase-budget-template.repository.ts ✏️
│       ├── budget-line/application/
│       │   ├── create-budget-line.use-case.ts ✏️
│       │   ├── create-budget-line.use-case.spec.ts ✏️
│       │   ├── update-budget-line.use-case.ts ✏️
│       │   ├── update-budget-line.use-case.spec.ts ✏️
│       │   ├── create-budget-line-spread.use-case.ts ✏️
│       │   └── create-budget-line-spread.use-case.spec.ts ✏️
│       ├── transaction/application/
│       │   ├── create-transaction.use-case.ts ✏️
│       │   ├── create-transaction.use-case.spec.ts ✏️
│       │   ├── update-transaction.use-case.ts ✏️
│       │   └── update-transaction.use-case.spec.ts ✏️
│       ├── tag/
│       │   ├── application/get-tag-history.use-case.spec.ts ✏️
│       │   ├── infrastructure/persistence/supabase-tag.repository.ts ✏️
│       │   └── infrastructure/persistence/supabase-tag.repository.spec.ts ✏️
│       ├── transaction-import/infrastructure/persistence/
│       │   ├── supabase-transaction-import.repository.ts ✏️
│       │   └── supabase-transaction-import.repository.spec.ts ✏️
│       ├── savings-goal/application/
│       │   ├── get-savings-goal-deletion-impact.use-case.ts ✏️
│       │   └── get-savings-goal-deletion-impact.use-case.spec.ts ✏️
│       ├── user/infrastructure/persistence/
│       │   ├── supabase-user.repository.ts ✏️
│       │   └── supabase-user.repository.spec.ts ✏️
│       └── mcp/
│           ├── application/adjust-over-months.use-case.ts ✏️
│           ├── application/adjust-over-months.use-case.spec.ts ✏️
│           └── infrastructure/tools/read/
│               ├── month-report.ts ✏️
│               ├── get-month.tool.spec.ts ✏️
│               ├── get-template.tool.ts ✏️
│               ├── get-template.tool.spec.ts ✏️
│               └── number-concordance.spec.ts ✏️
├── docs/
│   ├── BUSINESS_RULES.md ✏️
│   └── VERSIONING.md ✏️
└── .claude/skills/release/SKILL.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Fixtures des specs : jeu d'essai du ticket (Salaire 6 000 Compte courant ; Menuisier 5 000 et Acompte Dupont 10 000 pointés, Carreleur 3 000 non pointée, sur Chantier Dupont séparé) ; en local, `bun run supabase:reset` puis l'API sur la base locale | disponible 6 000 | system |
| Happy path | `GET /v1/budgets/:id/details` (CA11, CA14, CA32) | `budgetLines` = Salaire, `transactions` sans Menuisier ni Acompte ; `separatedAccounts` = [Chantier Dupont : Carreleur, Menuisier, Acompte] | api |
| Happy path | Fin de mois et report (CA19) ; liste `/v1/budgets` et ses totaux ; historique de la projection (CA20) | `ending_balance` 6 000, report de décembre 6 000 ; `remaining` sans séparé ; octobre clos malgré Bois non pointée | api |
| Happy path | Historique de « Chantier » (CA20) ; export (CA20) ; `get_month` de l'assistant (CA20) | 0 prévu en octobre ; `remaining` 6 000, listes sans séparé, `separatedAccounts` rempli ; totaux sans séparé, section « Chantier Dupont » citée à part | api |
| Happy path | `GET /v1/budget-templates/:id/lines` avec Assurance chantier 200 séparée (CA21, CA32) | `data` sans elle ; `separatedAccounts` = [Chantier Dupont : Assurance chantier] | api |
| Happy path | Aperçu d'import (CA12, CA23) | Carreleur proposée avec `separatedAccountName` « Chantier Dupont » ; une ligne sans compte prend le défaut | api |
| Happy path | `POST /v1/assets` avec `separatedFromBudget: true` ; `PATCH` sur le compte par défaut (CA6) ; `GET /v1/assets` (CA3) | compte séparé ; réglage à `null` dans `GET /v1/users/settings` ; drapeau, `rates`, fortune 25 000 | api |
| Edge case  | `PUT /v1/users/settings` avec un compte séparé (CA5, app installée comprise) | 400 `ERR_BUSINESS_RULE_VIOLATION`, réglage inchangé | api |
| Edge case  | Poser un compte archivé sur un mouvement ; garder l'archivé déjà posé ; `null` | 400 ; accepté ; accepté | api |
| Edge case  | Réel rattaché à Carreleur, pointé (CA12) ; Menuisier passé sur Compte courant (CA13) | dans la section de Chantier Dupont ; sort de la section, disponible 1 000 | api |
| Edge case  | Lisser une Dépense de Chantier Dupont, existante ou nouvelle (CA22) | chaque occurrence porte Chantier Dupont et part dans sa section (copie du compte déjà prouvée par `prevision_account_copies.sql`, relancé) | api |
| Edge case  | Aucun compte séparé | réponses identiques à celles d'avant le changement | api |
| Teardown   | Specs sur mocks ; base locale remise par `bun run supabase:reset` | état de départ | system |

## Tasks to do

### `1)` Comptes et côtés côté serveur

> Toute lecture sait quels comptes sont séparés, en une requête.

1. `common/utils/side-accounts.ts` : `fetchSideAccounts(client)` lit `asset` `id, name, direction, archived_at, separated_from_budget` (archivés compris, RLS), rend des `SideAccount` camelCase ; `assertAccountChoice(accounts, requested, stored, context)` : rien si `requested` vaut `undefined`, `null` ou `stored`, sinon `isAccountOffered(accounts, { list: 'account', selectedId: stored }, requested)` faux → `BusinessException(BUSINESS_RULE_VIOLATION)` 400.
2. Spec : archivé refusé à la pose, gardé s'il est déjà posé, `null` accepté, compte séparé accepté.

### `2)` Le compte et son drapeau

> Créer, modifier et lire un compte portent le réglage ; séparer vide le détail en cache.

1. Entité, mapper, swagger, port : `separatedFromBudget`.
2. Repository : `p_separated_from_budget` passé à la RPC ; `update` écrit la colonne ; `findAll*` la lit.
3. `update-asset.use-case.ts` : `cacheService.invalidateForUser` quand `separatedFromBudget` change (règle `cache-invalidation-backend.md`).
4. Specs create et update (nouvelles), net worth (`rates`, CA3 : le compte séparé compte dans la fortune).

### `3)` Détail du mois

> Les listes que lisent les apps n'ont que le budget ; la section part dans `separatedAccounts`.

1. `budget/domain/separated-sections.ts` : `separatedSections(budgetLines, transactions, accounts)` = `splitBySide` puis une entrée par compte séparé qui a un mouvement, `{ accountId, accountName, budgetLines, transactions }`, triée par `accountName.localeCompare(…, 'fr')`.
2. `fetchBudgetData` rend aussi les comptes (`fetchSideAccounts`) ; `find-budget-with-details` découpe, passe la part budget à `computeHistory` et `checkingDays`, met `separatedAccounts` dans l'entité et le cache.
3. `budget.mapper.ts` `toBudgetDetailsResponse` et `budget-swagger.dto.ts` : `separatedAccounts`.

### `4)` Totaux serveur

> Fin de mois, report, liste des budgets et historiques ignorent les mouvements séparés.

1. `supabase-budget.repository.ts` : `fetchBudgetDataForRecalc`, `fetchBudgetAggregates` et `fetchHistoryData` sélectionnent `account_id` (et `budget_line_id` des réels) et ne gardent que `movementSide(...) === 'budget'`.
2. `supabase-tag.repository.ts` `findHistoryContributions` : `budget_line!inner(amount, kind, budget_id, account_id)` et `transaction!inner(amount, kind, budget_id, account_id, budget_line(account_id))`, filtre par côté.
3. Specs du repository (CA19, CA20 dont octobre clos) et des étiquettes (0 prévu en octobre).

### `5)` Export, assistant, import

> L'export et l'assistant gardent les mouvements séparés à part ; l'import les propose sous leur compte.

1. `export-all-budgets.use-case.ts` : `separatedSections` par mois, `remaining` sur la part budget, `separatedAccounts` dans chaque élément.
2. `month-report.ts` `renderMonth` : totaux inchangés (part budget), puis « Séparés du budget » : un bloc par compte, ses prévisions et mouvements, « Entrées X · Sorties Y » (`BudgetFormulas.calculateTotalIncome` / `calculateTotalExpenses` de la section), hors totaux.
3. `adjust-over-months.use-case.ts` : cherche aussi la ligne dans `separatedAccounts`.
4. `supabase-transaction-import.repository.ts` `findAttachableLines` : `account_id` lu, `separatedAccountName` = nom du compte séparé, sinon `null`.
5. Specs : `get-month.tool.spec.ts`, `number-concordance.spec.ts` (les chiffres de l'assistant égalent le détail), `adjust-over-months`, import, export (nouvelle).

### `6)` Lignes de modèle

> `GET /budget-templates/:id/lines` sépare les lignes du modèle comme le détail du mois.

1. Port du repository de modèle : comptes du côté (`fetchSideAccounts`).
2. `find-template-lines.use-case.ts` rend `{ lines, separatedAccounts }` (même tri) ; contrôleur et mapper rendent `templateLinesResponseSchema` ; swagger.
3. `read-templates-in-process.use-case.ts` suit la nouvelle forme ; `get-template.tool.ts` liste les lignes du budget, puis « Séparés du budget » par compte.
4. Specs : use case (nouvelle), mapper, lecture en process, `get_template`.

### `7)` Impact de suppression d'un objectif

> iOS n'annonce pas un disponible libéré par une ligne séparée.

1. `get-savings-goal-deletion-impact.use-case.ts` : `separated` sur chaque ligne de budget (comptes du côté, `movementSide`) ; spec.

### `8)` Écritures

> Le compte par défaut n'est jamais séparé ; un compte refusé par la liste « Compte » est refusé à l'écriture.

1. `supabase-user.repository.ts` `#writeDefaultAccount` : lit `direction, archived_at, separated_from_budget` ; archivé ou étranger reste 404 ; `!isAccountOffered([asset], { list: 'defaultAccount' }, id)` → 400 `BUSINESS_RULE_VIOLATION` (CA5).
2. `assertAccountChoice` avant l'écriture dans : `create-transaction`, `update-transaction`, `create-budget-line`, `update-budget-line`, `create-budget-line-spread`, `create-template-line`, `update-template-line`, `bulk-template-line-operations` ; `stored` = `null` à la création, le `account_id` lu par la requête de contexte existante en modification (colonne ajoutée si absente).
3. Specs : un cas par module (pose refusée, choix gardé accepté), CA5.

### `9)` Règles métier et release

> La documentation dit la règle du côté et la marche à suivre pour CA33.

1. `docs/BUSINESS_RULES.md` : sections listées dans `planner-notes.md` § BUSINESS_RULES.
2. `docs/VERSIONING.md` § Force-update gate : « Plancher en attente » nommant PUL-388, la raison (les apps plus anciennes mettent un mouvement dans un compte séparé sans le savoir) et l'ordre : `MIN_IOS_VERSION` armable d'avance, `MIN_ANDROID_VERSION` seulement après la disponibilité sur Play.
3. `.claude/skills/release/SKILL.md` Step 0 : lire les planchers en attente et proposer le relèvement, jamais sans confirmation explicite.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd backend-nest && bun test src/common/utils/side-accounts.spec.ts` vert. |
| 2 | `bun test src/modules/asset` vert ; `GET /v1/assets` rend `separatedFromBudget` et `rates` ; séparer le défaut le vide (CA6) ; fortune 25 000 (CA3). |
| 3 | `bun test src/modules/budget` vert : CA11 (section, tri par nom), CA14, CA18 (compte archivé gardé), CA32 (listes sans séparé). |
| 4 | Specs du repository : CA19 (6 000 et report 6 000), CA20 (liste, historique de projection, étiquette) ; sans compte séparé, chiffres inchangés. |
| 5 | `bun test src/modules/mcp src/modules/transaction-import src/modules/budget/application/export-all-budgets.use-case.spec.ts` vert : CA20 (export, assistant), CA12 et CA23 (import). |
| 6 | `bun test src/modules/budget-template src/modules/mcp/infrastructure/tools/read/get-template.tool.spec.ts` vert : CA21 et CA32 sur les lignes de modèle ; `get_template` cite la ligne séparée à part. |
| 7 | `bun test src/modules/savings-goal` vert : une ligne d'objectif sur Chantier Dupont porte `separated: true`. |
| 8 | `bun test src/modules/user src/modules/transaction src/modules/budget-line src/modules/budget-template` vert : CA5 en 400, archivé posé en 400, gardé accepté ; `psql … -f supabase/tests/prevision_account_copies.sql` imprime `ASSERTIONS PASSED` (CA22). |
| 9 | Les trois documents décrivent les règles livrées ; `cd backend-nest && bun run quality` vert. |
