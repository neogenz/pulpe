---
status: pending
---

# Instruction: Couche B : base (table chiffrée, création financée, rekey v5, suites SQL), modèle par défaut

## Architecture projection

```txt
.
└── backend-nest/
    ├── supabase/
    │   ├── migrations/20261202140000_asset_transfers.sql ✅
    │   └── tests/
    │       ├── asset_transfer_tenant_integrity.sql ✅
    │       ├── rekey_asset_transfer_rolling_deploy.sql ✅
    │       ├── separated_account.sql ✏️
    │       └── README.md ✏️
    └── src/types/database.types.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | migration appliquée à la base locale partagée par `psql -v ON_ERROR_STOP=1 --single-transaction -q -f supabase/migrations/20261202140000_asset_transfers.sql` dans `backend-nest/` (variables `PG*` de `supabase/tests/README.md`), une seule fois (`SELECT to_regclass('public.asset_transfer')` dit si c'est déjà fait), comme PUL-392 ; jamais `bun run supabase:reset` sauf si `psql` ne peut pas l'appliquer, et alors la phase s'arrête et demande d'abord au conducteur | migration appliquée sans erreur, `asset_transfer` présente | system |
| Happy path | `asset_transfer_tenant_integrity.sql` : le propriétaire insère, lit, modifie et supprime un virement entre ses deux comptes | lignes visibles du seul propriétaire, `ASSERTIONS PASSED` | system |
| Happy path | `separated_account.sql` : la création avec `p_funded_from_asset_id` et `p_funded_amount` | un compte, une saisie et un virement `is_creation`, saisie et virement au même instant | system |
| Happy path | `rekey_asset_transfer_rolling_deploy.sql` : v5 avec le bon payload | montants des virements et `key_check` réécrits, `key_check` en dernier | system |
| Edge case  | Compte d'un autre utilisateur en « De » ou « Vers », même compte deux fois, montant vide, `anon` | refus par la clé étrangère composite, le CHECK, le CHECK du montant, aucun privilège | system |
| Edge case  | Supprimer un des deux comptes, puis l'autre ; supprimer l'utilisateur | colonne remise à `NULL` et ligne gardée, puis deux `NULL` ; ligne emportée | system |
| Edge case  | Création financée dont l'insert du virement échoue (compte d'origine d'un autre utilisateur), ou avec un seul des deux paramètres | rien d'écrit (ni compte ni saisie), erreur `22023` pour le paramètre seul | system |
| Edge case  | Les six arguments nommés de l'API `v0.67.0` et les sept de la branche | créent encore un compte sans virement | system |
| Edge case  | v1 à v4 pour un utilisateur qui a un virement (donc des saisies) ; v5 avec un virement manquant ou un id forgé | v1 et v2 lèvent `asset snapshot requires v3`, v3 et v4 `asset transfers require v5`, aucun chiffré ni `key_check` touché ; v5 lève, rien d'écrit | system |
| Edge case  | v1 à v4 pour un utilisateur sans virement ; suite `security_definer_function_privileges.sql` | rekey comme avant ; toujours 5 définisseurs ouverts à `authenticated` | system |
| Teardown   | Chaque script dans `BEGIN; … ROLLBACK;` | base inchangée | system |

## Tasks to do

### `1)` La table des virements (CA2, CA6, CA11)

> Un virement est une ligne à moi, chiffrée, reliée à deux de mes comptes, qui survit à la suppression d'un d'eux.

La migration se met au point dans `BEGIN; \i supabase/migrations/20261202140000_asset_transfers.sql; ROLLBACK;` puis s'applique pour de bon une seule fois par `psql -f` (Setup) ; jamais de `bun run supabase:reset` sans l'accord du conducteur.

1. `20261202140000_asset_transfers.sql`, en-têtes `-- pulpe:migration-phase contract` et `-- pulpe:safe-after v0.67.0`, commentaire de tête qui dit pourquoi contract (droits révoqués, `DROP FUNCTION`, `GRANT EXECUTE`) et que `v0.67.0` n'écrit jamais la table et appelle v4.
2. `CREATE TABLE public.asset_transfer` exactement comme `planner-notes.md` « Database », trois index, RLS, quatre politiques `TO authenticated` sur `(SELECT auth.uid()) = user_id`, `REVOKE ALL … FROM anon, authenticated`, `GRANT SELECT, INSERT, UPDATE, DELETE … TO authenticated` (modèle : `20261103120000_create_net_worth_tables.sql`, `20261121120000_create_user_reconciliation.sql:16-49`).
3. Commentaire d'une ligne sur `amount` : chiffré par `ENCRYPTION_PORT`, jamais vide, sinon le rekey bloque tout changement de PIN.

### `2)` La création financée en une transaction (CA11, CA12)

> Le compte, sa saisie de départ et sa ligne de création naissent ensemble, au même instant, ou rien.

1. `DROP FUNCTION public.create_asset_with_first_snapshot(uuid, text, text, text, boolean, text, boolean)` puis `CREATE FUNCTION` avec `p_funded_from_asset_id uuid DEFAULT NULL, p_funded_amount text DEFAULT NULL` en fin de liste ; corps de `20261201120000_separate_account_from_budget.sql:32-63` plus le contrôle « les deux ou aucun » et l'insert de la ligne `is_creation` avec `now()` (`planner-notes.md`).
2. `GRANT EXECUTE … (uuid, text, text, text, boolean, text, boolean, uuid, text) TO authenticated`.
3. `separated_account.sql` : le contrôle de droits (`:218-225`) passe sur la signature à neuf paramètres (l'ancienne n'existe plus après le `DROP`) ; la création financée (compte, saisie de valeur chiffrée factice, virement `is_creation` au `recorded_at` de la saisie), l'échec qui ne laisse rien, le paramètre seul refusé, les six arguments de `v0.67.0` et les sept de la branche.

### `3)` Le rekey v5 et les anciennes signatures qui refusent

> Changer de PIN re-chiffre aussi les virements, et un pod d'avant ne laisse jamais un virement sous l'ancienne clé.

1. `CREATE FUNCTION public.rekey_user_encrypted_data_with_asset_transfers(…)` : corps de v4 (`20261121120000_create_user_reconciliation.sql:59-176`), verrou `asset_transfer` après `user_reconciliation`, comptage sous verrou, mise à jour et contrôle du nombre de lignes, `key_check` en dernier ; propriétaire `postgres`, `REVOKE ALL … FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE … TO service_role`.
2. `CREATE OR REPLACE` de v4 (`rekey_user_encrypted_data_with_starting_amount`, même signature) : les quatre verrous, refus `rekey: asset transfers require v5` (`P0001`) si l'utilisateur a un virement, puis `PERFORM` de v5 avec `'[]'::jsonb` ; v1 à v3 ne changent pas et refusent par v4.
3. `rekey_asset_transfer_rolling_deploy.sql` (modèle `rekey_user_reconciliation_rolling_deploy.sql`) : cas de l'Edge case et du Happy path ci-dessus.

### `4)` Suite d'intégrité et types

> Les règles d'accès de la table sont prouvées et les types de l'API la connaissent.

1. `asset_transfer_tenant_integrity.sql` (modèle `asset_tables_tenant_integrity.sql`) : cas d'accès, de clés étrangères, de CHECK, de suppression et d'`anon` du Test Scope.
2. `README.md` : lignes des deux suites nouvelles, ligne `separated_account.sql` complétée (création financée).
3. `database.types.ts` écrit à la main, comme PUL-389 à PUL-392 (aucune commande `generate-types:local` ni `supabase gen types`) : `asset_transfer` (`Row`, `Insert`, `Update`, `Relationships` des deux clés étrangères) sur le modèle d'`asset_snapshot`, les deux arguments facultatifs de `create_asset_with_first_snapshot`, `rekey_user_encrypted_data_with_asset_transfers` sur le modèle de v4 ; puis `bun run format` et `bun run type-check:full` dans `backend-nest/`.

### `5)` Preuves de la couche

> La migration passe le contrôle de phase et chaque suite SQL est verte. Dans chaque tâche de la phase, les specs s'écrivent avant le code et se voient d'abord rouges ; la cassure puis le rétablissement prouvent en plus les assertions qui touchent du code existant.

1. `node .github/scripts/check-migration-contract.cjs origin/main HEAD` à la racine : la migration est acceptée comme contract.
2. Boucle `psql` de `backend-nest/supabase/tests/README.md` sur tout le dossier : chaque script imprime `ASSERTIONS PASSED`.
3. Casser une fois puis rétablir, chaque fois dans une transaction jetable (`BEGIN;` puis la version cassée par `CREATE OR REPLACE` ou `ALTER TABLE … DROP CONSTRAINT`, puis `\i` de la suite, puis `ROLLBACK;`), jamais en réappliquant la migration : retirer le refus de v4 (la suite rolling deploy échoue) ; retirer le comptage sous verrou de v5 ; retirer la clé étrangère composite de « Vers » (la suite d'intégrité échoue) ; dater le virement de création `clock_timestamp()` (la suite de création échoue).

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Le propriétaire écrit et lit ses virements, un autre utilisateur ne voit ni ne touche rien, un compte d'un autre est refusé, `anon` n'a aucun privilège, supprimer un compte garde la ligne avec `NULL` de son côté, supprimer l'utilisateur emporte ses lignes. |
| 2    | La création financée écrit un compte, une saisie et un virement de création au même instant dans une transaction ; un échec n'écrit rien ; les six arguments de `v0.67.0` et les sept de la branche créent encore un compte ; le contrôle de droits vise la nouvelle signature. |
| 3    | v1 à v4 refusent sans rien écrire pour qui a un virement (v1 et v2 par leur contrôle des saisies, v3 et v4 par celui des virements) et re-chiffrent comme avant les autres ; v5 refuse un payload incomplet ou forgé et réécrit montants et `key_check`, `key_check` en dernier. |
| 4    | `asset_transfer_tenant_integrity.sql` passe ; le README liste les deux suites ; `database.types.ts`, écrit à la main, connaît la table, v5 et les deux paramètres, et `bun run type-check:full` passe. |
| 5    | Le contrôle de phase accepte la migration ; toutes les suites SQL impriment `ASSERTIONS PASSED`, `security_definer_function_privileges.sql` compris ; chaque cassure listée fait échouer sa suite. |
