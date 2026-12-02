# PUL-390 planner notes

Companion of [plan.md](./plan.md): the contract the server hands to the three apps, the CA traceability, the shared case set of the announcement, and the choices the ticket does not settle. Story 1 (PUL-389) foundations are reused as they are: [its planner notes](../2026_12_01_pul-389-separer-un-nouveau-compte/planner-notes.md).

## Phases and order

1. **Shared contract** (layer A): two schemas in `shared/schemas.ts`. No migration, no calculator change, so no Swift twin.
2. **Server** (layer B): the dry-run route, the side change that recomputes `ending_balance`, the deletion that recomputes after `ON DELETE SET NULL`, the archived guard, docs.
3. **Web**, 4. **iOS**, 5. **Android** (layers C, D, E): independent of each other once 1 and 2 are done; they run in parallel.
6. **Branch gate**: whole-branch checks, the ticket replayed in the three apps, CA7 with the apps of tag `v0.67.0`.

One commit per layer, prefixed PUL-390.

## Why nothing changes in the database or in the shared calculators

- The side of a movement is never stored (story 1): it is read from `account_id` at each read. Flipping `asset.separated_from_budget` already moves every movement, template lines included, with no row rewritten.
- `ending_balance` is the month's own result and the carry-over sums the stored results of the earlier months (`BudgetFormulas.calculateRollover`). Recomputing only the months that hold a movement of the account is therefore enough: no other month's result moves.
- `account_id` is already `ON DELETE SET NULL` (`20261125120000_link_movement_to_account.sql`), and `clear_default_account_on_separation` already clears the default account (CA5).
- `movementSide`, `splitBySide`, `accountChoices` and the iOS `MonthMovements.knowing` (fixed at the end of story 1 so an account put back is forgotten) keep their behaviour.
- « Un formulaire de modification montre et garde un choix que sa liste ne propose plus » already holds after a side change in this story: « Compte » offers the separated accounts (`accountChoices`, group `separated`), so a flip never removes a stored « Compte »; the default-account list drops a separated account and the trigger clears that setting (CA5); the counterpart lists do not depend on the side before story 4, which must keep the rule; `assertAccountChoice` accepts a resent stored value. Phase 2's integration spec pins it on Carreleur after CA2.

## Contract between layers (what phase 2 exposes)

### `GET /v1/assets/:id/budget-impact?separatedFromBudget=true|false`

The figures of the announcement, computed before any write. `separatedFromBudget` is the setting about to be saved. Deleting an account is asked with `false`: once its account is gone, a movement is on the budget side, exactly as when the setting goes back to yes (the ticket's CA10 reuses the CA4 sentence).

```ts
// shared/schemas.ts
export const assetBudgetImpactQuerySchema = z.object({
  // Plain enum, like `confirmLinks`: a codec through createZodDto is untested here.
  separatedFromBudget: z.enum(['true', 'false']),
});

export const assetBudgetImpactSchema = z.object({
  movementCount: z.number().int().nonnegative(),
  firstMonth: budgetPeriodSchema.nullable(),
  lastMonth: budgetPeriodSchema.nullable(),
  currentMonth: budgetPeriodSchema,
  available: z.object({ before: z.number(), after: z.number() }).nullable(),
});
export const assetBudgetImpactResponseSchema = createSuccessResponse(assetBudgetImpactSchema);
```

- `movementCount`: the prévisions (`budget_line.account_id = id`) and the free movements (`transaction.account_id = id AND budget_line_id IS NULL`) of the account, in every month, past and future. A real attached to a prévision follows it and is not counted; template lines are not counted. `0` when the requested setting equals the stored one (nothing changes side), or when the account has no movement (CA8).
- `firstMonth`, `lastMonth`: the earliest and latest budget holding one of those movements, by `(year, month)`; both `null` when `movementCount = 0`; equal for a single month.
- `currentMonth`: the current budget period, as `get-asset-history` reads it (`getBudgetPeriodForDate(parseIsoDateLocal(formatBusinessCalendarDate()), user.payDayOfMonth)`), always present. Clients compare each named month's `year` with `currentMonth.year`.
- `available`: « Disponible à dépenser » of `currentMonth`, now and once the side changes. `null` without a budget for `currentMonth`, and when `movementCount = 0`. `before` = live result of the current month + carry-over from the stored `ending_balance` of the earlier months (what `GET /v1/budgets` and the details show). `after` = the same with the side flipped and the `ending_balance` of every affected earlier month recomputed with it, which is what the write persists.
- Errors: unknown or foreign account → 404 `ERR_ASSET_NOT_FOUND`. An archived account is answered (a deletion from the archived list needs it).
- Read only, never cached.

### `PATCH /v1/assets/:id` (existing route, new behaviour)

- When `separatedFromBudget` is sent and differs from the stored value: refuses an archived account (`archived_at` set and the patch does not carry `archived: false`) with 400 `ERR_BUSINESS_RULE_VIOLATION` (CA9); otherwise reads the budgets holding a movement of the account, writes the asset, invalidates the user cache, then recomputes `ending_balance` of each of those budgets. A recompute failure after the write answers a critical 500, like `bulk-template-line-operations` and `remove-savings-goal`.
- Unchanged value, rename, archive: as today, nothing recomputed.
- The trigger `clear_default_account_on_separation` keeps clearing the default account (CA5).

### `DELETE /v1/assets/:id` (existing route, new behaviour)

- Reads the account and, when it is separated, the budgets holding one of its movements, before deleting. After the delete (`ON DELETE SET NULL` moves them to the budget side), invalidates the user cache and recomputes those budgets. A budget-side account is deleted as today (its movements do not change side).

### Server internals (for the phase 2 executor)

- `AssetRepositoryPort.findMovementBudgets(assetId): Promise<{ budgetId: string; month: number; year: number }[]>`: one row per counted movement, two paged reads joined to `monthly_budget!inner(month, year, user_id)` like `findMonthMovements`, no amount read.
- `BudgetAvailablePreviewPort.previewAvailable({ userId, month, year, payDayOfMonth, budgetIds, sideAccounts }): Promise<{ before: number; after: number } | null>`, provided by `RecalculateBudgetBalancesUseCase` (`useExisting`) and exported by `BudgetModule` beside `BUDGET_RECALCULATION_PORT`. It reuses `fetchAllBudgetsForRollover(userId)`, `calculateEndingBalance(budgetId, sideAccounts?)` and `calculateRolloverFromBudgets`. A new port rather than a new method on `BudgetRecalculationPort`, whose many test doubles implement `recalculate` only.
- `AssetModule` imports `BudgetModule` (precedent: `SavingsGoalModule`); `BudgetModule` imports nothing that imports `AssetModule`.

### Wording (each app, from its own catalog)

| Case | Text |
| --- | --- |
| Leaving, several months | « 3 mouvements d'octobre à novembre quittent ton budget. » |
| Returning, several months | « 3 mouvements d'octobre à novembre reviennent dans ton budget. » |
| One month | « 1 mouvement de novembre quitte ton budget. » / « … revient dans ton budget. » |
| A named month not in `currentMonth.year` | « 14 mouvements de septembre 2025 à novembre quittent ton budget. » |
| Figure moves | « Ton disponible de novembre passe de 11’000 à 6’000. » |
| Figure does not move | « Ton disponible de novembre ne change pas. » |
| No budget for `currentMonth` | « 3 mouvements quittent ton budget. » (count only) |
| Default account (CA5) | the story 1 sentence « Compte courant ne sera plus ton compte par défaut. » |

French elides before a vowel (« d'octobre », « d'avril », « d'août »): iOS `ReportWording.elides`, Android `elidesMonth`, web gets the same two-key pattern. Amounts use each app's money format (de-CH, `11’000`), as story 1's effect block does.

### The shared case set (same inputs, same expected text, in the three apps' tests)

1. CA1: leaving, 3, Oct 2026 to Nov 2026, current Nov 2026, 11 000 → 6 000.
2. CA4 and CA10: returning, 3, Oct to Nov, 6 000 → 11 000.
3. One month: Carreleur alone leaving, 1, Nov to Nov, 11 000 → 12 000.
4. Year shown: leaving, 14, Sep 2025 to Nov 2026, current Nov 2026.
5. Unchanged: before = after.
6. No current budget: `available` null.
7. CA5: case 1 plus the default-account sentence.
8. Elision of the current month: current Apr, « Ton disponible d'avril … ».

## CA traceability

| CA | Phases | Where it is proved |
| --- | --- | --- |
| CA1 | 2, 3, 4, 5 | `get-asset-budget-impact` spec and integration (3, Oct to Nov, 11 000 → 6 000); announcement specs per app with case 1; cancel writes nothing (web and Android form specs, iOS at the simulator) |
| CA2 | 2, 3, 4, 5 | `update-asset` spec (recompute each budget) and integration (October `ending_balance` 0, November rollover 0, disponible 6 000, the three movements in `separatedAccounts`); apps reload the month after the save |
| CA3 | 2 | integration: value 26 000 and projection 25 000 equal before and after the flip (value rules never read the side) |
| CA4 | 2, 3, 4, 5 | integration flip back (rows as in the data set, 11 000); announcement specs case 2 |
| CA5 | 2, 3, 4, 5 | integration: `user_default_account` cleared; announcement specs case 7; settings reloaded |
| CA6 | 2, 3, 4, 5 | integration: the template's Chantier line moves into `separatedAccounts`; `prevision_account_copies.sql` (story 1) proves the copy keeps the account; apps invalidate their template caches |
| CA7 | 2, 6 | integration reads `/budgets/:id/details` for November as an installed app sums it; replay with the `v0.67.0` apps |
| CA8 | 2, 3, 4, 5 | `movementCount` 0 without movement; form specs save without announcement |
| CA9 | 2, 3, 4, 5 | `update-asset` spec 400 and no write; the three apps already hide the form of an archived account (checked, unchanged) |
| CA10 | 2, 3, 4, 5 | `remove-asset` spec (budgets read before, recomputed after) and integration (November back to 11 000, October 6 000); web and Android deletion dialog specs (announcement case 2, « Archiver plutôt » archives); iOS deletion message test, flow at the simulator |

### How CA7 is proven

An installed app (any version before the epic) reads `GET /v1/budgets/:id/details`, then computes the disponible with `BudgetFormulas.calculateAllMetrics(budgetLines, transactions, rollover)`. After the flip, the server already leaves the three movements out of `budgetLines`/`transactions` (story 1) and, with this story, the stored October `ending_balance` is 0, so `rollover` is 0. The integration spec asserts exactly that payload and that formula's result (6 000, rollover 0). Phase 6 then replays it with the iOS and Android apps built from tag `v0.67.0` against the local API of the branch (steps in phase 6; story 1 planned the same for its CA32 but has not run it yet). If a tag build fails, the integration spec stays the proof and the replay is reported as not driven.

## `docs/BUSINESS_RULES.md` updates (phase 2)

- « Continuité mensuelle »: changing an account's side, or deleting a separated account, recomputes `ending_balance` of every month holding one of its movements, so every later carry-over follows.
- « Patrimoine », the setting bullet: changing it moves every movement of the account, past months included, with no date kept; the server recomputes those months; the apps announce the figures of `GET /v1/assets/:id/budget-impact` before saving (nothing when no movement changes side); an archived account cannot change side (400).
- « Patrimoine », the archived/deletion bullet (the ticket's « ligne 70 », now line 68) and the `account_id` bullet: deleting a separated account puts its movements back in the budget (`account_id` to `null`); the server reads the months before the delete and recomputes them after; the confirmation announces the same dry-run and offers « Archiver plutôt », which keeps everything separated.

## Choix faits seul

1. **One dry-run route for the setting and the deletion, `GET /v1/assets/:id/budget-impact?separatedFromBudget=`.** Deleting a separated account moves its movements to the budget exactly like setting it to yes; the ticket reuses the CA4 sentence for CA10.
2. **No shared formatter for the announcement; the server sends structured figures and each app composes the text.** The logic is three comparisons on server data (same month, same year as `currentMonth`, before = after); the words live in three separate catalogs with their own plural, month-name and elision tools; a Swift twin of a text formatter is what the mirror rule refuses to extend to. The shared case set above keeps the three apps aligned.
3. **Without a budget for the current month, the announcement gives the count alone, months included out: « 3 mouvements quittent ton budget. »** Literal reading of « elle ne donne que le nombre de mouvements ».
4. **« With the year when it is not the current year » compares each named month with `currentMonth.year`, the pay-day-aware period, not the calendar.** The sentence names that same month for the disponible.
5. **The announcement shows the ticket's sentences, not the `ImpactBlock`.** The block would repeat the two figures the sentence already gives.
6. **The CA5 line comes from each app's story 1 condition (the default account id it already reads), not from the server.** The data is on the client already; the server clears the default by trigger.
7. **The confirmation sits inside the form: cancel returns to the form with nothing saved, on the three apps.** « J'annule : rien ne change », and the user keeps the other edits.
8. **The deletion confirmation shows the announcement, then the existing history sentence; its buttons are « Supprimer », « Archiver plutôt », « Annuler ». « Archiver plutôt » is left out for an account already archived, which still gets the announcement.** Archiving an archived account means nothing; its movements still return to the budget.
9. **The server refuses a side change on an archived account (400 `ERR_BUSINESS_RULE_VIOLATION`).** CA9 relies on the apps hiding the form, but the web detail URL of an archived account is not guarded; the API is the boundary.
10. **Months are recomputed only when the setting really changes, and on deletion only for a separated account.** Only then do totals move; it avoids recomputing every month of the default account on a rename or on the deletion of a budget account, and keeps today's deletion untouched.
11. **Every month's result is computed before anything is written; only writing the results can still fail.** A computation failure writes nothing (no partial state); an undecryptable month keeps its stored result, as `recalculate` does (preview included). A failure writing the results after the account is written answers a critical 500, the account stays.
12. **No revision token between the dry-run and the write.** The figures are read again at each opening; a write landing in between is a speculative race not worth the extra contract.
13. **`before` reads the earlier months' stored `ending_balance`, as the details and `GET /v1/budgets` do; `after` recomputes only the affected months.** The announced « before » is the figure on screen and « after » is what the write persists.
14. **The client asks for the dry-run on every save that changes the setting and on the deletion of a separated account; a count of 0 saves or deletes as today (CA8, CA10 last sentence).** The client cannot know whether the account has movements.
15. **Web: the dry-run runs inside `AssetFormDialog.submit()`; the deletion uses a new 3-action dialog of the net-worth feature.** `ConfirmationDialog` closes with a boolean and its docstring forbids hijacking `cancelText`; `LinkedDeletionChoiceDialog` belongs to the budget feature.
16. **iOS and Android: `ImpactConfirmSheet` for both confirmations; Android's gains an optional secondary choice, as iOS has.** It is each app's one confirmation of a money action, and Android already opens it over another sheet (postpone).
17. **After a side change, and after any account deletion, each app drops its budget and template caches.** Web `['budget']` and `['templates']` in `AssetApi.update$` (`delete$` already does it for every deletion); Android `budgetKeys.all` and `templateKeys.all` (the `useDeleteBudget` sweep); iOS an `AssetStore.onBudgetDataMutation` wired like `SavingsGoalStore`'s. Every deletion rather than only a separated one: the movements lose their account either way, the Android mutation only knows the id, and the web already does so. iOS `MonthMovements.knowing` re-splits sections locally but cannot know the new carry-over.
18. **Web: the detail page reloads the settings after separating, like the list page.** CA5 says the setting goes to « Aucun »; today only the list page reloads.
19. **Amounts in the app's format (`11’000`), month names in the app language, as story 1 chose for its effect block.**
20. **The announcement is titled « Séparer {nom} du budget ? » or « Remettre {nom} dans le budget ? », its button « Confirmer ».** The ticket gives only the body; the title names the action with the epic's word « Séparé du budget ».

## Unverified, to settle while implementing

- Whether iOS `TemplateDetailsView` and the other template readers reload their lines on appear or hold a cache to reset (CA6 on iOS). Checked in phase 4.
- Whether the web template details refetch on `['templates']` invalidation while mounted (ngx-ziflux `cachedResource`). Checked in phase 3 in the browser.
- The integration specs reach local Supabase through `supabase status` in the test harness: run them as story 1 did, with the pinned CLI (2.113.0) the orchestrator puts at the head of `PATH`; `bun run supabase:reset` is the only Supabase command typed.
