---
status: pending
---

# Instruction: Serveur : calcul à blanc, changement de côté, suppression, recalcul

## Architecture projection

```txt
.
├── backend-nest/src/modules/
│   ├── asset/
│   │   ├── asset.module.ts ✏️
│   │   ├── account-side-change.integration.spec.ts ✅
│   │   ├── domain/
│   │   │   ├── asset.entity.ts ✏️
│   │   │   └── ports/asset-repository.port.ts ✏️
│   │   ├── application/
│   │   │   ├── get-asset-budget-impact.use-case.ts ✅
│   │   │   ├── get-asset-budget-impact.use-case.spec.ts ✅
│   │   │   ├── update-asset.use-case.ts ✏️
│   │   │   ├── update-asset.use-case.spec.ts ✏️
│   │   │   ├── remove-asset.use-case.ts ✏️
│   │   │   └── remove-asset.use-case.spec.ts ✏️
│   │   └── infrastructure/
│   │       ├── http/asset.controller.ts ✏️
│   │       ├── http/dto/asset-swagger.dto.ts ✏️
│   │       ├── persistence/supabase-asset.repository.ts ✏️
│   │       └── persistence/supabase-asset.repository.spec.ts ✏️
│   └── budget/
│       ├── budget.module.ts ✏️
│       ├── budget.tokens.ts ✏️
│       ├── domain/ports/budget-available-preview.port.ts ✅
│       └── application/
│           ├── recalculate-budget-balances.use-case.ts ✏️
│           └── recalculate-budget-balances.use-case.spec.ts ✏️
└── docs/BUSINESS_RULES.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu d'essai du ticket, horloge au 12 novembre 2026 (`setSystemTime`) : Compte courant (défaut, 5 000), Chantier Dupont dans le budget (20 000 le 1er octobre) ; octobre : Acompte Dupont 10 000 et Bois 4 000 pointés sur Chantier Dupont ; novembre : Salaire 6 000 sur Compte courant, Carreleur 1 000 non pointée sur Chantier Dupont ; une ligne de modèle sur Chantier Dupont ; base locale remise par `bun run supabase:reset` | octobre finit sur 6 000, disponible de novembre 11 000 | system |
| Happy path | `GET /v1/assets/:id/budget-impact?separatedFromBudget=true` sur Chantier Dupont (CA1) | `movementCount` 3, octobre 2026 à novembre 2026, mois en cours novembre 2026, 11 000 → 6 000 ; aucune ligne écrite | api |
| Happy path | `PATCH` `separatedFromBudget: true` (CA2, CA3, CA6, CA7) | `ending_balance` d'octobre 0 ; détail de novembre : `rollover` 0, Acompte Dupont, Bois et Carreleur dans `separatedAccounts`, disponible 6 000 ; valeur 26 000 et projection 25 000 inchangées ; ligne de modèle dans `separatedAccounts` du modèle ; aucune ligne de mouvement réécrite | api |
| Happy path | Dry-run puis `PATCH` à `false` (CA4) | 6 000 → 11 000 ; octobre 6 000, novembre comme le jeu d'essai | api |
| Happy path | Séparer Compte courant, compte par défaut (CA5) | réglage par défaut vidé par le trigger, mois recalculés | api |
| Happy path | Après CA2 : dry-run `false` puis `DELETE` de Chantier Dupont (CA10) | 3 mouvements, 6 000 → 11 000 ; après suppression, octobre 6 000, novembre 11 000, mouvements sans compte | api |
| Edge case  | Compte sans mouvement (CA8) | `movementCount` 0, mois et `available` `null`, aucun recalcul au `PATCH` | api |
| Edge case  | Dry-run avec le réglage déjà enregistré | `movementCount` 0 | api |
| Edge case  | `PATCH` du réglage sur un compte archivé (CA9) | 400 `ERR_BUSINESS_RULE_VIOLATION`, rien d'écrit | api |
| Edge case  | Renommer ou archiver un compte qui a des mouvements ; supprimer un compte du budget | aucun recalcul, comportement d'aujourd'hui | api |
| Edge case  | Aucun budget pour le mois en cours | `available` `null`, nombre et mois présents | api |
| Edge case  | Mouvements de septembre 2025 à novembre 2026 | `firstMonth` 9/2025, `lastMonth` 11/2026 | api |
| Edge case  | Compte inconnu ou d'un autre utilisateur ; compte archivé séparé | 404 `ERR_ASSET_NOT_FOUND` ; réponse rendue (suppression depuis les archivés) | api |
| Edge case  | Un recalcul échoue après le `PATCH` ou le `DELETE` | 500 critique `partialFailure`, l'écriture reste | system |
| Teardown   | Utilisateur d'intégration supprimé ; `bun run supabase:reset` | base locale remise | system |

## Tasks to do

### `1)` Les mois qui ont un mouvement du compte

> Une lecture dit quels mouvements d'un compte changent de côté, et dans quels budgets.

1. `asset-repository.port.ts` : `findMovementBudgets(assetId): Promise<{ budgetId; month; year }[]>`, une ligne par mouvement compté ; type dans `asset.entity.ts`.
2. `supabase-asset.repository.ts` : deux lectures paginées (`fetchAllPages`) jointes à `monthly_budget!inner(id, month, year, user_id)` comme `findMonthMovements`, filtrées par l'utilisateur : `budget_line` où `account_id = assetId`, `transaction` où `account_id = assetId` et `budget_line_id IS NULL` ; aucun montant lu ni déchiffré.
3. Spec du repository : un réel rattaché et une ligne de modèle ne sont pas lus ; l'erreur de lecture lève `fetchFailed`.

### `2)` Le disponible avant et après

> Le module budget dit ce que vaudra « Disponible à dépenser » du mois en cours, sans rien écrire.

1. `budget-available-preview.port.ts` : `BUDGET_AVAILABLE_PREVIEW_PORT`, `previewAvailable({ userId, month, year, payDayOfMonth, budgetIds, sideAccounts }): Promise<{ before; after } | null>` ; `userId` parce que `fetchAllBudgetsForRollover(userId)` le demande et qu'aucun budget n'est connu d'avance.
2. `RecalculateBudgetBalancesUseCase` l'implémente : budgets de `fetchAllBudgetsForRollover(userId)`, `null` sans budget ce mois-là ; `before` = `calculateEndingBalance(courant)` + report des `ending_balance` stockés ; `after` = `calculateEndingBalance(courant, sideAccounts)` + report où chaque budget de `budgetIds` prend `calculateEndingBalance(id, sideAccounts)`.
3. `budget.module.ts` : `{ provide: BUDGET_AVAILABLE_PREVIEW_PORT, useExisting: RecalculateBudgetBalancesUseCase }`, exporté ; `budget.tokens.ts` le réexporte.
4. Spec : CA1 (11 000 → 6 000), CA4 et CA10 (6 000 → 11 000), mois courant non touché mais report changé, pas de budget en cours (`null`).

### `3)` La route du calcul à blanc

> Avant d'enregistrer, une app obtient les chiffres de l'annonce.

1. `get-asset-budget-impact.use-case.ts` : lit les comptes (`findAll`), 404 `ASSET_NOT_FOUND` si absent, archivé accepté ; réglage demandé égal au stocké → `movementCount` 0 ; sinon `findMovementBudgets`, nombre, premier et dernier mois par `(year, month)`, mois en cours comme `get-asset-history` (`getBudgetPeriodForDate(parseIsoDateLocal(formatBusinessCalendarDate()), user.payDayOfMonth)`) ; `available` par le port de la tâche 2 avec les comptes où ce compte prend le réglage demandé, `null` quand `movementCount` vaut 0.
2. `asset.controller.ts` : `@Get(':id/budget-impact')`, `ParseUUIDPipe`, `@Query() AssetBudgetImpactQueryDto`, description Swagger en français comme ses voisines ; `asset-swagger.dto.ts` : les DTO de requête et de réponse.
3. `asset.module.ts` : importe `BudgetModule`, fournit le use case et son logger.
4. Spec du use case (horloge au 12 novembre 2026) : CA1 (3, octobre à novembre, 11 000 → 6 000), CA8 (0, aucun appel au port), réglage inchangé (0), septembre 2025 à novembre 2026, 404, compte archivé rendu.

### `4)` Changer le réglage recalcule les mois

> Le passé du compte change de côté et chaque mois touché retrouve un résultat juste.

1. `update-asset.use-case.ts` : lit le compte stocké ; si `separatedFromBudget` est envoyé et diffère : refuse un compte archivé que le patch ne désarchive pas (400 `BUSINESS_RULE_VIOLATION`, CA9), relève `findMovementBudgets`, écrit, invalide le cache de l'utilisateur, recalcule chaque budget relevé (`Promise.all` sur `BUDGET_RECALCULATION_PORT.recalculate`) ; un échec du recalcul lève `ASSET_UPDATE_FAILED` critique `partialFailure` avec les budgets touchés, comme `bulk-template-line-operations`.
2. Réglage absent : écriture d'aujourd'hui. Réglage envoyé mais égal au stocké : écriture et invalidation d'aujourd'hui (le cache est vidé dès que le champ est envoyé), sans recalcul.
3. Description Swagger du `PATCH` : le réglage se modifie et recalcule les mois du compte.
4. Spec : CA2 (recalcul d'octobre et novembre après l'écriture, cache invalidé avant), CA9 (400, aucune écriture), renommer (aucun recalcul), échec de recalcul (500 critique).

### `5)` Supprimer un compte séparé recalcule les mois

> Les mouvements qui perdent leur compte reviennent dans le budget avec des résultats justes.

1. `remove-asset.use-case.ts` : lit le compte ; s'il est séparé, relève `findMovementBudgets` avant `repo.delete` ; après, invalide le cache (comme aujourd'hui) puis recalcule ces budgets ; échec du recalcul → `ASSET_DELETE_FAILED` critique `partialFailure`.
2. Compte du budget, ou séparé sans mouvement : suppression d'aujourd'hui.
3. Description Swagger du `DELETE`.
4. Spec : CA10 (budgets relevés avant la suppression, recalculés après), compte du budget (aucun recalcul), échec de recalcul.

### `6)` Le jeu d'essai de bout en bout

> Le ticket, chiffre par chiffre, sur la base locale.

1. `account-side-change.integration.spec.ts`, monté comme `budget/separated-accounts.integration.spec.ts` (repositories réels, chiffrement opaque `enc:N`) avec `UpdateAssetUseCase`, `RemoveAssetUseCase`, `GetAssetBudgetImpactUseCase`, `RecalculateBudgetBalancesUseCase`, `FindTemplateLinesUseCase` réels et un `CacheService` factice ; horloge au 12 novembre 2026.
2. Assertions, dans l'ordre du ticket : CA1, CA2 (détail de novembre lu comme une app installée le lit : `budgetLines`, `transactions`, `rollover`, puis `BudgetFormulas.calculateAllMetrics(...).remaining` = 6 000, rollover 0 : CA7), CA3 (valeur et projection identiques avant et après, `computeNetWorth` et `monthEndValue`), CA6 (ligne de modèle dans `separatedAccounts`), CA4, CA5, CA10 ; aucune ligne de `budget_line`, `transaction` ou `template_line` réécrite par un changement de côté (règle « ne touche ni aux comptes d'en face ») ; après CA2, `isAccountOffered` sur les comptes relus propose toujours Chantier Dupont dans « Compte » pour Carreleur et `assertAccountChoice` accepte son compte renvoyé tel quel (règle « un formulaire garde un choix que sa liste ne propose plus »).

### `7)` Les règles métier

> La doc dit ce que fait le réglage sur le passé et ce que fait la suppression.

1. `docs/BUSINESS_RULES.md` : « Continuité mensuelle » et « Patrimoine » (le réglage, la suppression d'un compte, le lien `account_id`), selon [planner-notes.md](./planner-notes.md#docsbusiness_rulesmd-updates-phase-2).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd backend-nest && bun test src/modules/asset/infrastructure/persistence/supabase-asset.repository.spec.ts` vert. |
| 2 | `bun test src/modules/budget/application/recalculate-budget-balances.use-case.spec.ts` vert : 11 000 → 6 000, 6 000 → 11 000, `null` sans budget en cours. |
| 3 | `bun test src/modules/asset/application/get-asset-budget-impact.use-case.spec.ts` vert : CA1, CA8 ; la route apparaît dans le Swagger local. |
| 4 | `bun test src/modules/asset/application/update-asset.use-case.spec.ts` vert : CA2, CA9, renommer sans recalcul. |
| 5 | `bun test src/modules/asset/application/remove-asset.use-case.spec.ts` vert : CA10, compte du budget sans recalcul. |
| 6 | Après `bun run supabase:reset`, `RUN_INTEGRATION_TESTS=true bun --env-file=.env.local test src/modules/asset/account-side-change.integration.spec.ts` vert (CLI Supabase épinglé de la story 1 en tête du `PATH`), CA1 à CA7 et CA10 chiffrés comme le ticket ; chaque assertion nouvelle vue rouge une fois (retirer le recalcul du `PATCH` : octobre reste 6 000). |
| 7 | `cd backend-nest && bun run quality` vert (type-check, lint, `lint:arch`, format) ; `bun test` vert sur `src/modules/asset src/modules/budget`. |
