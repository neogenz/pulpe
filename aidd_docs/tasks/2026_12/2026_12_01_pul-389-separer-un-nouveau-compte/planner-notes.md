## PUL-389 planner notes

Companion of [plan.md](./plan.md): the contract the first two phases hand to the clients, the CA traceability, the inventories the ticket asks for, and the choices the epic does not settle.

## Phases and order

1. **Data and shared contract** (layer A): migration, `shared/schemas.ts`, the three calculators, the Swift twins (the mirror rule wants them in the same commit as the TS side).
2. **Server** (layer B): every read split by side, every server total, export, assistant, import, template lines, default-account guard, write validation, docs (BUSINESS_RULES, VERSIONING, release skill).
3. **Web**, 4. **iOS**, 5. **Android**: independent of each other once 1 and 2 are done; they can run in parallel.
6. **Branch gate**: whole-repo checks and the end-to-end replay of the ticket's data set.

Every phase is above ~300 net LOC; the brief asked for one phase per layer. If a split is wanted: phase 2 → reads (tasks 1–6) and writes/docs (7–8); each client phase → setting/picker/sections (1–3) and effect/announcements (4–6).

## Contract between layers

### Database

- `asset.separated_from_budget boolean NOT NULL DEFAULT false`. Existing accounts stay on the budget side (CA2).
- Trigger `clear_default_account_on_separation`: setting the flag to true deletes the matching `user_default_account` row (CA6). Same function as the archive trigger.
- `create_asset_with_first_snapshot(…, p_separated_from_budget boolean DEFAULT false)`: 7th parameter with a default, so 6-argument calls keep working.
- A movement's side is never stored. It is read from `account_id`, or from the prévision's `account_id` for a real attached to it (that real's own `account_id` is null).

### API (all fields camelCase, defined in `shared/schemas.ts`)

| Endpoint | Change |
| --- | --- |
| `GET /v1/assets` | each asset gains `separatedFromBudget: boolean`; the payload gains `rates: Partial<Record<SupportedCurrency, number>>` (base-currency units per foreign unit; base currency absent = 1) |
| `POST /v1/assets`, `PATCH /v1/assets/:id` | accept `separatedFromBudget` (create default `false`, update optional) |
| `PUT /v1/users/settings` | `defaultAccountId` naming a separated account → 400 `ERR_BUSINESS_RULE_VIOLATION`; archived or foreign stays 404 |
| `GET /v1/budgets/:id/details` | `budgetLines` and `transactions` hold the budget side only; `data.separatedAccounts: SeparatedAccountMovements[]` |
| `GET /v1/budgets/export` | same split per budget; `remaining` from the budget side; `separatedAccounts` per budget |
| `GET /v1/budget-templates/:id/lines` | `data` holds the budget side only; top-level `separatedAccounts: { accountId, accountName, lines: TemplateLine[] }[]` |
| import preview (attachable lines) | each line gains `separatedAccountName: string \| null` |
| `GET /v1/savings-goals/:id/deletion-impact` | each budget line gains `separated: boolean` (default `false`), so iOS leaves it out of the freed disponible |
| movement writes (create/update of budget line, transaction, template line, additive spread, bulk template operations) | an `accountId` that is set or changed and not offered by `accountChoices({ list: 'account', selectedId: stored })` → 400 `ERR_BUSINESS_RULE_VIOLATION`; resending the stored value, or `null`, is always accepted |

`SeparatedAccountMovements = { accountId: uuid, accountName: string, budgetLines: BudgetLine[], transactions: Transaction[] }`. The array lists only separated accounts that have a movement that month (archived ones included) and is sorted by `accountName.localeCompare(other, 'fr')`. Template sections follow the same order. Every new response field has `.default([])` / `.default(null)` / `.default(false)`, so a client that is ahead of the server still parses.

### `shared/src/calculators/account-sides.ts`

```ts
export type AccountSide = 'budget' | 'separated';
export type SideAccount = Pick<Asset, 'id' | 'direction' | 'archivedAt' | 'separatedFromBudget'>;

export function separatedAccountIds(accounts: readonly SideAccount[]): Set<string>;

export function movementSide(
  movement: { accountId?: string | null; budgetLineId?: string | null },
  separatedIds: ReadonlySet<string>,
  lineAccountIds: ReadonlyMap<string, string | null>, // prévision id -> its accountId
): AccountSide;

export function splitBySide<
  L extends { id: string; accountId?: string | null },
  T extends { accountId?: string | null; budgetLineId?: string | null },
>(budgetLines: readonly L[], transactions: readonly T[], separatedIds: ReadonlySet<string>): {
  budget: { budgetLines: L[]; transactions: T[] };
  separated: Map<string, { budgetLines: L[]; transactions: T[] }>; // key: accountId
};

export type AccountListRequest =
  | { list: 'account'; selectedId?: string | null }
  | { list: 'defaultAccount' };
// Stories 3 to 5 add variants (reconcile, counterpart with `kind`, creation source, transfer from/to).

export interface AccountChoices<A> { own: A[]; owe: A[]; separated: A[] } // own/owe = budget side

export function accountChoices<A extends SideAccount>(accounts: readonly A[], request: AccountListRequest): AccountChoices<A>;
export function isAccountOffered(accounts: readonly SideAccount[], request: AccountListRequest, accountId: string): boolean;
```

`splitBySide` also works on template lines (`transactions = []`). When no account is separated, it returns the same lists in the same order.

### `shared/src/calculators/movement-effect.ts`

```ts
export type EffectAccount = SideAccount & Pick<Asset, 'name' | 'currency' | 'latestValue' | 'latestRecordedAt'>; // an Asset fits

export interface EffectItem {
  type: 'budgetLine' | 'transaction';
  id?: string;                    // the stored row being edited or removed
  kind: TransactionKind;
  amount: number;                 // base currency
  accountId: string | null;
  assetId?: string | null;        // counterpart (« Versée sur / Tiré de »), compared only in story 1
  budgetLineId?: string | null;   // transaction attached to a prévision
  checkedAt: string | null;
}

export interface MovementEffect {
  available: { before: number; after: number; delta: number }; // « Disponible à dépenser », budget side
  accounts: Array<{ accountId: string; name: string; direction: AssetDirection; currency: SupportedCurrency; before: number; after: number }>; // own currency
  onceChecked: boolean; // the "after" item is unchecked: account lines go under « Une fois pointée : »
}

export function movementEffect(input: {
  ledger: { budgetLines: BudgetLine[]; transactions: Transaction[]; rollover: number }; // the month, both sides merged
  separatedIds: ReadonlySet<string>; // section accountIds of the details ∪ separated accounts loaded; right with the flag off
  accounts: readonly EffectAccount[]; // may be empty (flag off): no account line then
  rates: Partial<Record<SupportedCurrency, number>>;
  baseCurrency: SupportedCurrency;
  before: EffectItem | null; // null: creation
  after: EffectItem | null;  // null: removal (delete, postpone); a removed prévision frees its reals with its accountId, like the trigger carry_account_to_freed_transactions
  now: string;               // ISO instant an unchecked "after" is evaluated as checked
}): MovementEffect | null;   // null: amount ≤ 0, or an edit that changes none of amount, kind, account, counterpart, checked

export function templateLineEffect(input: {
  lines: readonly TemplateLine[];
  separatedIds: ReadonlySet<string>;
  before: Pick<TemplateLine, 'kind' | 'amount' | 'accountId'> & { id?: string } | null;
  after: Pick<TemplateLine, 'kind' | 'amount' | 'accountId'> | null;
}): { before: number; after: number; delta: number } | null; // the template's starting disponible
```

The value rules come from `account-value.ts`, moved unchanged from `asset.formulas.ts`: `accountSign`, `linkedAssetSign`, `linkSign`, `countedCents`, `lineEvents`, `retainedMoves`, `toCents`, `toUnits`.

### Swift twins (`ios/Pulpe/Domain/Formulas/`)

- `AccountSides.swift`: `enum AccountSides` with `separatedAccountIds(_:)`, `movementSide(accountId:budgetLineId:separatedIds:lineAccountIds:)`, `splitBySide(budgetLines:transactions:separatedIds:)`, `accountChoices(_:request:)`, `isAccountOffered(_:request:accountId:)`. It also declares `enum AccountListRequest { case account(selectedId: String?), defaultAccount }` and `struct AccountChoices { own, owe, separated: [Asset] }`.
- `MovementEffect.swift`: `struct MovementEffect` (same fields), `static func compute(budgetLines:transactions:rollover:separatedIds:accounts:rates:baseCurrency:before:after:now:) -> MovementEffect?`, `static func templateLine(lines:separatedIds:before:after:) -> (before: Decimal, after: Decimal)?`, with the value rules as private helpers. It uses Foundation only and no type from `Shared/Components`, because the widget compiles `Domain/Formulas` and `MonthLedger` already exists in the app.

Both test suites carry the same cases with the same numbers: CA5, CA7, CA12, CA15, CA16, CA17, CA18, CA24, CA25, CA26, CA27, CA28 (template), CA29 (removal), newer-entry, debt floor, archived, no rate, no separated account.

### UI text (each platform's own catalog; same French wording everywhere, no shared keys)

- Setting: « Compter dans mon budget du mois ».
- The CA1 hint, verbatim.
- « {nom} ne sera plus ton compte par défaut ».
- Badges and labels: « Séparé du budget » (badge), « Séparés du budget » (picker group), « Ne compte pas dans Disponible à dépenser ».
- Section totals: « Entrées X · Sorties Y ».
- Effect on the disponible: « Ton disponible baisse de X » / « monte de X » / « ne bouge pas ». Existing on iOS and Android, new on web.
- Figures and account lines: « A → B », « {compte} : A → B », « Reste dû sur {compte} : A → B ».
- Pending lines: « Une fois pointée : » / « Une fois pointé : ».
- Template: « Le disponible de départ du modèle ne bouge pas » / « baisse de X » / « monte de X ».
- Overspent line: « {ligne} est dépassée : le surplus sort de {compte}. » and « Ces {x} sortent de {compte}. ».
- Screen-reader reading, as one element: « Ton disponible ne bouge pas. {compte}, avant A, après B. ».

## CA traceability

| CA | Phases | Where it is proved |
| --- | --- | --- |
| CA1 | 1, 3, 4, 5 | asset form specs per platform |
| CA2 | 1 | `separated_account.sql` (default false) |
| CA3 | 2, 3, 4, 5 | net worth spec (gross 25 000), row badge specs |
| CA4 | 3, 4, 5 | form specs with the flag off |
| CA5 | 1, 2, 3, 4, 5 | `accountChoices` defaultAccount, user repository 400, settings/menu specs |
| CA6 | 1, 3, 4, 5 | SQL trigger test, form warning specs, settings reload |
| CA7 | 1, 3, 4, 5 | `accountChoices` account, picker specs |
| CA8, CA9 | 1, 2, 3, 4, 5 | existing value rules (account side-independent), details split, manual run |
| CA10 | 2 | asset history unchanged (reads `findMonthMovements`, not details); existing PUL-380 suite |
| CA11 | 2, 3, 4, 5 | `separated-sections.spec.ts`, client section specs (totals by `BudgetFormulas`) |
| CA12 | 1, 2, 3, 4, 5 | effect spec, import repository spec, prévision pickers |
| CA13 | 1, 2, 3, 4, 5 | effect spec (CA27 figures), store specs |
| CA14 | 1, 2 | `movementSide` (no account = budget), details spec |
| CA15, CA16, CA17 | 1 | effect specs (−5 000, debt 300, 790 EUR); account values from the existing rules |
| CA18 | 1, 2, 3, 4, 5 | archived kept in `separatedAccounts`, picker excludes it unless selected |
| CA19 | 2 | `fetchBudgetDataForRecalc` filter, repository spec |
| CA20 | 2 | repository (aggregates, history), tag repository, export, `get_month`, `number-concordance`; widgets and weekly recaps read the filtered lists |
| CA21 | 2, 3, 4, 5 | template lines use case, template stores; template → budget copies the account (PUL-378 SQL) |
| CA22 | 2 | `prevision_account_copies.sql` (spread copies the account), clients show the occurrences in their section |
| CA23 | 2, 3 | default account on import and assistant (PUL-378, unchanged), import grouping |
| CA24–CA28 | 1, 3, 4, 5 | effect specs and twin tests, block specs per platform |
| CA29 | 1, 4, 5 | removal case in the effect specs, iOS and Android announcement specs |
| CA30 | 3, 4, 5 | to-point specs per platform |
| CA31 | 2, 3, 4, 5 | goal progress unchanged (reads savings lines of both sides); manual run |
| CA32 | 2, 6 | split responses, replay with a published app |
| CA33 | 2 | docs only (VERSIONING pending floor, release skill step); no Railway change |

## CA32: reads of `budgetLines`, `transactions` and template lines by installed apps

Protected by the server split (the separated items move into `separatedAccounts`):

- `GET /budgets/:id/details`. iOS: `CurrentMonthStore`, `BudgetDetailsCoordinator`, `PreviousBudgetSheet`, `MonthRecapSheet`, `WidgetDataSyncService` (disponible), `BackgroundTaskService`, `WidgetSyncing`. Android: home, `budget/[id]`, `transaction-sheet` (impact), `month-recap-sheet`, the template screen impact, `weekly-recap.ts`.
- `GET /budgets/export`. iOS: `WidgetDataSyncService` (year widget `remaining`, weekly recap transactions). Android does not call it.
- `GET /budget-templates/:id/lines`. iOS: `TemplateDetailsView`, `HomeNoBudgetView`, `CreateBudgetView`, `TemplateListView`, `GoalMonthAvailability`, `EditBudgetLineSheet.loadTemplateAmount`. Android: `template/[id]`, the templates list, home-no-budget.

Filtered on the server and read as totals: `GET /budgets` and its sparse totals (`remaining`, aggregates), which feed the Android month recap (`month-recap.ts`).

Unchanged, with the reason:

- Budget deletion-impact counts: deleting the month deletes its separated movements too.
- Spread occurrences endpoint: only reachable from a line, and a separated line is hidden from old apps; CA22 puts every occurrence on the same side.
- Savings-goal endpoints: CA31 wants goals to count separated savings.
- Android `GET /transactions/:id` read-back after a write: it is a single item, not a total.

Accepted limits:

- Write responses that old apps insert into their caches (`POST /transactions` and similar). Such a movement shows in the old app's list until the next reload. The ticket already accepts that old apps can file movements into separated accounts.
- iOS `EditBudgetLineSheet.loadTemplateAmount` finds no template amount for a separated line. That line is hidden from the old app anyway.

Dead code, not touched: iOS `getBudgetLines`, `getTransactions`; web `findByBudget$`. The web always runs the current version.

## CA29: other spread and overspend texts

Changed to the block's verdict plus its account lines, or to the account name:

- iOS:
  - `MovementLinePicker` « Aucune prévision ».
  - `DeleteForecastConfirmation`, `PostponeConfirmation`.
  - `EditTemplateLineSheet+Propagation`, `SpreadExistingSheet`.
  - `MovementSheet+Question` (over line), `BudgetLineDetailPage+Hero` (overspend text; « Rattraper sur une autre prévision » hidden on a separated line).
  - `BudgetLineEditImpact` moves into the block.
  - `BudgetDetailsView` and `CatchUpPlan` ignore separated prévisions.
  - `GoalDeletionSheet` freed disponible leaves out `separated` lines; `GoalPlanApplyRecapSheet+V2` and `GoalPlanSimulatorSheet+V2` are checked in phase 4 (whether plan-written lines can carry a separated account).
- Android:
  - `movement-line-picker` `unplannedHint`.
  - `deleteNoMove`, `propagationAvailableImpact`, `overLine`.
  - Postpone impact (`movement-postpone-action`).
  - `fromMonth` / `catch-up-plan` ignore separated prévisions; `budget/[id]/line/[lineId].tsx` hides `budgets.catchUp.fromForecast` on a separated line.

Still true without change, because they read only the budget-side lists the server now sends:

- iOS:
  - `BudgetDetailsView+MovementLists`, `CheckAllConfirmation`, the `ToPointPage` hint, `RealizedBalanceSheet`.
  - `DeleteMonthMenu`, `CatchUpSheet` texts, `HomeTodoPresentation` drift lines, `MonthRecap`.
  - `SavingsWithdrawalSheet`, `GoalGenerationStopSheet` / `GoalMonthAvailability`, `CreateBudgetView` / `PlanBudgetsView`.
  - Template hero, `NotificationScheduler`, reconciliation notes, onboarding.
- Android: `deleteMonth.finality`, `home.toPoint.balanceHint`, `home.todo.drift*`, `home.recap.*`, `withdrawal.*`, `goals.stop.removeHint`, `weeklyRecap.exhausted`.

## `docs/BUSINESS_RULES.md` sections to update (phase 2)

- **« Prévisions, Réels et enveloppes »**:
  - A movement's side comes from its « Compte » alone; a real attached to a prévision follows the prévision.
  - Separated movements are excluded from « Disponible à dépenser », the checked balance, the month result and the carry-over.
  - A separated section's totals count a prévision at max(amount, its reals).
- **« Continuité mensuelle »**: `ending_balance` and the carry-over ignore separated movements.
- **« Import d'un export bancaire »**: separated prévisions are offered under their account; a row without an account takes the default account, which is never separated.
- **« Patrimoine »**:
  - The setting « Compter dans mon budget du mois » is editable (line on editable fields).
  - A separated account counts in gross and net worth.
  - The default account is never separated and is cleared when its account is separated.
  - The « Compte » groups.
  - The effect block and where its numbers come from (the shared calculator, the account value rules).

## Choix faits seul

1. **Section payload: one `separatedAccounts` array per month, sorted by name, only accounts with a movement that month.** CA11 says an account with no movement has no section; the epic says alphabetical order.
2. **Section totals are computed by each client with the existing `BudgetFormulas` income and expense totals.** These are already twins and already count « prévu compris »; a server field would go stale after each write.
3. **Template lines: a top-level `separatedAccounts` beside `data`.** It keeps `data` as the list old apps read (CA32) without changing the envelope type.
4. **Story 1 neither blocks nor recalculates a side change on an account that already has movements.** Story 2 (same branch, same release) adds the dry-run and `ending_balance` recalculation; if story 1 ever ships alone, add a 400 for that case.
5. **Counterpart lists (`assetDirectionForKind`, `isAssetOriginOffered`, `TransactionKind.assetDirection`, `AssetPickerField`) move into the shared function in story 4.** PUL-392's tech notes assign that replacement to story 4. Story 1 replaces the « Compte » list rules (`account-picker-field.ts`, `AccountPickerField`/`AssetStore.accountChoices`, Android `account-link.ts`).
6. **The Swift twins live in phase 1, not in the iOS phase.** The mirror rule wants them in the same commit as the TS calculators.
7. **`rates` added to `GET /v1/assets`.** Deriving the rate from `convertedValue / latestValue` fails when the value is 0.
8. **No change in edit mode (CA27) returns `null`, and so does an amount ≤ 0.** The block then does not render (CA24 « dès que le montant dépasse 0 »).
9. **Account lines also show when the movement carries a counterpart `assetId`.** That is the epic's rule for story 4, and the input field exists now so the signature does not change later.
10. **An unchecked movement is evaluated as checked at `now`, from the account's current `latestValue`.** CA25 shows 20 000 → 17 000 under « Une fois pointée : ».
11. **The effect starts from the account's `latestValue` and floors a debt at 0 on the final value; a move already absorbed by the floor is not recomputed.** Recomputing would need every movement since the last entry, which the clients do not have. Known limit, pinned by a test: a 200 debt repaid with 300 (value 0), then that repayment deleted, is announced 0 → 300 while the saved value becomes 200.
12. **No account line for an archived account or one without a rate.** Its value does not move (« Archivé ou sans taux, la valeur à jour est la dernière saisie »).
13. **A separated default account is refused with 400 `ERR_BUSINESS_RULE_VIOLATION`, no new error code.** No current client offers it, so a dedicated message would never be shown; old apps show their generic error and the setting does not change (CA5).
14. **Sections obey the « pointé » filter and the search; « Dépassées » and « Rattraper le dépassement » read the budget side only.** CA29 says catch-up ignores separated overspend; filters are views of the same lists.
15. **The Excel export adds one block per separated account after the month's rows, outside the `SUM` ranges.** CA20 wants the export to keep them apart from the totals.
16. **The assistant: `get_month` lists « Séparés du budget » after the totals with each account's « Entrées · Sorties »; `adjust_over_months` can find a separated line; `get_template` (through `read-templates-in-process`) lists the template's separated lines in a « Séparés du budget » block.** `search_movements` is unchanged: it lists items and adds up nothing.
17. **`update-asset` invalidates the user cache when the flag changes.** The details cache lives 30 s and would show the old side.
18. **The import preview gets `separatedAccountName`; the matching logic is unchanged.** The web needs only the account name to group the prévisions (CA12); which line a bank row matches stays as it is.
19. **The goal-stop sheets and goal availability are unchanged.** CA31: goals count separated savings.
20. **Optimistic inserts route by `movementSide`, then the existing reload brings the server truth.** Web `budget-details-store`, `dashboard-store` (`#addTransactionMutation`) and `template-line-store`, iOS stores, Android `addToBudgetDetails`. Inserting a separated movement into `transactions` would move the disponible until the reload.
21. **CA33 is a generic "pending version floor" entry in `docs/VERSIONING.md`, plus a Step 0 reminder in the release skill.** The release never touches `MIN_*` without explicit confirmation.
22. **`create_asset_with_first_snapshot` is dropped and recreated with a defaulted 7th parameter.** An overload would make 6-argument calls ambiguous; the default keeps v0.67.0 working; this forces a contract migration.
23. **Old apps' `loadTemplateAmount` limit is accepted.** The line it would look for is hidden from them.
24. **The « Séparés du budget » picker group keeps the input order, like the own/owe groups.** The epic only fixes the order of sections.
25. **The write check refuses only a choice that is set or changed; in story 1 that means an archived account.** Epic note: « seulement pour un choix qu'on pose ou qu'on change ». Separated accounts are offered by « Compte ».
26. **The default-account guard lives in the API, not in a DB trigger.** The epic says the API checks with the shared function; the only race is setting the default while separating the same account.

## Unverified, to settle while implementing

- Whether PostgREST resolves the v0.67.0 backend's 6-named-argument RPC call against the recreated 7-parameter function. `separated_account.sql` only proves Postgres resolution; phase 1 task 1 proves the PostgREST path with `POST /v1/assets` on the local API before the call changes. If it fails, keep a 6-argument wrapper instead of the default parameter.
- Whether lines written by a savings-goal plan (iOS simulator V2) can carry a separated account. Checked in phase 4 task 6.
- Whether `z.partialRecord` with `.default({})` parses an absent key on Zod 4.6.6 as expected. Checked by the shared schema test in phase 1.
- Whether every update use case listed in phase 2 already reads the stored `account_id` in its context query. Where it does not, the column is added to that select.
