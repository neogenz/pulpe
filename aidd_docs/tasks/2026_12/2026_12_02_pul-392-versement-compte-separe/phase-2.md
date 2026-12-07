---
status: pending
---

# Instruction: Couche B : base (trigger `enforce_asset_line_link`, suite SQL)

## Architecture projection

```txt
.
└── backend-nest/supabase/
    ├── migrations/
    │   └── 20261202130000_expense_paid_into_own_account.sql ✅
    └── tests/
        ├── asset_prevision_link_guard.sql ✏️
        └── README.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `cd backend-nest && bun run supabase:reset` (Supabase local lancé depuis le dépôt principal ; la base est partagée par tous les worktrees, `config.toml:5` `project_id = "backend-nest"`, donc la remise à zéro attend l'accord de la session parente) | toutes les migrations appliquées, la nouvelle comprise | system |
| Happy path | `INSERT` d'une `template_line` puis d'une `budget_line` Dépense avec `asset_id` = Livret (own) | acceptés | system |
| Happy path | `UPDATE … SET kind = 'expense'` d'une ligne Épargne liée à Livret, sur `template_line` et `budget_line` | acceptés, lien gardé | system |
| Happy path | `create_budget_from_template` d'un modèle qui porte une Dépense en face d'un `own` (CA5, CA14) | la prévision copiée garde `asset_id` et `account_id` | system |
| Edge case  | Épargne ou Revenu en face d'une dette (`INSERT` et changement de nature) | refusés, `Asset direction does not match the line kind` | system |
| Edge case  | `asset_id` d'un autre utilisateur | refusé, `Asset access denied` | system |
| Edge case  | Droits de la fonction après `CREATE OR REPLACE` | toujours `SECURITY DEFINER`, `search_path` vide, injoignable depuis les rôles de l'API (assertions existantes) | system |
| Teardown   | Suite en `BEGIN … ROLLBACK` | base inchangée | system |

## Tasks to do

### `1)` Le trigger ne vérifie que ce qui ne dépend pas du côté (CA4, CA5, CA14)

> Une Dépense peut porter un compte « ce que j'ai » en face ; une dette ne se lie qu'à une Dépense.

1. `20261202130000_expense_paid_into_own_account.sql`, en-tête `-- pulpe:migration-phase expand`.
2. `CREATE OR REPLACE FUNCTION public.enforce_asset_line_link()` : corps recopié de `20261103130000_link_prevision_to_asset.sql:43-93`, mêmes `SECURITY DEFINER` et `SET search_path TO ''` ; seule la vérification de sens (`:83-89`) devient `IF v_direction = 'owe' AND NEW.kind <> 'expense'::public.transaction_kind THEN RAISE EXCEPTION 'Asset direction does not match the line kind' USING ERRCODE = 'P0001';`, commentaire « Only an expense links to a debt; any kind links to an asset I own. ».
3. Ni `ALTER FUNCTION`, ni `REVOKE`, ni trigger recréé : `CREATE OR REPLACE` garde le propriétaire et les droits, et les triggers `enforce_budget_line_asset_link` / `enforce_template_line_asset_link` appellent la même fonction. Aucun mot `EXECUTE` dans le fichier, commentaires compris.

### `2)` La suite SQL suit la règle

> `asset_prevision_link_guard.sql` prouve la nouvelle règle et garde les refus qui restent.

1. Retourner en acceptation les refus d'une Dépense en face d'un `own` :
   - `INSERT` de `template_line` sur Livret (`:127-130`) ;
   - changement de nature Épargne → Dépense de la ligne de modèle liée à Livret (`:150-152`), puis adapter la ligne qui suit (`:153`) à l'état obtenu ;
   - `INSERT` de `budget_line` sur Livret (`:186-189`) ;
   - changement de nature → Dépense de la prévision liée (`:197-199`) ;
   - changement de nature → Dépense par `update_budget_line_with_tags` sur la prévision liée au compte `own` (`:424-428`).
   - Suivre l'effet de ces acceptations : le nombre de lignes du modèle de garde passe de 3 à 4 (`:141-145`) ; les commentaires `:112`, `:147` et `:424` disent la règle nouvelle.
2. Garder les refus d'une Épargne et d'un Revenu en face d'une dette (`:119-126`, `:182-185`, `apply_template_line_operations` à `:329-337`) et d'un élément d'un autre utilisateur.
3. Ajouter, sur un modèle et un budget à eux (sinon les comptes de `:225-229`, `:245-249`, `:271-276` et `:338-341` bougent) : `create_budget_from_template` d'un modèle avec une Dépense « Versée sur » un `own` séparé et un « Compte » du budget ; la prévision créée porte le même `asset_id` et le même `account_id`.
4. `backend-nest/supabase/tests/README.md:47` : la ligne de `asset_prevision_link_guard.sql` dit « an expense on an own asset accepted, a saving or income on a debt refused ».

### `3)` Preuves de la couche

> La règle a vu son test rouge une fois, et la migration passe le contrat.

1. Casser une fois puis rétablir : remettre l'ancienne condition de sens (les acceptations échouent), puis retirer la condition (les refus sur une dette échouent).
2. Avec l'accord de la session parente (base partagée), `cd backend-nest && bun run supabase:reset`, puis la boucle `psql` de `supabase/tests/README.md` (`PGHOST=127.0.0.1 PGPORT=54322 …`, `ON_ERROR_STOP=1`) sur tous les scripts.
3. `node .github/scripts/check-migration-contract.cjs origin/main HEAD`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Une Dépense en face de Livret s'écrit sur `budget_line` et `template_line` ; une Épargne ou un Revenu en face d'une dette reste refusé avec le même message ; la fonction garde ses droits. |
| 2    | `asset_prevision_link_guard.sql` imprime `ASSERTIONS PASSED` avec les cas retournés et le cas de copie ; le README décrit la règle nouvelle. |
| 3    | Chaque cassure fait échouer la suite ; toutes les suites SQL et `check-migration-contract.cjs` sont verts. |
