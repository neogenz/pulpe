# PUL-391 planner notes

Companion of [plan.md](./plan.md): the contract the first two phases hand to the three apps, the CA traceability, how installed apps are handled, the `docs/BUSINESS_RULES.md` edits, and the choices the ticket does not settle. Stories 1 and 2 are reused as they are: [PUL-389 notes](../2026_12_01_pul-389-separer-un-nouveau-compte/planner-notes.md), [PUL-390 notes](../2026_12_01_pul-390-separer-un-compte-deja-utilise/planner-notes.md).

## Phases and order

1. **Layer A** (phase 1): shared calculators and their Swift twins, two migrations, SQL suites. Shared and DB do not depend on each other, but they ship as one layer.
2. **Layer B** (phase 2): server. It needs the phase 1 migrations for its integration spec.
3. **Layers C, D, E** (phases 3, 4, 5): web, iOS, Android. They depend on 1 and 2, not on each other, and run in parallel.
4. **Branch gate** (phase 6).

One commit per layer, prefixed PUL-391.

## Reused, never duplicated

- `asset.separated_from_budget`, `account-sides.ts` / `AccountSides.swift` (`accountChoices`, `separatedAccountIds`, `splitBySide`), `movement-effect.ts` / `MovementEffect.swift`, `account-value.ts`.
- `separatedAccounts` of `GET /v1/budgets/:id/details`: the month's movements of each separated account. Already held by the web stores, by iOS `separatedSections` and by Android `details.separatedAccounts`.
- Pointing a separated movement: the toggles « À pointer » already uses (story 1 CA30).
- `latestValue` of `GET /v1/assets`: the current value, last entry plus what was checked since.
- `accountIdForCreate`: the default-account rule for new movements.
- Story 2's dry-run, side change and recompute.

Nothing here adds a route or a response field.

## Contract between layers

### Database (phase 1)

- Trigger `stop_following_separated_account`: `BEFORE INSERT OR UPDATE OF in_pulpe, separated_from_budget ON asset`, `WHEN (NEW.separated_from_budget AND NEW.in_pulpe)`, sets `NEW.in_pulpe := false`.
  - It is the database invariant: separating a followed account turns following off (CA1), and any direct write (SQL, RPC) on a separated account stays `false`.
  - Requests through the API never reach it with `inPulpe: true` on a separated account: the API refuses them first (see API).
  - Putting the account back in the budget does not follow it again.
- One-time backfill (CA11): `template_line.account_id` and unchecked `budget_line.account_id` that are null take the owner's `user_default_account.asset_id`, except a row whose `asset_id` is that account. `transaction` is untouched.
- Migration files:
  - `20261202120000_stop_following_separated_accounts.sql`: contract, `safe-after v0.67.0`.
  - `20261202120100_movements_take_default_account.sql`: expand (no `validateExpand` rule matches an `UPDATE … FROM`).
- No column, no table, no RPC change: `database.types.ts` is unchanged.

### API (phase 2)

| Endpoint | Change |
| --- | --- |
| `POST /v1/transactions` | Without `accountId`, a free movement takes the default account, including a checked one named « Écart avec mes comptes » (or an old gap name): `isUnmarkedReconciliationGap` is gone. `accountId: null` still means no account. |
| `POST /v1/assets`, `PATCH /v1/assets/:id` | A request that sets `inPulpe: true` on an account that is separated after the request: 400 `BUSINESS_RULE_VIOLATION` (same error as `assertAccountChoice`), nothing written. Checked through the shared `reconcile` list: the account must be in its `own` or `owe`. A `PATCH { separatedFromBudget: true }` on a followed account passes and comes back `inPulpe: false` (trigger). |
| everything else | unchanged |

The apps read:

- the chosen accounts' movements from `separatedAccounts` of the month details they already load;
- their current values from `latestValue` of `GET /v1/assets`, read again after each pointing (ticket: « relit la valeur … plutôt que de la recalculer »).

### `shared/src/calculators/account-sides.ts`

```ts
export interface ReconcileListRequest {
  list: 'reconcile';
  /** The budget currency. */
  currency: SupportedCurrency;
}

/**
 * Balance lines (`own`, `owe`): the budget side's active accounts in `currency`.
 * « Choisir » (`separated`): separated `own` accounts, active, in `currency`.
 */
export function accountChoices<A extends SideAccount & Pick<Asset, 'currency'>>(
  accounts: readonly A[],
  request: ReconcileListRequest,
): AccountChoices<A>;
export function accountChoices<A extends SideAccount>(
  accounts: readonly A[],
  request: AccountListRequest,
): AccountChoices<A>;
```

Swift: `AccountListRequest.reconcile(currency: SupportedCurrency)`; `accountChoices(_:request:)` filters the same way (`Asset` already has `currency`).

### `shared/src/calculators/account-reconciliation.ts`

```ts
export interface SeparatedDeduction {
  readonly accountId: string;
  readonly name: string;
  /** The account's `latestValue`; shown negated: « Dont {name} : −value ». */
  readonly value: number;
}

/** Summed in integer cents, returned in units like `reconciliationVerdict`. */
export interface BankBreakdown {
  /** « À la banque »: the typed total. */
  readonly bank: number;
  /** One per chosen account, in the order given. Empty: the step stays as today. */
  readonly deductions: readonly SeparatedDeduction[];
  /** « Pour ton budget » = bank − Σ value. */
  readonly forBudget: number;
  /** Pulpe's side against `bank`: realizedBalance + Σ value. Feeds « trouvés » and the progress bar. */
  readonly compared: number;
  /** forBudget − realizedBalance = bank − compared. */
  readonly gap: number;
}

export function bankBreakdown(input: {
  readonly totalCents: number;
  readonly realizedBalance: number;
  readonly chosen: readonly Pick<Asset, 'id' | 'name' | 'latestValue'>[];
}): BankBreakdown;

export interface SeparatedCandidates {
  /** The chosen accounts, as `GET /v1/assets` sends them. */
  readonly accounts: readonly EffectAccount[];
  /** Every separated movement of the month, all `separatedAccounts` sections; the function keeps the chosen accounts' ones. */
  readonly budgetLines: readonly BudgetLine[];
  readonly transactions: readonly Transaction[];
  readonly baseCurrency: SupportedCurrency;
  readonly now: string;
}

export function rankedPointingCandidates(
  gap: number,
  budgetLines: readonly (FormulaLines[number] & { readonly sourceSavingsGoalId?: string | null })[],
  transactions: readonly (FormulaTransaction & { readonly id: string })[],
  separated?: SeparatedCandidates,
): RankedPointingCandidate[];
```

How a candidate is ranked:

- Only separated items whose account (the prévision's account for an allocated real) is chosen are kept: `splitBySide(…, chosen ids).separated`. The CA8 filter lives here, not in the apps.
- Its effect is the move of the checked balance (today's rule, budget side) plus the move of the chosen accounts' values.
- The value move is read from `movementEffect` with:
  - `before` = the unchecked item and `after` = the same item checked at `now`;
  - `ledger` = budget lists ∪ kept separated lists, `rollover: 0`, `separatedIds` = chosen ids, `rates: {}`;
  - an allocated real's `EffectItem` carries its prévision's `assetId`, otherwise `touches()` skips the counterpart account.
- `remainingGap = gap − effect`, and today's ranking applies.
- Separated items are offered after the budget's, under the same filters: unchecked, and not a goal withdrawal.

Without `separated`, nothing changes.

Each app plugs the breakdown into its own comparison builder (web and Android `buildComparison`, iOS `ReconcileAccountsFlow.comparison`):

- `onAccounts` = `bank`;
- `gap` and `compared` come from the breakdown;
- `realized` stays the checked balance;
- `matchedBreakdown` reads `realized`;
- the gap note and the adjustment amount read `gap`.

Swift twins live in `AccountReconciliation.swift`: `bankBreakdown(totalCents:realizedBalance:chosen:) -> BankBreakdown`, and `rankedPointingCandidates(gap:lines:transactions:separated:)` with `struct Separated { accounts: [Asset]; lines: [BudgetLine]; transactions: [Transaction]; baseCurrency: SupportedCurrency; now: Date }`. Each value move goes through `MovementEffect.compute`.

### Shared case set (same numbers in `account-reconciliation.spec.ts`/`account-sides.spec.ts` and `AccountReconciliationTests`/`AccountSidesTests`)

| # | Input | Expected |
| --- | --- | --- |
| 1 | CA3: 25 000 typed, realized 5 000, Chantier 20 000 chosen | bank 25 000, deduction 20 000, forBudget 5 000, compared 25 000, gap 0 |
| 2 | CA4: Chantier and Compte commun 3 000 chosen | forBudget 2 000, gap −3 000 |
| 3 | CA4 undone: Compte commun removed | forBudget 5 000, gap 0 |
| 4 | CA5: Chantier `latestValue` 15 000 | deduction 15 000 |
| 5 | Overdraft: separated own −500 chosen, 25 000 typed | forBudget 25 500 |
| 6 | No chosen account | forBudget = bank, gap = bank − realized |
| 7 | CA8: 22 000 typed, Chantier 20 000 chosen, Carreleur expense 3 000 unchecked on Chantier | gap −3 000; Carreleur ranked with remainingGap 0 |
| 8 | Unchosen account's unchecked movement, passed in `separated` lists | never ranked (filtered by the shared function) |
| 9 | Budget Épargne 500 « Versée sur » chosen Chantier, unchecked | effect −500 + 500 = 0, never ranked |
| 10 | Separated prévision 1 000 with a checked real of 400, unchecked | effect −600 |
| 11 | `reconcile` list on the data set plus a separated debt, an archived separated own, a separated own in EUR, a budget debt | own [Compte pro], owe [budget debt], separated [Chantier, Compte commun] |
| 12 | Budget prévision Épargne 500 « Versée sur » chosen Chantier, with an unchecked real of 200 | the real's effect −200 + 200 = 0, never ranked |

### UI text (each platform's own catalog; same French everywhere)

New:

- « Une partie de cet argent est à un compte séparé ? »
- « Choisir »
- Sheet title « Comptes séparés »; hint « Coche ceux dont l'argent est sur un compte que tu compares. »; button « OK ».
- Step 2: « À la banque », « Dont {nom} », « Pour ton budget ».
- Failure: « Comparaison faite, mais je n'ai pas pu retenir tes comptes. » It replaces web `balancesNotSaved`, Android `home.reconcile.followFailed` and the iOS toast of `ReconcileAccountsSheet+LinkedAccounts`.

Removed:

- « Mis à jour dans Mon patrimoine, où il vaut aujourd'hui … »: web `linkedCaption`, iOS `followedCaption`.
- « Mis à jour dans Mon patrimoine. »: Android `linkedCaption`.
- « Mis à jour avec ce que tu tapes »: `fromNetWorthHint`, iOS `ReconcileAddAccountSheet`.

Unchanged:

- « Dans Pulpe, déjà coché ».
- The gap sentences « Tes comptes ont {x} de moins/plus que Pulpe ».
- « Écart avec mes comptes ».

## CA traceability

| CA | Phases | Where it is proved |
| --- | --- | --- |
| CA1 | 1, 2, 3, 4, 5 | `reconcile` list (case 11, both suites); trigger in `separated_account.sql`; `assertFollowable` specs (`side-accounts.spec.ts`, update and create use cases); integration spec (separate a tracked account → `inPulpe: false`, back → still false, `PATCH { inPulpe: true }` and a followed separated create → 400, nothing written); list and prefill specs per app; « · à la comparaison » reads `inPulpe` (unchanged code) |
| CA2 | 1, 3, 4, 5 | `separated` empty → no question; flag off → `netWorth`/`linked` null → no question; specs per app |
| CA3 | 1, 3, 4, 5 | case 1; comparison specs per app; replay |
| CA4 | 1, 3, 4, 5 | cases 2, 3; gap sentence unchanged; comparison specs per app |
| CA5 | 1, 2, 3, 4, 5 | case 4; integration (Menuisier → `latestValue` 15 000); apps read assets fresh at opening |
| CA6 | 3, 4, 5 | chosen ids in comparison state only (lock-time draft of the same comparison on iOS and Android); never in `links`; next-comparison specs |
| CA7 | 1, 3, 4, 5 | case 11; sheet specs |
| CA8 | 1, 2, 3, 4, 5 | cases 7, 8, 9, 10, 12; integration (Carreleur → value moves by 3 000); apps re-read assets after each pointing; candidate specs per app |
| CA9 | 3, 4, 5 | link plan without snapshots, texts removed, failure text; specs per app |
| CA10 | 2, 3, 4, 5 | `create-transaction` spec inverted; integration (Compte pro 4 940, disponible −60; `null` and no default → 5 000); gap request specs per app |
| CA11 | 1, 2 | `default_account_backfill.sql` (migration replayed twice); integration (Loyer on Compte pro pointed → 3 500) |

## Installed apps until the forced update (ticket CA9, CA10 notes)

The forced update is already planned by `docs/VERSIONING.md` (PUL-388 entry, which names the typed balances).

- **v0.67.0 apps** (net worth, before the epic):
  - They still show separated accounts as balance lines and write each typed balance as a snapshot when the comparison ends.
  - Accepted limit until the forced update (same family as story 1 CA32/CA33): when one of them adds a separated account as a balance line, the end of its comparison sends `PATCH { inPulpe: true }` for it and gets the 400. Their `followAccounts` stops at the first refusal, so that comparison writes no follow, no unfollow and no snapshot, and the app shows its own failure notice. The gap, noted before, stays written.
  - Flag on: they send the gap with `accountId: null`, so it stays without account. Their final snapshot then sets the value, so nothing is counted twice.
  - Flag off: they send no `accountId`, so the gap takes the default account, as for the apps below.
- **Apps before PUL-378** (iOS 1.14.x, older Android):
  - They send the gap without `accountId`, so it now takes the default account.
  - They write the snapshot afterwards. The value counts only movements checked after the last snapshot (`retainedMoves`, `since` = `latestRecordedAt`), so the gap is not counted twice.
  - Limit accepted until the forced update: a phone clock ahead of the server by more than the seconds between noting the gap and finishing would count it once more.
- Proved by the phase 2 integration spec (explicit `null`; no key then a later snapshot; the follow refusal). Replayed with a v0.67.0 app in phase 6 when it builds.

## `docs/BUSINESS_RULES.md` updates (phase 2)

Lines are the current ones; locate by text.

- **Lines 22-23** (« Comparer avec mes comptes … et à rien d'autre », « Seuls les éléments non pointés du mois … »):
  - The comparison sets the bank total, minus the current value of each separated account I choose (« Pour ton budget »), against the checked balance of the month.
  - « Choisir » offers separated `own` accounts, active, in the budget currency.
  - An overdrawn one is subtracted at its negative value.
  - The items offered for pointing: the month's unchecked items on the budget side, plus the chosen accounts' separated movements, never those of an account not chosen.
  - Pointing one moves « Pour ton budget ».
- **Line 72** (reconciliation and `inPulpe`):
  - Finishing no longer writes any snapshot. It only follows the accounts used as balance lines, and stops following the dropped ones.
  - A separated account is never a balance line, never prefilled, never followed. Separating it stops following it (trigger `stop_following_separated_account`). The API refuses to follow a separated account. Bringing it back does not follow it.
  - Choosing separated accounts is one-off.
- **Line 80** (default account):
  - Exception to « il ne réécrit jamais l'existant »: at the PUL-391 rollout, once, every template line and every unchecked prévision without account took the default account, except one whose `asset_id` is that account.
  - Checked prévisions and free movements were left as they were.
- **Line 81** (account priority):
  - Remove the gap exception: names, installed apps, « écart du rapprochement » in the `null` example.
  - The noted gap follows the common rule. Current apps send no account for it, so it takes the default account, like an imported movement, and can be changed like any movement.
  - `null` stays « Aucun ».
- **Line 82** (« Une saisie est … un solde tapé dans le rapprochement »):
  - An entry is only a value typed in « Modifier ».
  - Apps installed before the epic still write the typed balance until the forced update.
  - A movement left on « Aucun » moves no account, and the comparison does not see it (accepted limit from the ticket).

## Measurement (filled by phase 2, task 4)

Separating the default account after CA11, 36 monthly budgets with one unchecked prévision each, local Supabase:

| Step | Duration | Bounded to 6 in flight |
| --- | --- | --- |
| `GetAssetBudgetImpactUseCase` | 51-56 ms | no (under 5 s) |
| `UpdateAssetUseCase` | 62-118 ms over 4 runs, 36 results rewritten | no (under 5 s) |

The spec uses the `enc:N` encryption stub, so these times leave out real AES decryption.

CA11 backfill rows in production (read-only count by Maxime, phase 6 task 4): to fill.

## Choix faits seul

1. **One `reconcile` request serves the balance lines (`own`, `owe`) and « Choisir » (`separated`).** The epic names « Choisir » among the lists of the shared function. Taking the balance lines from the same call is how CA1 holds with no screen filter.
2. **An overload of `accountChoices` rather than `currency` on `SideAccount`.** It avoids about 80 fixture edits. The server never asks for this list, and the comparison writes no choice to validate.
3. **Pulpe's side counts the chosen values (`compared` = checked balance + Σ values), and the bank stays fixed.** « X trouvés » and the progress bar then measure a pointing on a separated account too, with `gapClosedByChecks` and `comparisonScreen` unchanged.
4. **A candidate's effect is the checked-balance move plus the chosen accounts' value moves, read from `movementEffect`.** This is the epic's single effect calculator. It also cancels a budget movement « Versée sur » a chosen account, which leaves the gap unchanged.
5. **The assets are re-read after every pointing in the comparison, not only a separated one.** A budget movement can move a chosen account through its counterpart; one rule is simpler than a test.
6. **CA1: the API refuses, the trigger keeps the invariant (decided by the coordinator, 2026-12-02).**
   - The epic's binding note: « On refuse à l'écriture ce que les listes ne proposent pas … L'API vérifie avec la fonction partagée ». `POST`/`PATCH /v1/assets` refuse `inPulpe: true` on an account separated after the request, through the shared `reconcile` list, with `assertAccountChoice`'s error.
   - The trigger stays: it turns following off when an account becomes separated, and covers any direct write. Same place as `clear_default_account_on_separation`.
   - Current apps send nothing new: they never offer a separated account as a balance line.
   - Installed apps that would follow a separated account get the refusal at the end of their comparison: accepted limit until the forced update (see Installed apps).
7. **The CA11 backfill skips a row whose `asset_id` is the default account.** This is `accountIdForCreate`'s rule; the `*_account_not_asset` CHECK would otherwise abort the migration.
8. **CA11 takes the ticket literally: past months' unchecked prévisions and goal-linked ones are included.**
   - The rule is « chaque prévision non pointée ».
   - A real already checked after the account's last entry under such a prévision now moves the default account, which is what the bank shows.
   - Goal revisions advance once.
9. **Two migrations rather than one.** The trigger needs a contract migration (`REVOKE`); the backfill is a plain `UPDATE` that the expand checker accepts. Each is tested on its own.
10. **The CA11 test replays the migration file twice (`\ir`), like `asset_dismissed_suggestion_conversion.sql`.** The migration runs once at reset, before any fixture exists.
11. **An overdrawn chosen account shows « Dont X : +500 ».** The ticket rule: it is subtracted at its negative value; the line shows the negated value with its sign.
12. **« Choisir » opens a sheet titled « Comptes séparés ».**
    - It has a one-line hint, one checkbox per account with its current value, and « OK ».
    - The chosen names show under the question, and the button keeps the label « Choisir ».
    - The ticket fixes only the question and the button. The hint carries the business rule « cet argent est aussi sur le compte que je compare ».
13. **The chosen ids live in the comparison's state.**
    - The lock-time draft of the same comparison keeps them (iOS `Draft`, Android `reconcile-draft.ts`).
    - Nothing else stores them, so the next comparison starts empty (CA6; « retenir les comptes choisis » is out of scope).
14. **The chosen set is intersected with each re-read `separated` list.** An account archived or put back in the budget meanwhile drops out.
15. **The « autres à cocher » count covers the same lists as the candidates** (budget side plus chosen sections).
16. **With the flag off, the gap request is unchanged, so a default account, if one exists, now applies.** The ticket says « Ce changement vaut pour toute comparaison ».
17. **Measure, then bound only if needed.**
    - Separating the default account after CA11 is timed on 36 months.
    - Above 5 s, `computeEndingBalances` and `persistEndingBalances` run 6 months at a time.
    - Bounding blindly would change story 2's code for no measured reason.
18. **`docs/VERSIONING.md` is unchanged.** Its PUL-388 entry already names the typed balances written by installed apps.
19. **No account name is added to a separated candidate's row.** The ticket asks only that it be offered; the row shows name and amount like the others.

## Unverified, to settle while implementing

- Production row counts for the CA11 backfill, and so its duration. No agent command may run on a linked project; the local seed bounds only the logic. Maxime runs a read-only count in the Supabase dashboard before release (phase 6 task 4).
- How the web dialog forces a fresh net-worth read: `AssetApi.cache` is stale-while-revalidate. The executor reads `asset-api.ts` and the ngx-ziflux API. Phase 3 checks it in the browser with a value changed outside the comparison.
- Whether iOS `ReconciliationChecking.items` (`store.allUncheckedItems`) already includes separated rows. The candidates resolve ids across the lists passed explicitly, so this does not block.
- Whether the v0.67.0 apps still build from the tag. If not, phase 6 records « non pilotée » and the integration spec is the proof.
