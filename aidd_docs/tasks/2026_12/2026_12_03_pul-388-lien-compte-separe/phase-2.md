---
status: pending
---

# Instruction: PUL-391 backend-nest : colonne `holding_account_id` et ses triggers, refus à l'écriture, route des mois précédents, docs

## Architecture projection

```txt
.
├── docs/
│   ├── BUSINESS_RULES.md ✏️
│   └── VERSIONING.md ✏️
└── backend-nest/
    ├── supabase/
    │   ├── migrations/20261203120000_holding_account.sql ✅
    │   └── tests/
    │       ├── README.md ✏️
    │       └── holding_account.sql ✅
    └── src/
        ├── types/database.types.ts ✏️
        ├── common/utils/
        │   ├── side-accounts.ts ✏️
        │   └── side-accounts.spec.ts ✏️
        └── modules/
            ├── asset/
            │   ├── holding-account.integration.spec.ts ✅
            │   ├── domain/asset.entity.ts ✏️
            │   ├── application/
            │   │   ├── update-asset.use-case.ts ✏️
            │   │   └── update-asset.use-case.spec.ts ✏️
            │   └── infrastructure/
            │       ├── mappers/asset.mapper.ts ✏️
            │       └── persistence/
            │           ├── supabase-asset.repository.ts ✏️
            │           └── supabase-asset.repository.spec.ts ✏️
            └── budget/
                ├── budget.module.ts ✏️
                ├── earlier-separated-movements.integration.spec.ts ✅
                ├── application/
                │   ├── list-earlier-separated-movements.use-case.ts ✅
                │   └── list-earlier-separated-movements.use-case.spec.ts ✅
                ├── domain/
                │   ├── separated-sections.ts ✏️
                │   ├── separated-sections.spec.ts ✏️
                │   └── ports/budget-repository.port.ts ✏️
                └── infrastructure/
                    ├── http/
                    │   ├── budget.controller.ts ✏️
                    │   ├── budget-deletion.http.spec.ts ✏️
                    │   └── dto/budget-swagger.dto.ts ✏️
                    ├── mappers/budget.mapper.ts ✏️
                    └── persistence/supabase-budget.repository.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Migration essayée dans `BEGIN; \i supabase/migrations/20261203120000_holding_account.sql; ROLLBACK;` par `psql`, puis `bun run supabase:reset`, `bun run generate-types:local`, `bun run format` dans `backend-nest/` | base locale à jour, `database.types.ts` régénéré par la CLI 3.5.0 avec `holding_account_id` | system |
| Happy path | pgTAP : Chantier Dupont (séparé) prend Compte pro comme compte porteur | ligne relue avec le lien | system |
| Happy path | `PATCH /v1/assets/:chantier { holdingAccountId: <Compte pro> }`, puis `{ holdingAccountId: null }` | 200, `holdingAccountId` renvoyé puis `null` ; `GET /v1/assets` le porte | api |
| Happy path | `GET /v1/budgets/:novembre/earlier-separated-movements` avec « Carreleur » 3 000 non pointé sur Chantier Dupont en octobre | `[{ month: 10, year: 2026, separatedAccounts: [{ accountName: 'Chantier Dupont', transactions: [Carreleur] }] }]` | api |
| Edge case  | pgTAP : compte d'un autre utilisateur, le compte lui-même, porteur supprimé, porteur passé séparé, compte porté revenu dans le budget puis re-séparé, archivage, écriture directe sur un compte du budget | 23503 ; 23514 ; `null` ; vidé ; vidé et pas rétabli ; gardé ; reste `null` | system |
| Edge case  | pgTAP : le seed après migration ; `anon` | aucun lien non nul ; aucun droit | system |
| Edge case  | `PATCH` avec un compte porteur séparé, une dette, Livret EUR, un compte archivé non posé, le compte lui-même, sur un compte du budget ou une dette séparée | 400 `ERR_BUSINESS_RULE_VIOLATION`, rien d'écrit | api |
| Edge case  | `PATCH { name }` sur un compte dont le porteur a été archivé depuis | 200, lien gardé (contrôle seulement quand le lien change) | api |
| Edge case  | Route des mois précédents : mois en cours et décembre, mouvements pointés, compte du budget, prévision pointée qui a un réel non pointé, compte séparé archivé, budget d'un autre utilisateur, budget inconnu | jamais le mois demandé ni après ; rien de pointé ; rien du côté budget ; la prévision et ses réels ; présent ; 404 ; 404 | api |
| Edge case  | Pointer « Carreleur » d'octobre par `POST /v1/transactions/:id/toggle-check`, puis une prévision « Peintre » 1 000 d'octobre sur Chantier Dupont par `POST /v1/budget-lines/:id/toggle-check` | 200 ; Chantier Dupont passe de 20 000 à 17 000 puis 16 000 dans `GET /v1/assets` ; la route ne les renvoie plus | api |
| Teardown   | Utilisateurs de test supprimés par les specs ; rien d'autre | base comme après le reset | system |

## Tasks to do

### `1)` La colonne et ses vidages

> Le lien est une donnée de l'utilisateur, jamais déduite, que la base garde cohérente avec le côté des deux comptes.

1. `backend-nest/supabase/migrations/20261203120000_holding_account.sql` exactement selon `planner-notes.md` « Database, phase 2 » : en-têtes `contract` et `safe-after v0.67.0`, colonne, clé étrangère composite `ON DELETE SET NULL (holding_account_id)`, CHECK, index partiel, `GRANT UPDATE (holding_account_id)`, deux fonctions `SECURITY INVOKER` révoquées et leurs triggers ; aucune écriture de données (décision E).
2. Essai dans `BEGIN; … ROLLBACK;`, puis `bun run supabase:reset`, `bun run generate-types:local`, `bun run format` (jamais à la main, jamais contre un projet lié) ; `git diff --stat src/types/database.types.ts` ne montre que la colonne.
3. `supabase/tests/holding_account.sql` (SQL joué par `psql`, blocs `DO` et `RAISE EXCEPTION` comme `separated_account.sql:305-326` ; le dépôt n'a pas l'extension `pgtap`) : chaque cas de la Test Scope, plus la colonne (`information_schema.columns`), la clé et le CHECK (`pg_constraint`), les deux triggers (`pg_trigger`) et `has_function_privilege` faux pour `authenticated` et `anon` sur les deux fonctions ; ligne dans `supabase/tests/README.md`.

### `2)` Le lien dans l'API des comptes

> `GET /v1/assets` renvoie le lien, `PATCH` le pose ou l'efface seulement depuis la liste partagée.

1. `asset.entity.ts` : `holdingAccountId?: string | null` sur `Asset` et `AssetUpdatePatch` ; `supabase-asset.repository.ts` : `toAsset` (`:797-810`) le lit, `update` (`:457-466`) écrit `holding_account_id` ; `asset.mapper.ts` renvoie `holdingAccountId ?? null` ; les DTO Swagger suivent le schéma partagé (`createZodDto`, `asset-swagger.dto.ts:24-36`).
2. `side-accounts.ts` : `assertHoldingAccount(loadAccounts, { holdingAccountId, accountId?, currency, direction, separatedFromBudget, selectedId? }, context)`, même forme qu'`assertFundingAccount` (`:215-239`) pour que la création (phase 7) le reprenne : `null` ou absent accepté ; sinon le compte (après le patch) doit être `own` et séparé, et `isAccountOffered(await loadAccounts(), { list: 'holdingAccount', accountId, currency, selectedId }, holdingAccountId)` vrai (le compte lui-même est donc refusé en 400, jamais laissé au 23514 du CHECK) ; sinon 400 `{ rule: 'this holding account cannot be chosen' }`.
3. `update-asset.use-case.ts` (`:35-104`) : `#read` aussi quand `dto.holdingAccountId !== undefined` ; contrôle seulement si la valeur diffère de celle enregistrée, avec `accountId: stored.id`, `currency` et `direction` de `stored`, `selectedId: stored.holdingAccountId`, `separatedFromBudget: dto.separatedFromBudget ?? stored.separatedFromBudget` ; aucune invalidation ni recalcul pour ce champ seul.
4. Specs unitaires : `side-accounts.spec.ts` (chaque refus, `null`, valeur inchangée), `update-asset.use-case.spec.ts` (lecture déclenchée, aucun recalcul), `supabase-asset.repository.spec.ts` (colonne lue et écrite).
5. `src/modules/asset/holding-account.integration.spec.ts` (modèle `account-side-change.integration.spec.ts`) : chaque ligne API de la Test Scope contre la base locale.

### `3)` La route des mois précédents

> La comparaison peut lire, pour chaque compte séparé, ce qui reste à pointer des mois d'avant.

1. `budget-repository.port.ts` : `fetchSeparatedMovements(budgetIds, separatedIds)` qui rend prévisions et réels déchiffrés de ces budgets dont le compte est séparé, plus les réels rattachés à ces prévisions ; implémentation dans `supabase-budget.repository.ts` avec le déchiffrement de `fetchBudgetData` (`:348-400`) ; chaque mock typé `BudgetRepositoryPort` qui ne compile plus reçoit la méthode (`bun run type-check:full` les liste).
2. `separated-sections.ts` : fonction pure `earlierSeparatedMonths(budgets, budgetLines, transactions, accounts, before: { month, year })` : mois strictement avant, du plus récent au plus ancien, sections par `separatedSections` réduites aux prévisions non pointées ou qui ont un réel non pointé, à tous les réels de ces prévisions et aux réels libres non pointés ; comptes et mois vides retirés. Spec dans `separated-sections.spec.ts`.
3. `list-earlier-separated-movements.use-case.ts` : `validateBudgetExists` (404 sinon), `fetchAllBudgetsForRollover`, `fetchSideAccounts`, rien sans compte séparé, puis `fetchSeparatedMovements` et la fonction pure ; aucun cache. Spec unitaire.
4. `budget.controller.ts` : `@Get(':id/earlier-separated-movements')` à côté de `@Get(':id/details')` (`:281`), réponse `earlierSeparatedMovementsResponseSchema` ; `budget.mapper.ts` : `toEarlierSeparatedMonthsApi` qui réutilise `toSeparatedAccountsApi` (`:132-139`) ; `budget-swagger.dto.ts` : `EarlierSeparatedMovementsResponseDto extends createZodDto(…)` ; `budget.module.ts` enregistre le use case ; `budget-deletion.http.spec.ts` (`:85-97`, dépendances du contrôleur listées à la main) reçoit `{ provide: ListEarlierSeparatedMovementsUseCase, useValue: … }`.
5. `src/modules/budget/earlier-separated-movements.integration.spec.ts` (modèle `separated-accounts.integration.spec.ts`) : chaque ligne de la Test Scope de la route, et le pointage d'un mouvement puis d'une prévision d'octobre par les routes existantes.

### `4)` Les docs

> Les règles écrites disent ce que fait le code.

1. `docs/BUSINESS_RULES.md` : lignes 22, 23, 24, 61, 75, 76, 87 et la puce nouvelle après 69, textes de `planner-notes.md` « `docs/BUSINESS_RULES.md` updates » ; la ligne 72 vient en phase 7.
2. `docs/VERSIONING.md:140` : une ligne sur « Modifier » des apps installées qui enregistre le solde tapé entier d'un compte porteur.

### `5)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois.

1. Casser une fois puis rétablir : la clé composite (clé simple sur `id`) ; `ON DELETE SET NULL` ; chaque trigger (retiré) ; le contrôle de liste de `assertHoldingAccount` ; la condition « après le patch séparé » ; le filtre « strictement avant » de `earlierSeparatedMonths` ; le filtre des pointés ; le 404.
2. `cd backend-nest && bun run type-check:full && bun test src/common/utils src/modules/asset src/modules/budget` ; `SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` ; boucle `psql` de `supabase/tests/README.md` ; `bun run lint:arch` ; à la racine du dépôt (le script lit `backend-nest/supabase/migrations/` depuis le dossier courant et ne voit rien ailleurs), `node .github/scripts/check-migration-contract.cjs origin/main HEAD`, qui doit compter la migration nouvelle.
3. Commit `PUL-391 feat(backend): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Après le reset, `database.types.ts` porte `holding_account_id` sans autre différence ; `holding_account.sql` passe : lien d'un autre utilisateur 23503, vers lui-même 23514, porteur supprimé → `null`, Compte pro passé séparé → Chantier Dupont sans porteur, Chantier Dupont revenu dans le budget → lien vidé et toujours vide une fois re-séparé, archivage → gardé, seed → aucun lien. |
| 2    | `PATCH` de Chantier Dupont avec Compte pro rend 200 et `holdingAccountId` ; avec Revolut séparé, Carte, Livret EUR, Chantier Dupont lui-même, ou sur Compte pro (du côté budget) rend 400 sans rien écrire ; `null` rend 200 ; un renommage garde un lien vers un porteur archivé. |
| 3    | En novembre, la route rend octobre avec « Carreleur » 3 000 sur Chantier Dupont, jamais novembre ni décembre, rien de pointé ni du côté budget ; après le pointage de « Carreleur » puis de « Peintre », Chantier Dupont vaut 17 000 puis 16 000 et octobre disparaît ; un budget d'un autre utilisateur rend 404. |
| 4    | `BUSINESS_RULES.md` et `VERSIONING.md` portent les textes prévus. |
| 5    | Chaque cassure fait échouer au moins un test ; les commandes listées sont vertes. |
