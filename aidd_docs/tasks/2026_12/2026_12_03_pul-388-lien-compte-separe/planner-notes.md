# PUL-388 link planner notes

Follow-up of epic PUL-388 on branch `feat/pul-388-comptes-separes` (planned at `518d3e6c1`, PR 961, PUL-389 to PUL-394 delivered). Sources: the product decisions A to E of 3 December 2026 given by the conductor, the epic « Notes techniques communes » and « Décisions », PUL-391 and PUL-393 (copies in the conductor's scratchpad), the earlier plans in `aidd_docs/tasks/2026_12/`. No Linear ticket is edited, nothing is released, nothing is merged.

## Story mapping

The decisions extend two delivered stories. Each phase is one commit whose message starts with the story it extends, so `git log --grep PUL-391` shows the whole comparison work.

| Decision | Story | Why that story |
| -------- | ----- | -------------- |
| A, the stored link and its use in « Modifier » and in the comparison | PUL-391 | The link exists to take separated money out of a bank balance: the comparison's « Dont … » (PUL-391) and « Modifier » that reuses it. |
| A, chosen at creation, prefilled by the funding source and still changeable (amendment 1 of 3 December) | PUL-393 | The creation form and the creation function belong to PUL-393; putting the field there lets one migration change the function's signature once (see « Database, phase 7 »). |
| B, « Cet argent compte-t-il déjà dans ton budget ? », no default answer (amendment 2) | PUL-393 | Same form, same function, same transaction as CA11. |
| C, warning when the gap equals an unchecked separated account | PUL-391 | Comparison screen. |
| D, earlier months' unchecked movements of checked accounts | PUL-391 | Comparison suggestions. |
| E, no default link | PUL-391 | Rule of the migration that adds the column (phase 2). |
| Final gate | PUL-388 | Whole branch, as earlier plans did. |

Commit prefixes: phases 1 to 5 `PUL-391`, phases 6 to 10 `PUL-393`, phase 11 `PUL-388` (only if it changes a plan file). Format as on the branch: `PUL-391 feat(shared): …`, `PUL-391 feat(backend): …`, `PUL-391 feat(web): …`, `PUL-391 feat(ios): …`, `PUL-391 feat(android): …`.

## Phases and order

- Phase 1 (shared + Swift twins) first: every later layer reads its lists and calculators.
- Phase 2 (database + API) needs phase 1 (`holdingAccount` list for the write check, earlier-months schema). It does not touch `create_asset_with_first_snapshot`: until phase 7 the link is only written by `PATCH`.
- Phases 3, 4, 5 (web, iOS, Android) need 1 and 2, touch separate packages, any order.
- Phase 6 (shared + Swift) needs phase 1 only (same files, later lines).
- Phase 7 (database + API) needs 2 (column, `assertHoldingAccount`) and 6 (`holdingAccountId` and `fundedFromBudget` on creation, `offersBudgetFunding`). It is the only phase that changes the creation function's signature, with both new parameters at once.
- Between phase 7 and phases 8 to 10 the branch's own apps get a 400 on a funded creation in the budget currency, because they do not send `fundedFromBudget` yet; nothing is released in between and phase 11 replays it.
- Phases 8, 9, 10 need their PUL-391 app phase (same form files), 6 and 7.
- Phase 11 runs on the final HEAD.
- Tests first in every phase: a task's specs are written before its code and seen red on the missing code; break-then-restore proves the assertions that cover existing code.
- Model: phases 2 and 7 (migrations, encrypted write in a transaction) run on the **default model**, never `sonnet`; the others can run on `sonnet`.
- `backend-nest/src/types/database.types.ts` is **generated, never hand-written**: in `backend-nest/`, `bun run supabase:reset` (local database only), then `bun run generate-types:local`, then `bun run format`. Supabase CLI 3.5.0 (`node_modules/.bin/supabase`, the file already is its output since `f76a8c675`). No Supabase command against a linked or remote project. This replaces the earlier plans' hand-written rule (conflict 7).
- `supabase:reset` wipes the local database; this session owns the local stack, so phases 2 and 7 run it directly (conductor, 3 December). While a migration is still being fixed, it can be tried first inside `BEGIN; \i …; ROLLBACK;` with `psql` (variables `PG*` of `supabase/tests/README.md`).
- Database tests are plain SQL files run by `psql`, asserting in `DO` blocks with `RAISE EXCEPTION` (`supabase/tests/README.md`, `separated_account.sql:305-326`): the repo has no `pgtap` extension, so « pgTAP » in this plan means these suites, and structure checks go through `pg_constraint`, `pg_trigger`, `information_schema.columns`, `to_regprocedure` and `has_function_privilege`.
- Each phase leaves the branch green. Phase 1 adds `holdingAccountId` to `assetUpdateSchema` before the column exists: the API drops it until phase 2, because the repository maps columns one by one (`supabase-asset.repository.ts:457-466`).

## Reused, never duplicated

- Lists: `accountChoices` / `isAccountOffered` (`shared/src/calculators/account-sides.ts:169-223`, `:387-396`) and their Swift twin `AccountSides.accountChoices` (`AccountSides.swift`); write check pattern `assertFundingAccount` (`backend-nest/src/common/utils/side-accounts.ts:215-239`).
- Bank breakdown: `bankBreakdown` (`account-reconciliation.ts:145-175`) for both the comparison and « Modifier »; Swift twin in `ios/Pulpe/Features/CurrentMonth/Reconciliation/AccountReconciliation.swift`.
- Pointing candidates: `rankedPointingCandidates` (`:276-334`) and `chosenUncheckedMovements` (`:359-372`) unchanged; earlier movements enter through `SeparatedCandidates.budgetLines` / `.transactions`, already filtered by chosen account (`selectChosenMovements`, `:336-352`).
- Side split of a month: `separatedSections` (`backend-nest/src/modules/budget/domain/separated-sections.ts`) and `splitBySide` (shared).
- Atomic creation: `create_asset_with_first_snapshot` (`20261202140000_asset_transfers.sql:72-129`), extended once more with a defaulted trailing parameter (DROP + CREATE), as PUL-389 and PUL-393 did.
- Clearing a link when a side changes: precedent `clear_default_account_on_separation` and `stop_following_separated_account` (`20261201120000_separate_account_from_budget.sql:22-26`, `20261202120000_stop_following_separated_accounts.sql`).
- Account picker: web `pulpe-account-picker-field` with `[request]` (`pattern/account-picker/account-picker-field.ts:123-167`), iOS `AccountPickerField(selection:title:request:noneTitle:)` (as `AssetCreationSourceField.swift:16-21`), Android `AccountField` with `choices` (`components/account-field.tsx:13-30`).
- Choice rows with nothing selected (question B): web `mat-radio-group` (`feature/savings-goals/detail/components/goal-plan-apply-dialog.ts:263-284`), iOS rows with `circle` / `checkmark.circle.fill` (`Shared/Components/TagPickerField.swift:310`, type as `TemplateChoiceRow` in `CreateBudgetView.swift:212`), Android `RadioButton.Group` (`app/(main)/budget/create.tsx:199-210`). The segmented pickers need a selected value, so they cannot show « no answer yet ».
- Comparison strings: web `currentMonth.reconcile.compare.atBank` / `separatedLine` / `forBudget` (`fr.json:1264-1268`), Android `home.reconcile.compare.atBank` / `deduction` / `forBudget` (`catalogs/fr.json:1057-1059`), iOS « À la banque », « Dont %@ », « Pour ton budget ».
- Pointing by id: web `BudgetApi.toggleBudgetLineCheck$` / `toggleTransactionCheck$` (`core/budget/budget-api.ts:382-418`), iOS `BudgetLineService.toggleCheck(id:)` / `TransactionService.toggleCheck(id:)`, Android `toggleCheck(target)` (`features/budgets/toggle-check-api.ts`).
- Month names: web `Intl.DateTimeFormat(locale, { month: 'long' })` as `dashboard-month-recap.ts:115-119`, iOS `Formatters.monthNameInText(for:)` (`Shared/Formatters/Formatters.swift:159`), Android `formatMonthName` (`core/ui/date-format.ts:30-40`).
- Current budget period on the server: `getBudgetPeriodForDate(parseIsoDateLocal(formatBusinessCalendarDate()), user.payDayOfMonth)` (`get-asset-history.use-case.ts:77-81`); recalculation and cache as `update-asset.use-case.ts` (`BUDGET_PRECOMPUTED_RECALCULATION_PORT`, `CacheService.invalidateForUser`).

## Contract between layers

### Database, phase 2: `backend-nest/supabase/migrations/20261203120000_holding_account.sql`

Headers `-- pulpe:migration-phase contract` and `-- pulpe:safe-after v0.67.0` (it revokes function privileges, which an expand migration may not, `check-migration-contract.cjs:103`).

```sql
ALTER TABLE public.asset ADD COLUMN holding_account_id uuid;

ALTER TABLE public.asset
  ADD CONSTRAINT asset_holding_account_fkey
    FOREIGN KEY (holding_account_id, user_id)
    REFERENCES public.asset (id, user_id)        -- asset_id_user_id_key, 20261103120000:44
    ON DELETE SET NULL (holding_account_id),
  ADD CONSTRAINT asset_holding_account_not_self
    CHECK (holding_account_id <> id);

CREATE INDEX asset_holding_account_id_idx
  ON public.asset (holding_account_id) WHERE holding_account_id IS NOT NULL;

GRANT UPDATE (holding_account_id) ON public.asset TO authenticated;

-- An account back in the budget holds no link: its money is the budget's again.
CREATE FUNCTION public.clear_holding_account_in_budget() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
BEGIN
  NEW.holding_account_id := NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_holding_account_in_budget() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER clear_holding_account_in_budget
  BEFORE INSERT OR UPDATE OF separated_from_budget, holding_account_id ON public.asset
  FOR EACH ROW
  WHEN (NOT NEW.separated_from_budget AND NEW.holding_account_id IS NOT NULL)
  EXECUTE FUNCTION public.clear_holding_account_in_budget();

-- A holder that leaves the budget can no longer hold budget money.
CREATE FUNCTION public.release_held_accounts() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
BEGIN
  UPDATE public.asset SET holding_account_id = NULL
  WHERE holding_account_id = NEW.id AND user_id = NEW.user_id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.release_held_accounts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER release_held_accounts
  AFTER UPDATE OF separated_from_budget ON public.asset
  FOR EACH ROW
  WHEN (NEW.separated_from_budget AND NOT OLD.separated_from_budget)
  EXECUTE FUNCTION public.release_held_accounts();
```

- No backfill (decision E): the migration writes no row.
- RLS unchanged: the asset policies already limit a write to the owner; the composite key keeps the holder in the same user's rows.
- The database keeps only side-independent invariants plus the two clearings (same place as the default account precedent); which accounts may hold (`own`, active, budget side, same currency) is the API's list (epic technical notes).
- Archiving either account keeps the link; un-archiving needs nothing.

### Database, phase 7: `backend-nest/supabase/migrations/20261203130000_fund_separated_account_from_budget.sql`

Same headers. `DROP FUNCTION public.create_asset_with_first_snapshot(uuid, text, text, text, boolean, text, boolean, uuid, text);` then `CREATE` with two added parameters, `p_holding_account_id uuid DEFAULT NULL` and `p_funding_budget_id uuid DEFAULT NULL`, then `GRANT EXECUTE … (uuid, text, text, text, boolean, text, boolean, uuid, text, uuid, uuid) TO authenticated`.

Why one signature change, here: phase 2 can ship the link without touching the function (an existing account gets its link by `PATCH`), and phase 7 has to `DROP` and `CREATE` it anyway for `p_funding_budget_id`. Doing both in phase 7 means one `DROP`, one privilege update in `separated_account.sql`, one regeneration of the function's types, and one rolling-deploy check (the six named arguments of the `v0.67.0` API and the nine of the branch still resolve through the defaults). The cost is that the creation-form field lands with PUL-393's creation phases (8 to 10) rather than PUL-391's edit phases (3 to 5), which is where the creation form is already being changed.

- `p_funding_budget_id` without `p_funded_from_asset_id` raises `22023` ('budget funding needs a source account').
- The asset is inserted with `holding_account_id = p_holding_account_id`, never derived from `p_funded_from_asset_id`: the apps prefill the field with the source and the user can change or clear it. The phase 2 trigger nulls it on a budget-side account; which accounts may hold is checked by the API.
- Without `p_funding_budget_id`: unchanged (starting entry 0 and creation transfer at `now()`).
- With it: starting entry 0 at `now()`, no `asset_transfer`, and one `budget_line` `(budget_id = p_funding_budget_id, name = p_name, kind 'expense', recurrence 'one_off', amount = p_funded_amount, account_id = p_funded_from_asset_id, asset_id = v_asset.id, checked_at = now() + interval '1 millisecond')`, with a comment `-- shortcut: the value engine counts only what is checked strictly after an entry, read at the millisecond; move the entry instead if the engine reads microseconds one day.` The ciphertext `p_funded_amount` lands once: in the transfer for « Non », in the line for « Oui ».
- The budget line's existing triggers (`enforce_budget_line_account_link`, `enforce_budget_line_asset_link`) run on it like on any line; RLS on `budget_line` checks the budget is the caller's.

### API

Phase 2:

- `assetRecordSchema.holdingAccountId: z.uuid().nullable().optional()`: optional so the ~100 `Asset` literals of the specs stay untouched (`separatedFromBudget:` appears 275 times); every server response carries it (`null` when unset). Entity `Asset.holdingAccountId?: string | null`, `toAsset` fills it, mapper `?? null`, Swagger DTO.
- `PATCH /v1/assets/:id` accepts `holdingAccountId: uuid | null`. Checked only when it differs from the stored value: a non-null value must be offered by `accountChoices(accounts, { list: 'holdingAccount', accountId: id, currency: stored.currency, selectedId: stored.holdingAccountId })` (so the account itself is refused in 400, never left to the CHECK's 23514), and the account after the patch must be `own` and separated; else 400 `ERR_BUSINESS_RULE_VIOLATION` `{ rule: 'this holding account cannot be chosen' }`. `null` is always accepted. Helper `assertHoldingAccount` in `side-accounts.ts`. No cache invalidation, no recalculation: the link changes no total.
- `GET /v1/budgets/:id/earlier-separated-movements` → `createSuccessResponse(z.array(earlierSeparatedMonthSchema))`, `earlierSeparatedMonthSchema = { budgetId, month, year, separatedAccounts: SeparatedAccountMovements[] }`. For every budget of the caller strictly before `:id`'s month, newest first; per separated account (archived included), its prévisions that are unchecked or hold an unchecked real, the reals of those prévisions (all, pointed or not, so the value move of pointing a prévision is right), and its unchecked free movements; accounts with nothing left are omitted, months with nothing left are omitted. 404 for an unknown or another user's budget. Not cached (read at comparison opening and after a pointing). Use case `ListEarlierSeparatedMovementsUseCase` (budget module) reads `fetchAllBudgetsForRollover`, `fetchSideAccounts`, and a new `fetchSeparatedMovements(budgetIds, separatedIds)` (decrypted, as `fetchBudgetData`); filtering lives in a pure function `earlierSeparatedMonths` next to `separatedSections`.

Phase 7:

- `assetCreateSchema.holdingAccountId: z.uuid().optional()`: checked by `assertHoldingAccount` with the creation's own fields (no `accountId`, no stored value): the new account must be `own` and separated, and the holder offered by the `holdingAccount` list in its currency; else 400 `{ rule: 'this holding account cannot be chosen' }`. Passed to `p_holding_account_id`.
- `assetCreateSchema.fundedFromBudget: z.boolean().optional()` in the schema, but **required exactly when the question applies**: `offersBudgetFunding({ fundedFromAssetId, currency, baseCurrency })` with the user's currency (`userRepo.findSettings().currency`) true and the field absent → 400 `{ rule: 'say whether this money already counts in the budget' }`; the field present while the question does not apply → 400 `{ rule: 'budget funding needs a source account in the budget currency' }`. No API default: an installed app never sends a funded creation (`git show v0.67.0:shared/schemas.ts` has no `fundedFromAssetId`; the field exists only on this unreleased branch), so requiring the answer breaks no client, and a default would bring back the silent double count the question prevents.
- The budget is the current period's (`getBudgetPeriodForDate(…)`, as `get-asset-history.use-case.ts:77-81`), found by a new `AssetRepositoryPort.findBudgetId(month, year)`; none → 400 `{ rule: 'no budget this month' }`, nothing written.
- After the RPC with `p_funding_budget_id`: `budgetRecalculation.recalculate(budgetId)`, and `cacheService.invalidateForUser(user.id)` in a `finally`, so a failed recalculation never leaves the 30 s cached month without the line. A recalculation failure after the commit is logged and rethrown as `ASSET_CREATE_FAILED` with `partialFailure: true` (the line is written, the next recalculation fixes `ending_balance`), as `update-asset.use-case.ts:70-87`.
- `false`: unchanged (PUL-393 CA11), plus the holding link when sent.

### `shared/src/calculators/account-sides.ts` and Swift twins

```ts
// AccountListRequest gains:
| { list: 'holdingAccount'; accountId?: string; currency: SupportedCurrency; selectedId?: string | null }
// own = active own accounts of the budget side in `currency`, never `accountId` itself (absent at creation), input order,
//       plus `selectedId` when it is one of them archived (shown as stored);
// owe and separated always empty.

/** The active separated own accounts whose money is on one of `holdingIds`, input order kept. */
export function accountsHeldOn<T extends Pick<Asset, 'id' | 'direction' | 'archivedAt' | 'separatedFromBudget' | 'holdingAccountId'>>(
  accounts: readonly T[], holdingIds: readonly string[]): T[];

/** « Cet argent compte-t-il déjà dans ton budget ? » shows only for a funded account in the budget's currency (phase 6). */
export function offersBudgetFunding(input: {
  fundedFromAssetId: string | null | undefined; currency: SupportedCurrency; baseCurrency: SupportedCurrency;
}): boolean;
```

Swift: `AccountListRequest.holdingAccount(accountId: String?, currency:, selectedId:)` and `AccountSides.accountsHeldOn(_:holdingIds:)` in `AccountSides.swift`; `AccountSides.offersBudgetFunding(fundedFromAssetId:currency:baseCurrency:)` in `AccountSides+Transfer.swift`.

### `shared/src/calculators/account-reconciliation.ts` and Swift twin

```ts
/** The unchecked separated accounts worth exactly the gap, in cents; none when the gap is 0 (decision C). */
export function gapMatchingAccounts<T extends Pick<Asset, 'id' | 'latestValue'>>(
  gap: number, offered: readonly T[], chosenIds: readonly string[]): T[];

/** What the bank shows for a budget account that holds separated money: its value plus theirs (decision A). */
export function bankBalance(account: Pick<Asset, 'latestValue'>, held: readonly Pick<Asset, 'latestValue'>[]): number;
```

`assertHoldingAccount` (phase 2, `side-accounts.ts`) takes the shape of `assertFundingAccount`: `(loadAccounts, { holdingAccountId, accountId?, currency, direction, separatedFromBudget, selectedId? }, context)`, so the update (phase 2) and the creation (phase 7) share it.

The header comment of `rankedPointingCandidates` (« Previous months are closed by the month-end recap, never here ») becomes: the budget side offers only the month; a chosen separated account's earlier unchecked movements may be passed in its `separated` lists (decision D). Swift twins `gapMatchingAccounts` and `bankBalance` in `AccountReconciliation.swift`, header list of mirrored functions updated.

### Apps, phases 3 to 5 (PUL-391)

- Separated account's edit form (flag `net_worth` on, account `own` and separated, edit only): field « Son argent est sur » listing « Aucun » then `accountChoices({ list: 'holdingAccount', accountId, currency, selectedId: stored })`; hint « Le compte du budget où cet argent se trouve à la banque. ». Sends `holdingAccountId` only when changed (iOS tri-state `String??`, as `BudgetLine.swift:196`); never sent with « Compter dans mon budget du mois » set back to yes (the database clears it).
- « Modifier » of an `own` budget-side account with `accountsHeldOn(assets, [id])` non-empty: value label « À la banque », prefilled `bankBalance` (absolute value, « Solde négatif (découvert) » checked when negative), then one line « Dont {nom} −{valeur} » per held account and « Pour ton budget {montant} » from `bankBreakdown({ totalCents: typed, realizedBalance: 0, chosen: held })`; saving writes a snapshot of `forBudget` only when it differs from `latestValue`. Only while « Compter dans mon budget du mois » stays yes: switched to no in the same edit, the account releases what it holds (phase 2 trigger), so the field goes back to the plain value. Without held accounts the form is unchanged.
- Comparison: chosen at opening = `accountsHeldOn(separated, rowAssetIds)`; adding a row on an account (or switching a free row to it) adds what it holds; removing the row or switching it away removes what it held; « Choisir » can still uncheck each. iOS and Android restore a lock-time draft's own choice, never re-seeded.
- Decision C under the gap, compare step only: one line per `gapMatchingAccounts(gap, separated, chosenIds)` match, « {nom} vaut {montant} : son argent est sur ce compte ? » (one balance row) or « … sur un de ces comptes ? » (several), button « Oui, le retirer » adding it to the chosen ones (then the chosen values are re-read, as after « Choisir »). iOS with amounts hidden: « {nom} a la valeur de l'écart : son argent est sur ce compte ? ».
- Decision D: at opening, when « Choisir » offers at least one account, read `GET /v1/budgets/:budgetId/earlier-separated-movements`; its sections are appended to `separatedAccounts` before `rankedPointingCandidates` / `chosenUncheckedMovements`; an earlier row reads « {nom}, {mois} » (year added when it differs from the compared month's), a prévision's detail line is empty (never « Prévue ce mois »), a movement keeps its date. Pointing one calls the toggle route by id, removes it locally, then re-reads the earlier list and the chosen values. A failed read shows no earlier rows and blocks nothing.

### Apps, phases 8 to 10 (PUL-393)

- Creation form, as soon as the new account is `own` and « Compter dans mon budget du mois » is off (flag on): field « Son argent est sur », same list as in edit without `accountId` (`{ list: 'holdingAccount', currency }`), « Aucun » by default. Order under the setting: « Cet argent est sur un de tes comptes ? » and its sentence, then the B question when it applies, then « Son argent est sur ». Choosing a source sets the field to that source (always offered: `creationSource` lists `own`, active, budget-side accounts in the new account's currency, a subset of `holdingAccount`); the user can still change or clear it; un-choosing the source leaves the field as it is.
- Once « Cet argent est sur un de tes comptes ? » names an account and `offersBudgetFunding` is true: question « Cet argent compte-t-il déjà dans ton budget ? », two choice rows « Oui » then « Non », **none selected**, each with its effect line under it (« Oui »: « Je le note en Dépense ce mois-ci : ton disponible baisse de {montant}. », « Non »: « Ton disponible ne bouge pas », each platform's existing key). « Ajouter » (the creation button of all three apps, `netWorth.form.add` on the web, `netWorth.form.create` on Android, « Ajouter » on iOS; the drivers' « Créer ») stays disabled until one is chosen. The existing « Compte courant passera de 5 000 à 2 000 » stays. Changing or clearing the source clears the answer.
- Payload: `holdingAccountId` when the field names an account; `fundedFromBudget: true | false` whenever the question is shown, never otherwise. After a « Oui » creation the budget data is refreshed: web invalidates `['budget']`, iOS `notifyBudgetDataMutation`, Android invalidates the budget queries.

### Shared case set (same numbers in the TS specs and their Swift twins)

Dataset: Compte pro (own, budget, CHF, 5 000), Revolut (own, budget, CHF, 200), Livret EUR (own, budget, EUR), Carte (owe, budget, CHF), Ancien compte (own, budget, CHF, archived), Chantier Dupont (own, separated, CHF, 20 000, holding Compte pro), Compte commun (own, separated, CHF, 3 000, no holding).

1. `holdingAccount` CHF for Chantier Dupont → own [Compte pro, Revolut]; for Compte pro itself → [Revolut]; with `selectedId` Ancien compte → [Compte pro, Revolut, Ancien compte]; separated and owe empty; EUR → [Livret EUR].
2. `accountsHeldOn(all, [Compte pro])` → [Chantier Dupont]; `[Revolut]` → []; Chantier Dupont archived → []; Chantier Dupont back in the budget (`separatedFromBudget` false, stale link) → [].
3. `gapMatchingAccounts(20 000, [Chantier Dupont, Compte commun], [])` → [Chantier Dupont]; with Chantier chosen → []; gap 3 000 → [Compte commun]; gap 0 → []; gap 19 999.99 → []; Compte commun at −500 and gap −500 → [Compte commun].
1b. `holdingAccount` CHF at creation (no `accountId`) → [Compte pro, Revolut].
4. `bankBalance(Compte pro 5 000, [Chantier 20 000]) = 25 000; `[]` = 5 000; held at −500 = 4 500; 0.1 + 0.2 cents-exact.
5. `bankBreakdown({ totalCents: 2 600 000, realizedBalance: 0, chosen: [Chantier 20 000] }).forBudget` = 6 000; total 1 500 000 → −5 000.
6. Decision D: `rankedPointingCandidates(−3 000, [], [], { accounts: [Chantier], budgetLines: [], transactions: [Carreleur 3 000, October, unchecked, account Chantier], … })` → one candidate, `remainingGap` 0; `chosenUncheckedMovements` lists it; the same movement on Compte commun (not chosen) → no candidate.
7. Phase 6: `offersBudgetFunding` CHF/CHF with a source → true; no source → false; EUR/CHF → false.

### UI text (each platform's own catalog; same French everywhere)

| Where | French | Notes |
| ----- | ------ | ----- |
| Separated account form (edit and creation), field | Son argent est sur | Web `netWorth.form.holdingAccount`, Android `netWorth.form.holdingAccount`, iOS key = French |
| Field, none | Aucun | Existing « Aucun » key of each picker |
| Field, hint | Le compte du budget où cet argent se trouve à la banque. | |
| Modifier, value label | À la banque | Reused comparison key |
| Modifier, lines | Dont {nom} · Pour ton budget | Reused comparison keys |
| Comparison, C, one row | {nom} vaut {montant} : son argent est sur ce compte ? | |
| Comparison, C, several rows | {nom} vaut {montant} : son argent est sur un de ces comptes ? | |
| Comparison, C, iOS hidden amounts | {nom} a la valeur de l'écart : son argent est sur ce compte ? | iOS only: the web and Android compare steps do not mask |
| Comparison, C, button | Oui, le retirer | |
| Comparison, D, row | {nom}, {mois} / {nom}, {mois} {année} | Month from the platform formatter, never literal |
| Creation, B | see the four-language table below | |

Decision B in the four languages (web and Android catalogs, `Localizable.xcstrings`). The « Non » line reuses each platform's existing key, whose English differs: web `movementEffect.available.same` ("Your available doesn't move"), Android `budgets.impact.neutral` and the iOS key « Ton disponible ne bouge pas » ("Your available amount doesn't change"); the « Oui » line follows the same English word per platform ("available" on the web, "available amount" on Android and iOS, as `movementEffect.available.down` and `budgets.impact.over`):

| Text | fr | en | de | it |
| ---- | -- | -- | -- | -- |
| Question | Cet argent compte-t-il déjà dans ton budget ? | Does this money already count in your budget? | Zählt dieses Geld schon in deinem Budget? | Questi soldi contano già nel tuo budget? |
| Choice 1 | Oui | Yes | Ja | Sì |
| Effect of choice 1 | Je le note en Dépense ce mois-ci : ton disponible baisse de {montant}. | I record it as an expense this month: your available (amount) drops by {amount}. | Ich trage es diesen Monat als Ausgabe ein: dein Verfügbares sinkt um {amount}. | Lo registro come spesa questo mese: il tuo disponibile scende di {amount}. |
| Choice 2 | Non | No | Nein | No |
| Effect of choice 2 | Ton disponible ne bouge pas | Your available doesn't move (web) / Your available amount doesn't change (Android, iOS) | Dein Verfügbares ändert sich nicht | Il tuo disponibile non cambia |
| Field | Son argent est sur | Its money is on | Sein Geld liegt auf | I suoi soldi sono su |
| Field hint | Le compte du budget où cet argent se trouve à la banque. | The budget account where this money sits at the bank. | Das Budgetkonto, auf dem dieses Geld bei der Bank liegt. | Il conto del budget dove si trovano questi soldi in banca. |

The other English, German and Italian texts are written with the same meaning; « pointé » for movements, « cocher » only for the « Choisir » list; `pnpm test:lexicon` checks the forbidden words.

## Decision traceability

| Decision | Planned in | Proof |
| -------- | ---------- | ----- |
| A, link stored, set and changed in the separated account's form | 1, 2, 3, 4, 5 | pgTAP `holding_account.sql`, `holding-account.integration.spec.ts`, form specs per app, phase 11 by hand |
| A, only budget-side accounts offered | 1, 2 | case 1, PATCH refused 400 |
| A, host deleted or account no longer separated | 2 | pgTAP: deleted → null, holder separated → cleared, held back in budget → cleared |
| A, chosen at creation, prefilled by the funding source and changeable | 6, 7, 8, 9, 10 | case 1b, `funded_from_budget.sql`, `funded-from-budget.integration.spec.ts` (Chantier Dupont 20 000 created on Compte pro), form specs, phase 11 |
| A, « Modifier » 25 000 → « dont Chantier Dupont 20 000 », stores 5 000 | 1, 3, 4, 5 | cases 4 and 5, form specs, phase 11 |
| A, picking a host auto-checks its separated accounts, still uncheckable | 1, 3, 4, 5 | case 2, comparison specs |
| A, user data, encryption consistent | 2 | id in clear like `account_id`; no amount added |
| B, question and both answers, no default, « Ajouter » disabled until answered | 6, 7, 8, 9, 10 | case 7, `funded_from_budget.sql`, integration spec (400 without an answer), form specs, phase 11 |
| C, warning and way to check | 1, 3, 4, 5 | case 3, compare step specs |
| D, earlier unchecked movements with month, never future | 1, 2, 3, 4, 5 | case 6, `earlier-separated-movements.integration.spec.ts`, specs |
| E, nothing attached by default | 2 | pgTAP: seed has zero non-null links after migration |

## Installed apps until the forced update

- `v0.67.0` apps ignore `holdingAccountId` in responses (no strict parse on the asset record: `assetRecordSchema` is a plain `z.object`, iOS decodes by keys). Phase 11 checks it.
- Their « Modifier » still writes the typed value whole: a user who types the bank balance of a holder on an old app records the separated money twice. Accepted until the forced update (`docs/VERSIONING.md:140` gets one line).
- A « Oui » creation made on a new app shows on an old app as an ordinary pointed Dépense « Chantier Martin » with its « Versée sur ».
- `fundedFromBudget` is required by the API when the question applies: safe, because no installed app sends a funded creation (`v0.67.0` has no `fundedFromAssetId`). The choice is enforced both in the apps (« Créer » disabled) and in the API (400).
- The earlier-months route is new: old apps never call it.

## `docs/BUSINESS_RULES.md` updates

- Line 22: « … moins la valeur à jour de chaque compte séparé que je choisis … » gains: the accounts whose stored « Son argent est sur » is one of the compared rows start checked; « Choisir » can uncheck them.
- Line 23: « Sont proposés au pointage les éléments non pointés du mois côté budget, plus les mouvements des comptes séparés choisis » becomes « … plus les mouvements non pointés des comptes séparés choisis, du mois et des mois précédents (« Carreleur, octobre »), jamais d'un mois à venir ; le côté budget ne propose que le mois ».
- Line 24: add the warning: when the gap equals exactly the value of an unchecked separated account, the comparison asks whether its money is on the compared account (« Oui, le retirer »).
- Line 61: « Seuls le nom, le type, le lien avec Pulpe et l'archivage se modifient ensuite » adds « et, pour un compte séparé, « Son argent est sur » ».
- New bullet after line 69: « Son argent est sur » (`holding_account_id`) on a separated `own` account names a budget-side `own` account, active, same currency; it is chosen at creation (prefilled by « Cet argent est sur un de tes comptes ? ») or in « Modifier »; nothing is set by default; the database clears it when the separated account comes back into the budget, when the holder leaves the budget, and when the holder is deleted; archiving keeps it. Example with Compte pro 5 000 and Chantier Dupont 20 000.
- Line 72 rewritten: « Création de … » is the line between the two sides when the money did not count in the budget; with « Cet argent compte-t-il déjà dans ton budget ? » on « Oui », the creation writes instead a pointed one-off Dépense « Versée sur » the new account, from the source, in the current month (example Chantier Martin 3 000: Compte courant 2 000, Chantier Martin 3 000, disponible −3 000), only in the budget's currency; the question has no default answer and must be answered to create. « Son argent est sur » is prefilled with the source, still changeable. The « Limite acceptée » sentence goes.
- Line 75: « Modifier » of an account that holds separated money asks « À la banque » and records « Pour ton budget ».
- Line 76: the comparison's rows and the auto-checked accounts.
- Line 87: « les apps installées avant l'epic … » adds that their « Modifier » records the typed bank balance whole.
- `backend-nest/supabase/tests/README.md`: rows for `holding_account.sql` and `funded_from_budget.sql`, `separated_account.sql` row mentions the 11-parameter signature.

## Conflicts with existing code or rules

1. **PUL-391 CA6, second half** (« le choix ne vaut que pour cette comparaison, la suivante démarre sans rien de choisi », web comment `reconcile-accounts-dialog.ts:215`, iOS `ReconcileAccountsFlow.swift:67`, Android `reconcile-draft.ts:13`) vs A's auto-check. Resolved by keeping the choice unstored and seeding it from the stored link at every opening: an unlinked account still starts unchecked.
2. **Epic rejected option** « savoir sur quel compte bancaire est l'argent » vs A, which now stores it. Applied only to « Modifier » and the comparison's starting choice; nothing else reads it (no display on « Mon patrimoine », no value change).
3. **PUL-393 rule and BUSINESS_RULES:72** (« « Création de … » est la seule ligne entre les deux côtés » and « Limite acceptée : le disponible ne bouge pas ») vs B. Line 72 is rewritten in phase 7.
4. **Formula mirror rule** (`.claude/rules/00-architecture/formula-mirrors-ts-swift.md`) forces the Swift twins and `Asset.swift`'s field into the shared phases 1 and 6, not the iOS phases.
5. **Value rule « strictement après la saisie », read at the millisecond** (`account-value.ts:136-152`) vs B: a Dépense checked at the entry's instant would not count for the new account. Shortcut: checked 1 ms after, in the same transaction. Side effect vs PUL-393 CA11 (« seule la ligne apparaît dans l'historique »): with « Oui », the new account's history shows the starting entry 0 then the Dépense +3 000 (`assetHistory` hides the starting entry only while a creation line exists, `asset.formulas.ts:236-240`).
6. **Epic note « les triggers ne vérifient que ce qui ne dépend pas du côté »** vs the two clearing triggers. They clear, never refuse, as `clear_default_account_on_separation` already does on the side change.
7. **Earlier plans wrote `database.types.ts` by hand**; this plan generates it (owner's constraint). The reset wipes the local database; this session owns the local stack.
8. **B in a foreign currency** would need a rate for the budget's Dépense; restricted to the budget's currency (`offersBudgetFunding`), the question is absent otherwise.
9. **iOS `Encodable` omits `nil`**: clearing the link needs the tri-state `String??` with a hand-written `encode(to:)` (`BudgetLine.swift:196`).
10. **BUSINESS_RULES:61** lists the editable fields; the link adds one.
11. **`rankedPointingCandidates` header** says previous months are never offered; true for the budget side only after D, comment updated in phase 1.
12. **« Voir les éléments à pointer »** opens the compared month's budget, where earlier separated items are not listed; they are counted in « autres à cocher » because `chosenUncheckedMovements` reads the appended lists. Accepted: they are listed and pointable in the comparison itself.

## Choix faits seul

- The field shows only on a separated `own` account (a separated debt holds no bank money), in the edit form (phases 3 to 5) and in the creation form (phases 8 to 10, amendment 1).
- The list: active budget-side `own` accounts in the separated account's currency, plus the stored one when archived; never the account itself (it can be on the budget side while the form separates it); no debt, no separated account, no other currency.
- Clearing: holder deleted → null (foreign key); holder separated → cleared; held account back in the budget → cleared and not restored when separated again; archiving keeps; the side-change confirmation does not announce the clearing.
- « Modifier »: label « À la banque », prefill `bankBalance`, a negative result allowed (découvert), archived held accounts ignored, no « Dont » line when nothing is held; a holder separated in the same edit records its typed value whole (it no longer holds anything).
- Auto-check: from rows that name an account (free rows hold nothing); adding or removing a row updates only that row's held accounts; drafts keep their own choice.
- C: equality in cents, never a tolerance; both signs; one line per match; wording « ce compte » with one balance row, « un de ces comptes » with several; button « Oui, le retirer ».
- D: every earlier month (no limit), newest first; year shown when different; prévision detail line empty; pointed by direct toggle; local removal then re-read; a failed read is silent and blocks nothing; earlier items are never shown for an unchecked account.
- B: the question after a source is chosen, budget currency only, no default (amendment 2), « Oui » listed first, « Ajouter » disabled until answered, answer cleared when the source changes; no current budget → 400 and nothing created (the app shows its usual error); the Dépense is named after the new account, `one_off`, pointée.
- Creation field: placed after the source question and the B question; choosing a source overwrites the field with it, un-choosing leaves it.
- Not done: showing « Son argent est sur » on the « Mon patrimoine » row or detail page; a filter on old months; hiding the 0 starting entry after a « Oui » creation.

## Out of scope

- Inferring a holding account from movements, a backfill, or a suggestion (decision E).
- Changing the budget side of the comparison (decision D).
- Any Linear edit, release or merge.

## Unverified, to settle while implementing

- `budget_line` triggers accept a line written by the RPC with `asset_id` on a separated account and `account_id` on its source (PUL-392 allows the same through the API; pgTAP in phase 7 proves it).
- The toggle route of an earlier month's prévision does not refuse it (no month guard seen in `toggle-budget-line-check.use-case.ts`); phase 2's integration spec points an October prévision as well as an October movement.
- `fetchSeparatedMovements` filters by budget ids with `.in()`: if a long history hits the request length limit, the query is chunked (as other repository reads do) or filtered by the separated account ids instead.
