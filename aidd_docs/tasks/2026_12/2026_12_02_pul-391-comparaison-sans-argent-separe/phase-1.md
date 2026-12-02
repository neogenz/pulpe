---
status: pending
---

# Instruction: Couche A : calculs partagés et jumeaux Swift, migrations et suites SQL

## Architecture projection

```txt
.
├── shared/
│   ├── index.ts ✏️
│   └── src/calculators/
│       ├── index.ts ✏️
│       ├── account-sides.ts ✏️
│       ├── account-sides.spec.ts ✏️
│       ├── account-reconciliation.ts ✏️
│       └── account-reconciliation.spec.ts ✏️
├── ios/
│   ├── Pulpe/Domain/Formulas/AccountSides.swift ✏️
│   ├── Pulpe/Features/CurrentMonth/Reconciliation/AccountReconciliation.swift ✏️
│   ├── PulpeTests/Domain/Formulas/AccountSidesTests.swift ✏️
│   └── PulpeTests/Features/CurrentMonth/AccountReconciliationTests.swift ✏️
└── backend-nest/supabase/
    ├── migrations/
    │   ├── 20261202120000_stop_following_separated_accounts.sql ✅
    │   └── 20261202120100_movements_take_default_account.sql ✅
    └── tests/
        ├── separated_account.sql ✏️
        ├── default_account_backfill.sql ✅
        └── README.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Jeu d'essai du ticket dans les deux suites : Compte pro (own, défaut, suivi) 5 000, Chantier Dupont (own, séparé) 20 000, Compte commun (own, séparé) 3 000, solde pointé 5 000, CHF | fixtures identiques TS et Swift | cli |
| Happy path | `bankBreakdown` : 25 000 tapés, Chantier choisi (CA3) | banque 25 000, « Dont Chantier Dupont » 20 000, pour ton budget 5 000, écart 0, `compared` 25 000 | cli |
| Happy path | Chantier et Compte commun choisis, puis Compte commun retiré (CA4) | 2 000 et écart −3 000, puis 5 000 et écart 0 | cli |
| Happy path | `rankedPointingCandidates` avec Carreleur 3 000 non pointé sur Chantier, 22 000 tapés (CA8) | Carreleur proposé, écart restant 0 | cli |
| Happy path | `accountChoices(…, { list: 'reconcile', currency: 'CHF' })` (CA1, CA7) | `own`/`owe` sans compte séparé ; `separated` = Chantier, Compte commun | cli |
| Happy path | Suites SQL après `bun run supabase:reset` | chaque script imprime `ASSERTIONS PASSED` | system |
| Edge case  | Compte séparé à découvert −500 choisi | « Pour ton budget » = banque + 500 | cli |
| Edge case  | Mouvement d'un compte séparé non choisi ; Épargne du budget « Versée sur » un compte choisi | jamais proposé ; effet net 0, jamais proposée | cli |
| Edge case  | Dette séparée, compte séparé archivé, compte séparé en EUR | absents de `separated` (CA7) | cli |
| Edge case  | Sans compte choisi, ou sans argument `separated` | résultats identiques à aujourd'hui (suites existantes vertes sans retouche) | cli |
| Edge case  | CA11 : ligne déjà pointée, imprévu, `asset_id` = compte par défaut, utilisateur sans défaut, migration rejouée | rien ne change ; la seconde passe n'écrit rien | system |
| Teardown   | Suites SQL en `BEGIN … ROLLBACK` | base inchangée | system |

## Tasks to do

### `1)` Les listes de la comparaison (CA1, CA2, CA7)

> Une seule demande donne les lignes de solde et la liste « Choisir ».

1. `account-sides.ts` : ajouter `ReconcileListRequest = { list: 'reconcile'; currency: SupportedCurrency }` et une surcharge `accountChoices<A extends SideAccount & Pick<Asset, 'currency'>>(accounts, request: ReconcileListRequest)`. Pour cette liste : `own` et `owe` = comptes du côté budget, actifs, dans `currency` (lignes de solde, jamais un compte séparé) ; `separated` = comptes séparés `own`, actifs, dans `currency`. `SideAccount` ne change pas ; `isAccountOffered` non plus (la comparaison n'écrit aucun choix).
2. Exporter `ReconcileListRequest` dans `shared/src/calculators/index.ts` et `shared/index.ts`.
3. Swift : `AccountListRequest.reconcile(currency: SupportedCurrency)` dans `AccountSides.swift`, même filtre dans `accountChoices`.
4. Mêmes cas dans `account-sides.spec.ts` et `AccountSidesTests.swift` : le jeu d'essai, une dette séparée, un compte séparé archivé, un compte séparé en EUR, une dette du budget (gardée dans `owe`).

### `2)` « À la banque », « Dont », « Pour ton budget » (CA3, CA4, CA5)

> Le calcul de l'écart retire la valeur à jour de chaque compte choisi.

1. `account-reconciliation.ts` : `bankBreakdown({ totalCents, realizedBalance, chosen })`, `chosen: readonly Pick<Asset, 'id' | 'name' | 'latestValue'>[]`, rend `{ bank, deductions: { accountId, name, value }[], forBudget, compared, gap }`, calculés en centimes entiers et rendus en unités comme `reconciliationVerdict` (`gap` nourrit `rankedPointingCandidates`, `comparisonScreen` et `availableAfterNote`, qui lisent des unités) : `forBudget = bank − Σ value`, `compared = realizedBalance + Σ value`, `gap = forBudget − realizedBalance`. Ordre des déductions = ordre reçu. Sans compte choisi : `forBudget = bank`, `compared = realizedBalance`, écart d'aujourd'hui.
2. Mettre `bankBreakdown` dans la liste « SWIFT TWIN » de l'en-tête et l'exporter (les deux `index.ts`).
3. Swift : `AccountReconciliation.bankBreakdown(totalCents:realizedBalance:chosen: [Asset]) -> BankBreakdown`.
4. Mêmes cas des deux côtés : CA3 (écart 0), CA4 (2 000 et −3 000, puis 5 000 et 0), CA5 (`latestValue` 15 000 après Menuisier : déduction 15 000, rien recalculé), découvert −500 (pour ton budget = banque + 500), aucun compte choisi.

### `3)` Les mouvements des comptes choisis dans les propositions (CA8)

> Pointer un mouvement d'un compte choisi rapproche « Pour ton budget » du solde pointé.

1. `rankedPointingCandidates(gap, budgetLines, transactions, separated?)`, `separated = { accounts: readonly EffectAccount[]; budgetLines: readonly BudgetLine[]; transactions: readonly Transaction[]; baseCurrency: SupportedCurrency; now: string }`.
   - `accounts` : les comptes choisis tels que `GET /v1/assets` les rend.
   - `budgetLines`, `transactions` : tous les mouvements séparés du mois, toutes sections de `separatedAccounts` confondues.
2. La fonction ne garde que les mouvements dont le compte (celui de la prévision pour un réel rattaché) est choisi : `splitBySide(…, ids choisis).separated`. Le filtre de CA8 vit ici, pas dans les écrans.
3. Effet d'un candidat = variation du solde pointé (règle d'aujourd'hui, côté budget) + somme des variations des comptes choisis.
   - Ces variations se lisent dans `movementEffect({ ledger: budget ∪ mouvements gardés, separatedIds: ids choisis, accounts, rates: {}, baseCurrency, before: l'élément non pointé, after: le même pointé à `now`, now })`.
   - Un réel rattaché à une prévision passe avec l'`assetId` de sa prévision dans son `EffectItem`, sinon `touches()` ignore le compte d'en face.
   - Les éléments séparés non pointés (hors `sourceSavingsGoalId`) entrent dans le classement après ceux du budget, même règle « au plus trois, le plus proche de zéro d'abord ».
4. Sans `separated`, le résultat est celui d'aujourd'hui.
5. Swift : paramètre `separated: Separated?` (struct jumelle) dans `rankedPointingCandidates(gap:lines:transactions:separated:)`, effet par `MovementEffect.compute`.
6. Mêmes cas des deux côtés (cas 7 à 10 et 12 de `planner-notes.md`) :
   - CA8 : Carreleur proposé, écart restant 0.
   - Un mouvement d'un compte séparé non choisi, passé dans la liste, n'est jamais proposé.
   - Une Épargne du budget 500 « Versée sur » un compte choisi n'est jamais proposée (−500 + 500), ni son réel non pointé.
   - Une prévision séparée avec un réel pointé : seul le surplus compte.
   - Sans `separated`, le résultat est identique.

### `4)` Un compte séparé n'est jamais suivi (CA1, base)

> Séparer un compte suivi par la comparaison arrête son suivi, sur toute écriture.

1. `20261202120000_stop_following_separated_accounts.sql`, en-têtes `-- pulpe:migration-phase contract` et `-- pulpe:safe-after v0.67.0` (le `REVOKE` sur la fonction l'exige) : fonction `public.stop_following_separated_account()` (`SECURITY INVOKER`, `search_path` vide, `NEW.in_pulpe := false`), `REVOKE ALL … FROM PUBLIC, anon, authenticated` ; `CREATE OR REPLACE TRIGGER stop_following_separated_account BEFORE INSERT OR UPDATE OF in_pulpe, separated_from_budget ON public.asset FOR EACH ROW WHEN (NEW.separated_from_budget AND NEW.in_pulpe)` ; puis `UPDATE public.asset SET in_pulpe = false WHERE separated_from_budget AND in_pulpe` (comptes séparés de la branche, aucun en production).
2. `separated_account.sql` : un compte suivi séparé perd `in_pulpe` ; remis dans le budget, il reste non suivi ; `create_asset_with_first_snapshot` avec `p_in_pulpe => true` et `p_separated_from_budget => true` le crée non suivi ; un `UPDATE … SET in_pulpe = true` sur un compte séparé (écriture directe, hors API) réussit et le laisse à `false` ; un compte du budget suivi le reste.

### `5)` Les mouvements sans compte prennent le compte par défaut, une fois (CA11)

> À la mise en service, chaque ligne de modèle et prévision non pointée sans compte prend le compte par défaut de son propriétaire.

1. `20261202120100_movements_take_default_account.sql`, en-tête `-- pulpe:migration-phase expand` (aucune règle de `validateExpand` ne vise un `UPDATE … FROM`, lu dans `check-migration-contract.cjs`), deux `UPDATE … FROM` rejouables :
   - `template_line` jointe à `template` et `user_default_account` par `user_id`, où `account_id IS NULL AND asset_id IS DISTINCT FROM d.asset_id` ;
   - `budget_line` jointe à `monthly_budget` et `user_default_account`, où `account_id IS NULL AND checked_at IS NULL AND asset_id IS DISTINCT FROM d.asset_id`.
   - Les réels (`transaction`) ne sont jamais touchés : un réel rattaché suit sa prévision.
2. `default_account_backfill.sql` (patron de `asset_dismissed_suggestion_conversion.sql`) : fixtures d'avant la migration, puis `\ir ../migrations/20261202120100_movements_take_default_account.sql` deux fois.
   - Prennent Compte pro : ligne de modèle « Loyer » 1 500 et sa prévision de novembre non pointée, prévision non pointée d'un mois passé, prévision non pointée liée à un objectif.
   - Ne changent pas : prévision pointée, imprévu, prévision déjà sur Revolut, Épargne « Versée sur » Compte pro (CHECK), lignes d'un utilisateur sans compte par défaut.
   - Les lignes d'un second utilisateur prennent son propre défaut.
   - Une prévision non pointée « Courses » 400 avec un réel de 120 pointé après la dernière photo de Compte pro : `list_asset_movements(dernière photo)` ne la rend pas avant la migration, la rend pour Compte pro après (ce réel fera baisser Compte pro de 120).
   - La prévision liée à un objectif fait avancer la révision de cet objectif d'un pas à la première passe, de rien à la seconde.
   - La seconde passe ne change aucune ligne.
   - Après `toggle_budget_line_check` du loyer en propriétaire, `list_asset_movements` le rend pour Compte pro.
3. Ajouter les deux fichiers au tableau de `backend-nest/supabase/tests/README.md`.

### `6)` Preuves de la couche

> Chaque règle nouvelle a vu son test rouge une fois.

1. Casser une fois puis rétablir, de chaque côté :
   - signe de la déduction ;
   - `compared` sans les valeurs ;
   - filtre `currency`, `direction`, puis `archivedAt` de la liste `reconcile` ;
   - entrée `separated` ignorée dans le classement ;
   - `WHEN` du trigger ;
   - `checked_at IS NULL`, puis `asset_id IS DISTINCT FROM` (le CHECK fait échouer la suite) ;
   - jointure par `user_id`.
2. `cd shared && pnpm test`, puis `pnpm build:shared`.
3. `cd ios && xcodegen generate --use-cache && xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -only-testing:PulpeTests/AccountSidesTests -only-testing:PulpeTests/AccountReconciliationTests CODE_SIGNING_ALLOWED=NO`, nombre de tests exécutés lu.
4. `cd backend-nest && bun run supabase:reset`, puis la boucle `psql` de `supabase/tests/README.md` sur tous les scripts.
5. `node .github/scripts/check-migration-contract.cjs origin/main HEAD`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Pour le jeu d'essai, `accountChoices(assets, { list: 'reconcile', currency: 'CHF' })` rend Compte pro dans `own` et Chantier Dupont, Compte commun dans `separated` ; une dette séparée, un compte séparé archivé ou en EUR n'y sont jamais ; TS et Swift rendent les mêmes listes. |
| 2    | 25 000 tapés avec Chantier choisi : banque 25 000, déduction 20 000, pour ton budget 5 000, écart 0 ; avec Compte commun en plus : 2 000 et −3 000 ; découvert −500 : banque + 500 ; sans choix : écart d'aujourd'hui ; mêmes chiffres dans les deux suites. |
| 3    | 22 000 tapés, Chantier choisi : Carreleur proposé avec un écart restant 0 ; un mouvement d'un compte non choisi et une Épargne du budget « Versée sur » un compte choisi ne le sont jamais ; sans `separated`, les suites existantes passent sans retouche. |
| 4    | Un compte séparé n'a jamais `in_pulpe = true`, quelle que soit l'écriture ; le remettre dans le budget ne le suit pas ; `separated_account.sql` imprime `ASSERTIONS PASSED`. |
| 5    | Après migration, Loyer (modèle et prévision non pointée) porte Compte pro ; une prévision pointée, un imprévu, une ligne dont `asset_id` est le défaut et les lignes d'un utilisateur sans défaut gardent `account_id` nul ; rejouée, la migration ne change rien ; `default_account_backfill.sql` imprime `ASSERTIONS PASSED`. |
| 6    | Chaque cassure listée fait échouer au moins une assertion ; `pnpm test` (shared), la cible iOS (nombre exécuté > 0), toutes les suites SQL et `check-migration-contract.cjs` sont verts. |
