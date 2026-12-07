---
status: pending
---

# Instruction: Couche C : serveur (refus à l'écriture, preuves d'intégration, docs)

## Architecture projection

```txt
.
├── backend-nest/src/
│   ├── common/utils/
│   │   ├── side-accounts.ts ✏️
│   │   ├── side-accounts.spec.ts ✏️
│   │   └── asset-link.ts ✏️
│   └── modules/
│       ├── budget/counterpart-accounts.integration.spec.ts ✅
│       ├── budget-line/application/
│       │   ├── create-budget-line.use-case.ts ✏️
│       │   ├── create-budget-line.use-case.spec.ts ✏️
│       │   ├── create-budget-line-spread.use-case.ts ✏️
│       │   ├── create-budget-line-spread.use-case.spec.ts ✏️
│       │   ├── update-budget-line.use-case.ts ✏️
│       │   └── update-budget-line.use-case.spec.ts ✏️
│       └── budget-template/application/
│           ├── create-template-line.use-case.ts ✏️
│           ├── create-template-line.use-case.spec.ts ✏️
│           ├── update-template-line.use-case.ts ✏️
│           ├── update-template-line.use-case.spec.ts ✏️
│           ├── create-template.use-case.ts ✏️
│           ├── create-template.use-case.spec.ts ✏️
│           ├── bulk-template-line-operations.use-case.ts ✏️
│           └── bulk-template-line-operations.use-case.spec.ts ✏️
└── docs/
    ├── BUSINESS_RULES.md ✏️
    └── VERSIONING.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phases 1 et 2 en place ; `bun run supabase:reset` avec l'accord de la session parente (base locale partagée par tous les worktrees) ; jeu d'essai du ticket inséré par l'admin dans la spec d'intégration (montants `enc:N`, mois du jour, patron de `separated-accounts-effects.integration.spec.ts`) | Compte courant 5 000, Livret 10 000, Chantier Dupont 20 000, Compte commun 4 000, Crédit auto 12 000, Salaire 6 000 | api |
| Happy path | Dépense 1 500 sur Compte courant « Versée sur » Compte commun, pointée, puis Loyer 2 400 sur Compte commun pointé (CA4) | Compte courant 3 500, Compte commun 5 500 puis 3 100 ; seule la Dépense de 1 500 est dans les lignes du budget ; aucune Épargne | api |
| Happy path | Modèle avec « Ma part du compte commun » (Dépense, Compte courant, « Versée sur » Compte commun) et « Part de Hugo » (Revenu 1 500, Compte commun) ; budget créé depuis le modèle, les deux prévisions et le Loyer pointés (CA5) | chaque prévision garde `account_id` et `asset_id` ; Compte commun 4 600 ; lignes du budget : Salaire et la Dépense | api |
| Happy path | Épargne 2 000 → Chantier Dupont (CA6), Revenu 3 000 tiré de Chantier Dupont (CA7), Dépense 5 000 → Chantier Dupont à −5 000 (CA8), chacune pointée | Chantier Dupont 22 000 ; 17 000 et Compte courant 8 000 ; 0 | api |
| Happy path | Compte commun remis dans le budget, puis modification du montant de la Dépense de CA5 avec le même triplet (CA14) | acceptée, lien gardé | api |
| Edge case  | Création : Épargne avec `assetId` sur un « Compte » séparé ; Dépense « Versée sur » Livret ; Revenu tiré de Chantier Dupont avec « Compte » Compte commun | 400 `ERR_BUSINESS_RULE_VIOLATION`, `rule: 'this counterpart cannot be chosen'`, rien d'écrit | api |
| Edge case  | Modification : « Compte » d'une Épargne « Versée sur » Compte commun passé sur Chantier Dupont sans effacer le lien ; après CA14, compte d'en face changé de Compte commun vers Crédit auto puis rendu à Compte commun | 400 ; accepté ; 400 (Compte commun n'est plus proposé) | api |
| Edge case  | Changement de nature Dépense → Épargne avec `assetId` Compte commun envoyé (CA9) | accepté, lien gardé | api |
| Edge case  | `undefined` partout, ou triplet identique à l'enregistré (`update_budget_line_with_tags` réécrit `asset_id`) | aucun compte lu, accepté | api |
| Teardown   | `admin.auth.admin.deleteUser` dans `afterAll` | base remise | api |

## Tasks to do

### `1)` Le refus d'un compte d'en face que la liste ne propose pas (CA3, CA9, CA14)

> L'API refuse à la pose ou au changement ce que la liste partagée ne propose pas, et laisse passer ce qui est déjà enregistré.

1. `side-accounts.ts`, à côté d'`assertAccountChoice` (`:37-62`) : `assertCounterpartChoice(loadAccounts, after: CounterpartChoice, stored: CounterpartChoice | null, context)`, `CounterpartChoice = { kind: TransactionKind; accountId: string | null; assetId: string | null }`.
   - Sort sans lire de compte si `after.assetId` est `null` ou si les trois valeurs égalent `stored`.
   - Sinon `isAccountOffered(accounts, { list: 'counterpart', kind: after.kind, accountId: after.accountId }, after.assetId)` ; faux → `BusinessException(ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION, { rule: 'this counterpart cannot be chosen' }, { ...context, assetId: after.assetId })`.
2. Appels, après `assertAccountChoice` et avec les valeurs qui seront écrites :
   - `create-budget-line.use-case.ts:50-68` : après `accountIdForCreate`, `after = { kind, accountId: <compte résolu>, assetId: dto.assetId ?? null }`, `stored = null` ;
   - `create-budget-line-spread.use-case.ts:109-118` : même chose après `accountIdForCreate` ;
   - `update-budget-line.use-case.ts:58-93` : `after` = `{ ...current, ...patch }` déjà fusionné pour `validateMergedUpdate`, `stored = current` ;
   - `create-template-line.use-case.ts:38-50` : `after` = valeurs validées, `stored = null` ;
   - `update-template-line.use-case.ts:39-60` : `after` = `currentLine` recouvert par `kind`, `accountId` et la valeur d'`assetIdPatchForKind` quand elles ne sont pas `undefined`, `stored = currentLine` ;
   - `create-template.use-case.ts:46-54` : chaque ligne, `stored = null` ; lire les comptes une fois si une ligne porte un `assetId` ou un `accountId` (la garde d'aujourd'hui ne regarde que `accountId`) ;
   - `bulk-template-line-operations.use-case.ts:89-94`, `:241-275` : créations avec `stored = null` ; mises à jour fusionnées avec la ligne enregistrée lue par `findLinesByTemplateId` (qui rend `kind`, `accountId` et `assetId`, `budget-template.entity.ts:51-59`), et `assetIdPatchForKind` comme `toRpcUpdates` (`:277-300`). Le contrôle d'en face ne passe pas derrière la sortie anticipée « aucune ligne n'a d'`accountId` » (`:247-249`) : une ligne qui ne porte qu'un `assetId` est vérifiée aussi.
3. Les copies (`spread-budget-line-from-line`, `reset-budget-line-from-template`, `duplicate-template`, RPC `create_budget_from_template`) ne vérifient rien : elles gardent le choix enregistré (note de l'epic, CA14).
4. `asset-link.ts:120` : le texte de règle du refus de sens devient `'a debt links to an expense only'` (aucun test ne le lit, `asset-link.spec.ts:93-100` ne vérifie que le statut) ; `assetIdPatchForKind` (`:12-19`) ne change pas, mais son commentaire (`:5-11`, « saving and income → own, expense → owe », « iOS and Android never send `assetId` ») et celui des messages (`:37-41`, « a kind↔direction mismatch ») disent la règle nouvelle : une dette ne se lie qu'à une Dépense, et les apps envoient le lien gardé sur un changement de nature.

### `2)` Preuves unitaires du refus

> Chaque appel refuse ce que la liste ne propose pas et laisse passer l'enregistré.

1. `side-accounts.spec.ts` : `null`, triplet inchangé (aucun compte lu), Épargne sur « Compte » séparé, Dépense « Versée sur » Livret, Revenu tiré de Chantier Dupont sur Compte commun, choix enregistré hors liste gardé, dette proposée sur « Compte » séparé.
2. Dans chacune des sept specs de cas d'usage (qui fournissent déjà `findSideAccounts`) : un refus 400 sans écriture du dépôt, et un cas accepté.

### `3)` Preuves d'intégration des valeurs et de la copie (CA4 à CA8, CA14)

> La base et les calculs du serveur donnent les chiffres du ticket.

1. `backend-nest/src/modules/budget/counterpart-accounts.integration.spec.ts`, patron de `separated-accounts-effects.integration.spec.ts` : jeu d'essai inséré par l'admin, valeurs lues par `GetAssetHistoryUseCase` (`page.asset.value`), lignes du budget par `SupabaseBudgetRepository.fetchBudgetDataForRecalc`.
2. Cas : CA4 (deux temps), CA5 (budget créé par `create_budget_from_template`), CA6, CA7, CA8 (Charpente 25 000 pointée sur Chantier Dupont d'abord), CA14 (Compte commun remis dans le budget, mois suivant créé depuis le modèle, `asset_id` gardé).
3. « Épargne prévue » : la Dépense de CA4 n'est pas dans les lignes `saving` du budget.

### `4)` Docs dans le même changement

> Les règles écrites disent ce que le code fait.

1. `docs/BUSINESS_RULES.md` : lignes 12, 69, 70, 77, 78, 80 et 87, avec les textes de `planner-notes.md` (« `docs/BUSINESS_RULES.md` updates »).
2. `docs/VERSIONING.md:140` : ajouter à la raison de l'entrée PUL-388 que les apps plus anciennes appellent « Dette remboursée » une Dépense versée sur un compte et y affichent l'aide d'une dette, et que leur Épargne ou Revenu avec un compte d'en face sur un « Compte » séparé est refusé (400).

### `5)` Preuves de la couche

> Le serveur est vert et chaque règle nouvelle a vu son test rouge.

1. Casser une fois puis rétablir : la sortie sur triplet inchangé (le cas CA14 échoue) ; l'appel dans `update-budget-line` (le refus de modification passe) ; `stored = current` remplacé par `null` dans `update-template-line`.
2. `cd backend-nest && bun test src/common/utils src/modules/budget-line/application src/modules/budget-template/application`.
3. `cd backend-nest && RUN_INTEGRATION_TESTS=true bun --env-file=.env.local test src/modules/budget/counterpart-accounts.integration.spec.ts src/modules/budget-line/budget-line-asset-link.integration.spec.ts`.
4. `cd backend-nest && bun run lint:arch`, `pnpm quality` à la racine.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Une Épargne avec compte d'en face sur un « Compte » séparé, une Dépense « Versée sur » Livret et un Revenu tiré de Chantier Dupont sur Compte commun sont refusés (400, rien d'écrit) ; un triplet inchangé passe sans lire de compte ; une copie depuis le modèle garde son choix. |
| 2    | `side-accounts.spec.ts` et les sept specs de cas d'usage couvrent un refus et une acceptation chacune, et sont vertes. |
| 3    | La spec d'intégration retrouve 3 500 / 5 500 / 3 100 (CA4), 4 600 (CA5), 22 000 (CA6), 17 000 et 8 000 (CA7), 0 (CA8), et le lien gardé de CA14 ; elle est verte. |
| 4    | `docs/BUSINESS_RULES.md` et `docs/VERSIONING.md` portent les textes prévus. |
| 5    | Chaque cassure fait échouer au moins un test ; les commandes listées sont vertes. |
