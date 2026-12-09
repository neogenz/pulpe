---
status: pending
---

# Instruction: Phase 2 — Backend & Supabase : `transaction.asset_id`, triggers et RPCs, cas d'usage, tests SQL et documentation

## Architecture projection

```txt
.
├── docs/
│   └── BUSINESS_RULES.md ✏️
└── backend-nest/
    ├── supabase/
    │   ├── migrations/
    │   │   └── 20261208120000_transaction_asset_link.sql ✅
    │   └── tests/
    │       ├── README.md ✏️
    │       └── transaction_asset_link.sql ✅
    └── src/
        ├── types/
        │   └── database.types.ts ✏️
        ├── common/
        │   └── utils/
        │       └── transaction-api.mapper.ts ✏️
        └── modules/
            ├── transaction/
            │   ├── domain/
            │   │   └── transaction.entity.ts ✏️
            │   ├── application/
            │   │   ├── create-transaction.use-case.ts ✏️
            │   │   ├── create-transaction.use-case.spec.ts ✏️
            │   │   ├── update-transaction.use-case.ts ✏️
            │   │   ├── update-transaction.use-case.spec.ts ✏️
            │   │   ├── spread-transaction-from-txn.use-case.ts ✏️
            │   │   └── spread-transaction-from-txn.use-case.spec.ts ✏️
            │   └── infrastructure/
            │       └── persistence/
            │           ├── supabase-transaction.repository.ts ✏️
            │           └── supabase-transaction.repository.spec.ts ✏️
            ├── budget/
            │   ├── domain/
            │   │   └── budget.entity.ts ✏️
            │   └── infrastructure/
            │       └── persistence/
            │           ├── supabase-budget.repository.ts ✏️
            │           └── supabase-budget.repository.spec.ts ✏️
            └── asset/
                ├── domain/
                │   ├── asset.entity.ts ✏️
                │   └── asset.formulas.spec.ts ✏️
                └── infrastructure/
                    └── persistence/
                        ├── supabase-asset.repository.ts ✏️
                        └── supabase-asset.repository.spec.ts ✏️
```

## Test Scope

| Scenario | Action | Observable outcome | Actor |
| -------- | ------ | ------------------ | ----- |
| Setup | `cd backend-nest && bun run supabase:reset && bun run generate-types:local` avec un utilisateur possédant Compte courant (budget), 3ème pilier (séparé), Crédit (owe) et un budget mensuel | migration appliquée, seed réchiffré, `database.types.ts` à jour | cli |
| Happy path | `POST /v1/transactions` (libre, `saving`, 4 500 CHF, `accountId: Compte courant`, `assetId: 3ème pilier`, `checkedAt: now`) puis `GET /v1/budgets/:id/details`, `GET /v1/assets` et `GET /v1/assets/:id/history` | la transaction retourne `assetId: 3ème pilier` dans `POST` et dans `GET /budgets/:id/details` ; le disponible baisse de 4 500 ; Compte courant baisse de 4 500 ; 3ème pilier monte de 4 500 et liste le mouvement dans son historique | api |
| Happy path | `POST /v1/transactions` (libre, `income`, 2 000 CHF, `accountId: Compte courant`, `assetId: 3ème pilier`, `checkedAt: now` — virement `Séparé → Budget`) puis `PATCH /v1/transactions/:id` modifiant ou effaçant `assetId` (avec ou sans `tagIds`) | création acceptée (disponible +2 000, Compte courant +2 000, 3ème pilier −2 000) ; modification/effacement de `assetId` persisté même lors d'une écriture via `update_transaction_with_tags` | api |
| Happy path | `POST /v1/transactions` (libre, `saving`, 500 CHF, `accountId: null`, `assetId: 3ème pilier`, non pointée puis pointée) | avant pointage : `monthEndProjection` de 3ème pilier inclut +500 ; après pointage : `list_asset_movements_for` et `GET /v1/assets` incluent +500 même sans `account_id` | api |
| Edge case | `POST /v1/transactions` libre avec `assetId = defaultAccountId` et `accountId` omis | `accountIdForCreate` laisse `accountId = null` (pas de collision `transaction_account_not_asset`) | api |
| Edge case | `POST /v1/transactions` rattachée à une prévision (`budgetLineId != null`) avec `assetId` envoyé ; ou `PATCH` d'une transaction rattachée | `assetId` forcé/ignoré à `null` ; contrainte DB `CHECK (budget_line_id IS NULL OR asset_id IS NULL)` garantit l'invariant | api |
| Edge case | Suppression d'une prévision ayant `account_id` et `asset_id` avec une transaction rattachée ; puis lissage (`spread`) d'une transaction libre ayant `asset_id` | la transaction libérée hérite de `account_id` et `asset_id` ; le lissage propage `asset_id` aux prévisions créées ; le report (`postpone`) conserve `asset_id` | api |
| Edge case | Garde DB et API : `asset_id` d'un autre utilisateur (404), `saving`/`income` sur une dette `owe` (400), `account_id = asset_id` (400), compte d'en face non proposé par `counterpartChoices` (400) | chaque écriture invalide est refusée proprement par l'API et le trigger SQL | api |
| Teardown | Transactions SQL `BEGIN; ... ROLLBACK;` dans `transaction_asset_link.sql` et nettoyage des specs d'intégration | base locale revenue à l'état initial | cli |

## Tasks to do

### `1)` Créer la migration Supabase `transaction.asset_id` et régénérer `database.types.ts`

> La table `public.transaction`, ses contraintes, ses triggers et les RPCs de lecture/écriture gèrent `asset_id` sans casser `v0.67.0`.

1. Créer `backend-nest/supabase/migrations/20261208120000_transaction_asset_link.sql` en entête `-- pulpe:migration-phase contract` / `-- pulpe:safe-after v0.67.0` :
   - `ALTER TABLE public.transaction` : ajouter `asset_id uuid REFERENCES public.asset (id) ON DELETE SET NULL`, `ADD CONSTRAINT transaction_account_not_asset CHECK (account_id <> asset_id)`, `ADD CONSTRAINT transaction_allocated_no_asset CHECK (budget_line_id IS NULL OR asset_id IS NULL)` et `ADD CONSTRAINT transaction_withdrawal_no_asset CHECK (source_savings_goal_id IS NULL OR asset_id IS NULL)` ; créer l'index partiel `idx_transaction_asset_id ON public.transaction (asset_id) WHERE asset_id IS NOT NULL`.
   - `CREATE OR REPLACE FUNCTION public.enforce_asset_line_link()` : accepter `TG_TABLE_NAME IN ('budget_line', 'transaction')` et attacher `CREATE TRIGGER enforce_transaction_asset_link BEFORE INSERT OR UPDATE OF asset_id, kind, budget_id ON public.transaction FOR EACH ROW EXECUTE FUNCTION public.enforce_asset_line_link()`.
   - `CREATE OR REPLACE FUNCTION public.carry_account_to_freed_transactions()` puis `DROP TRIGGER IF EXISTS carry_account_to_freed_transactions ON public.budget_line` + `CREATE TRIGGER carry_account_to_freed_transactions BEFORE DELETE ON public.budget_line FOR EACH ROW WHEN (OLD.account_id IS NOT NULL OR OLD.asset_id IS NOT NULL) EXECUTE FUNCTION public.carry_account_to_freed_transactions()` : copier `OLD.account_id` et `OLD.asset_id` (chacun vérifié côté propriétaire) sur les transactions libérées en mettant `budget_line_id = NULL, account_id = ..., asset_id = ...` dans le même `UPDATE` pour respecter `transaction_allocated_no_asset`.
   - `CREATE OR REPLACE FUNCTION public.update_transaction_with_tags(...)` : ajouter `asset_id = patched_row.asset_id` dans le `UPDATE public.transaction`.
   - `CREATE OR REPLACE FUNCTION public.list_asset_movements_for(p_since timestamptz, p_asset_id uuid DEFAULT NULL)` : dans la branche `'free'`, sélectionner `t.account_id, t.asset_id` avec `(t.account_id IS NOT NULL OR t.asset_id IS NOT NULL)` et `(p_asset_id IS NULL OR t.account_id = p_asset_id OR t.asset_id = p_asset_id)`.
2. Exécuter `cd backend-nest && bun run supabase:reset && bun run generate-types:local && bun run format` pour régénérer `backend-nest/src/types/database.types.ts` sans édition manuelle.

### `2)` Mettre à jour le module `transaction`, le mapper API et le module `budget`

> Création, édition (y compris `Tiré de` éditable sur un revenu libre déjà lié), report et lissage transportent et valident `assetId`.

1. Ajouter `assetId` dans `backend-nest/src/common/utils/transaction-api.mapper.ts`, `backend-nest/src/modules/transaction/domain/transaction.entity.ts` (`Transaction`, `SpreadSourceTransaction`, `TransactionMutationContext`, `TransactionCreateInput`, `TransactionUpdatePatch`), `backend-nest/src/modules/budget/domain/budget.entity.ts` (`TransactionDecrypted`) et `backend-nest/src/modules/budget/infrastructure/persistence/supabase-budget.repository.ts` (`toTransactionDecrypted`).
2. Dans `backend-nest/src/modules/transaction/application/create-transaction.use-case.ts` : pour une transaction libre, résoudre `accountId` via `accountIdForCreate(withRate.accountId, withRate.assetId, () => this.userRepo.findDefaultAccountId())`, valider `assetId` via `assertCounterpartChoice(...)`, et refuser `sourceSavingsGoalId` + `assetId` ; pour une transaction allouée, forcer `assetId: null`.
3. Dans `backend-nest/src/modules/transaction/application/update-transaction.use-case.ts` : sur une transaction libre ordinaire, calculer le patch `assetId` (en autorisant la modification ou l'effacement de `assetId` sur un `income` déjà lié — ne pas le figer comme une prévision — tout en effaçant `assetId` lors d'un changement de nature vers/depuis `income` si non fourni), valider via `assertCounterpartChoice(...)` ; sur une transaction allouée (`budgetLineId != null`), ignorer `assetId` ; sur un retrait d'objectif (`sourceSavingsGoalId != null`), refuser (400) tout `assetId` non nul et ne jamais inclure `assetId` dans le patch transmis à `repo.updateWithdrawal` (pour respecter `updateSavingsGoalWithdrawalPayloadSchema.strict()`).
4. Dans `backend-nest/src/modules/transaction/application/spread-transaction-from-txn.use-case.ts`, propager `assetId: source.assetId` dans `fanOutStrict(...)`.
5. Dans `backend-nest/src/modules/transaction/infrastructure/persistence/supabase-transaction.repository.ts`, mapper `asset_id` dans `toEntity`, `findSpreadSource`, `findMutationContext`, `toInsertRow`, `buildScalarUpdates`, et basculer `throwIfAccountLinkRefused` vers `throwIfAssetLinkRefused` dans `insert`, `update` et `withdrawalRpcError`.

### `3)` Mettre à jour le module `asset` (valeur, historique, projection de fin de mois)

> Un mouvement libre lié par `asset_id` (avec ou sans `account_id`) bouge le compte dans `GET /v1/assets`, son historique et sa projection de fin de mois.

1. Dans `backend-nest/src/modules/asset/domain/asset.entity.ts`, élargir `MonthFreeMovement.accountId` à `string | null` et ajouter `assetId: string | null`.
2. Dans `backend-nest/src/modules/asset/infrastructure/persistence/supabase-asset.repository.ts` :
   - `findMovementsSince` : conserver les lignes `'free'` dès que `row.account_id || row.asset_id` est présent, et renvoyer `accountId: row.account_id, assetId: row.asset_id`.
   - `findMonthMovements` : sélectionner `account_id, asset_id`, filtrer par `.or(\`account_id.eq.${assetId},asset_id.eq.${assetId}\`)` et mapper les deux colonnes réelles.

### `4)` Écrire les tests SQL/unitaires/intégration et mettre à jour `docs/BUSINESS_RULES.md`

> Les invariants SQL, cas d'usage et règles documentées sont tous couverts et vérifiés.

1. Créer `backend-nest/supabase/tests/transaction_asset_link.sql` (couvrant `CHECK` `account_id <> asset_id`, `CHECK` alloué sans `asset_id`, `enforce_transaction_asset_link` owner + `owe` expense-only, `carry_account_to_freed_transactions` copiant `account_id` + `asset_id`, `update_transaction_with_tags` écrivant `asset_id`, `list_asset_movements_for` sur mouvement libre `asset_id` seul et double lien) et documenter la suite dans `backend-nest/supabase/tests/README.md`.
2. Étendre les specs unitaires `create-transaction.use-case.spec.ts`, `update-transaction.use-case.spec.ts`, `spread-transaction-from-txn.use-case.spec.ts`, `supabase-transaction.repository.spec.ts`, `supabase-budget.repository.spec.ts`, `asset.formulas.spec.ts` et `supabase-asset.repository.spec.ts`.
3. Mettre à jour `docs/BUSINESS_RULES.md` (lignes 72–73, 82–83, 85–86, 88, 92, 97, 100) pour documenter les virements `Budget ↔ Séparé` comme transactions pointées et `asset_id` sur les mouvements libres.
4. Exécuter `cd backend-nest && bun test`, la boucle `psql` sur `supabase/tests/*.sql`, `bun run test:integration`, et `pnpm test:migration-contract` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `bun run supabase:reset`, `bun run generate-types:local` et `pnpm test:migration-contract` réussissent ; `database.types.ts` expose `asset_id` sur `transaction` et `list_asset_movements_for` conserve sa signature exacte. |
| 2 | `POST /v1/transactions` et `GET /v1/budgets/:id/details` persistent et renvoient `assetId` ; un mouvement alloué force `assetId: null` ; un défaut égal à `assetId` laisse `accountId: null` ; `PATCH` met à jour ou efface `assetId` (y compris sur un revenu libre déjà lié et lors d'une mise à jour de tags) ; `spread` propage `assetId`. |
| 3 | Un mouvement libre lié par `assetId` seul (`accountId: null`) ou par les deux comptes met à jour la valeur (`GET /v1/assets`), l'historique (`GET /v1/assets/:id/history`) et `monthEndProjection` conformément à `linkSign`. |
| 4 | `transaction_asset_link.sql`, tous les tests unitaires/intégration `backend-nest` et la revue de cohérence de `docs/BUSINESS_RULES.md` passent au vert. |
