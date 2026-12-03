---
status: pending
---

# Instruction: PUL-393 backend-nest : fonction de création à onze arguments (compte porteur, budget de la Dépense), réponse B obligatoire, docs

## Architecture projection

```txt
.
├── docs/BUSINESS_RULES.md ✏️
└── backend-nest/
    ├── supabase/
    │   ├── migrations/20261203130000_fund_separated_account_from_budget.sql ✅
    │   └── tests/
    │       ├── README.md ✏️
    │       ├── separated_account.sql ✏️
    │       └── funded_from_budget.sql ✅
    └── src/
        ├── types/database.types.ts ✏️
        └── modules/asset/
            ├── funded-from-budget.integration.spec.ts ✅
            ├── asset-transfer.integration.spec.ts ✏️
            ├── comparison-without-separated.integration.spec.ts ✏️
            ├── domain/
            │   ├── asset.entity.ts ✏️
            │   └── ports/asset-repository.port.ts ✏️
            ├── application/
            │   ├── create-asset.use-case.ts ✏️
            │   └── create-asset.use-case.spec.ts ✏️
            └── infrastructure/persistence/
                ├── supabase-asset.repository.ts ✏️
                └── supabase-asset.repository.spec.ts ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Migration essayée dans `BEGIN; \i …; ROLLBACK;`, puis `bun run supabase:reset`, `bun run generate-types:local`, `bun run format` dans `backend-nest/` ; utilisateur CHF, budget de novembre, Salaire 5 000 pointé, Prime 1 000 non pointée, puis Compte courant (budget, suivi) saisi à 5 000 ; Compte pro (budget) à 5 000 | disponible 6 000, solde pointé 5 000, `database.types.ts` avec les deux arguments nouveaux | system |
| Happy path | `POST /v1/assets` Chantier Dupont, séparé, `own`, 20 000, non financé, `holdingAccountId` Compte pro (Maya) | 201 ; `holdingAccountId` Compte pro dans la réponse et dans `GET /v1/assets` ; Chantier Dupont 20 000 ; Compte pro reste 5 000 ; disponible reste 6 000 | api |
| Happy path | `POST /v1/assets` Chantier Martin, séparé, 3 000, `fundedFromAssetId` Compte courant, `fundedFromBudget: true`, `holdingAccountId` Compte courant | 201 ; Dépense « Chantier Martin » 3 000 pointée, `one_off`, `accountId` Compte courant, `assetId` Chantier Martin, dans novembre ; aucune ligne « Création de … » ; Compte courant 2 000, Chantier Martin 3 000 ; disponible 3 000, solde pointé 2 000 ; `holdingAccountId` Compte courant | api |
| Happy path | Même création avec `fundedFromBudget: false` | PUL-393 CA11 inchangé (ligne « Création de Chantier Martin », Compte courant 2 000, disponible 6 000) plus `holdingAccountId` Compte courant | api |
| Happy path | Historique de Chantier Martin après « Oui » | saisie de départ 0 puis la Dépense +3 000 | api |
| Edge case  | Création financée « Oui » avec `holdingAccountId` Compte pro, puis sans `holdingAccountId` | lien sur Compte pro (jamais déduit du compte d'origine) ; aucun lien | api |
| Edge case  | Dépense passée à 3 500 ; supprimée | Compte courant 1 500, Chantier Martin 3 500, disponible 2 500 ; Compte courant 5 000, Chantier Martin 0, disponible 6 000 | api |
| Edge case  | Création financée en CHF sans `fundedFromBudget` ; `fundedFromBudget` sans `fundedFromAssetId` ; `fundedFromBudget` sur un compte en EUR ; aucun budget pour le mois en cours | 400 `ERR_BUSINESS_RULE_VIOLATION`, rien de créé | api |
| Edge case  | `holdingAccountId` sur un compte du budget, une dette séparée, vers une dette, un compte séparé, Livret EUR, un compte archivé, un compte d'un autre utilisateur | 400 `ERR_BUSINESS_RULE_VIOLATION`, rien de créé | api |
| Edge case  | pgTAP : RPC avec `p_funding_budget_id` sans compte d'origine ; budget d'un autre utilisateur ; `checked_at` de la ligne strictement après `recorded_at` de la saisie ; `p_holding_account_id` sur un compte du budget ; arguments nommés de `v0.67.0` (six) et de la branche (neuf) | 22023 ; refus RLS ; vrai ; lien `null` (trigger de la phase 2) ; résolus par les défauts | system |
| Edge case  | Cache : `GET /v1/budgets/:id/details` lu juste avant la création « Oui », relu juste après | la Dépense est là (cache invalidé) | api |
| Teardown   | Utilisateurs de test supprimés par les specs | base comme après le reset | system |

## Tasks to do

### `1)` La fonction de création, changée une seule fois

> Le compte, sa saisie de départ, son compte porteur et, avec « Oui », une Dépense pointée s'écrivent dans une seule transaction.

1. `backend-nest/supabase/migrations/20261203130000_fund_separated_account_from_budget.sql` selon `planner-notes.md` « Database, phase 7 » : en-têtes `contract` et `safe-after v0.67.0`, `DROP` de la signature à neuf arguments (`20261202140000_asset_transfers.sql:72-129`), `CREATE` avec `p_holding_account_id uuid DEFAULT NULL` et `p_funding_budget_id uuid DEFAULT NULL`, `holding_account_id = p_holding_account_id` à l'insertion (jamais déduit de `p_funded_from_asset_id`), branche Dépense avec le commentaire `shortcut:` sur la milliseconde, `GRANT EXECUTE` de la signature à onze arguments. C'est le seul changement de signature du plan (la phase 2 ne touche pas la fonction).
2. Essai dans `BEGIN; … ROLLBACK;`, puis `bun run supabase:reset`, `bun run generate-types:local`, `bun run format` (jamais à la main, jamais contre un projet lié) ; le diff de `database.types.ts` ne montre que les deux arguments.
3. `supabase/tests/funded_from_budget.sql` (SQL joué par `psql`, blocs `DO` comme `separated_account.sql:305-326`) : chaque ligne pgTAP de la Test Scope, plus la ligne écrite (nom, nature, récurrence, comptes) et l'absence d'`asset_transfer` ; `separated_account.sql` vise la signature à onze arguments pour le contrôle de droits (`:314-324`), vérifie par `to_regprocedure` que celle à neuf a disparu, et garde l'appel nommé à six ; lignes dans `supabase/tests/README.md`.

### `2)` La création dans l'API

> Le compte porteur passe par la même liste qu'en modification ; la réponse B est exigée quand la question s'applique ; « Oui » note la Dépense dans le mois en cours et rafraîchit le budget.

1. `asset.entity.ts` : `AssetCreateInput` gagne `holdingAccountId?: string` et `funding.budgetId?: string` ; `asset-repository.port.ts` : `findBudgetId(month, year): Promise<string | null>` (requête comme `fetchBudgetIdByPeriod` de `supabase-budget.repository.ts`) ; `supabase-asset.repository.ts` `insertAsset` (`:416-436`) passe `p_holding_account_id` et `p_funding_budget_id`.
2. `create-asset.use-case.ts` : `assertHoldingAccount` (phase 2) avec les champs de la création (sans `accountId` ni valeur enregistrée), à côté d'`assertFundingAccount` ; `fundedFromBudget` exigé exactement quand `offersBudgetFunding` (devise de `userRepo.findSettings()`) est vrai, 400 sinon (règles de `planner-notes.md` « API, Phase 7 » : aucune app installée n'envoie de création financée, `v0.67.0` n'a pas `fundedFromAssetId`, donc aucun défaut côté API) ; avec « Oui », période en cours comme `get-asset-history.use-case.ts:77-81`, `findBudgetId` (sinon 400 `{ rule: 'no budget this month' }`, rien d'écrit) ; après l'écriture, `recalculate(budgetId)` par `BUDGET_PRECOMPUTED_RECALCULATION_PORT` et `cacheService.invalidateForUser` dans un `finally`, l'échec du recalcul en `ASSET_CREATE_FAILED` avec `partialFailure: true` comme `update-asset.use-case.ts:70-87`.
3. Specs unitaires : `create-asset.use-case.spec.ts` (chaque refus, ordre écrire, recalculer, invalider même après un recalcul en échec, « Non » sans recalcul, lien jamais déduit du compte d'origine), `supabase-asset.repository.spec.ts` (arguments passés ou absents, mocks RPC `:725-780`).
4. `src/modules/asset/funded-from-budget.integration.spec.ts` (modèle `asset-transfer.integration.spec.ts`) : chaque ligne API de la Test Scope contre la base locale. `asset-transfer.integration.spec.ts:308` et `comparison-without-separated.integration.spec.ts:325`, qui construisent `new CreateAssetUseCase(assets, logger)`, reçoivent les nouvelles dépendances ; les créations financées en CHF d'`asset-transfer.integration.spec.ts` (`:592-627`) envoient `fundedFromBudget: false`, le chemin de PUL-393 CA11 qu'elles testent.

### `3)` Les docs

> La règle écrite dit ce que font la création et la création financée.

1. `docs/BUSINESS_RULES.md` ligne 72 réécrite et puce du compte porteur complétée selon `planner-notes.md` (la phrase « Limite acceptée » disparaît, l'exemple Chantier Martin 3 000 y entre, la question n'a pas de réponse par défaut, « Son argent est sur » se choisit aussi à la création).

### `4)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois.

1. Casser une fois puis rétablir : le décalage d'1 ms (à 0, Chantier Martin reste 0) ; le passage de `p_holding_account_id` ; le contrôle du compte porteur à la création ; l'exigence de `fundedFromBudget` ; la condition de devise ; le refus sans budget ; l'invalidation du cache ; le recalcul.
2. `cd backend-nest && bun run type-check:full && bun test src/modules/asset src/common/utils` ; `SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` ; boucle `psql` de `supabase/tests/README.md` ; `bun run lint:arch` ; à la racine du dépôt, `node .github/scripts/check-migration-contract.cjs origin/main HEAD`, qui doit compter la migration nouvelle.
3. Commit `PUL-393 feat(backend): …`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Après le reset, `database.types.ts` porte `p_holding_account_id` et `p_funding_budget_id` sans autre différence ; `funded_from_budget.sql` passe : une Dépense pointée 1 ms après la saisie, aucun virement, lien posé depuis son propre argument, refus sans compte d'origine et sur le budget d'un autre ; `separated_account.sql` passe avec la signature à onze arguments. |
| 2    | Chantier Dupont créé séparé à 20 000 avec Compte pro comme porteur garde Compte pro à 5 000 et le disponible à 6 000, et porte `holdingAccountId` Compte pro. Avec « Oui », Chantier Martin 3 000 depuis Compte courant donne Compte courant 2 000, Chantier Martin 3 000, disponible 3 000, solde pointé 2 000 et une Dépense pointée en novembre ; la Dépense à 3 500 donne 1 500 / 3 500 / 2 500, supprimée 5 000 / 0 / 6 000. Sans réponse, sans budget du mois, en EUR, sans compte d'origine ou avec un porteur hors de la liste : 400 et rien de créé. « Non » reste PUL-393 CA11. |
| 3    | `BUSINESS_RULES.md` décrit le choix du porteur à la création et les deux réponses de B avec l'exemple. |
| 4    | Chaque cassure fait échouer au moins un test ; les commandes listées sont vertes. |
