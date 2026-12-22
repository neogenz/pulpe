# PUL-393 planner notes

Story 5 of 6 of epic PUL-388, on branch `feat/pul-388-comptes-separes` (planned at `7c4c6763a`, PUL-389 to PUL-392 delivered). Sources: the Linear story PUL-393 (15 CAs), the epic PUL-388 « Notes techniques communes » and « Décisions », the PUL-389 to PUL-392 plans in `aidd_docs/tasks/2026_12/`. PUL-394 owns the explanations (form subtitle, comparison message, guides): nothing of it is planned here.

## Phases and order

- Phase 1 (shared + Swift) and phase 2 (database) are independent of each other.
- Phase 3 (API) needs both: its specs read the shared lists and value rules, its integration spec needs the table, the creation function and rekey v5.
- Phases 4 (web), 5 (iOS) and 6 (Android) touch separate packages and run in any order after phase 3.
- Phase 7 runs on the final HEAD.
- Tests first in every phase: a task's specs are written before its code and seen red on the missing code; break-then-restore additionally proves assertions that cover existing code.
- Model: phases 2 (migration, rekey) and 3 (encrypted writes, rekey payload, value engine) run on the **default model**, never `sonnet`; phases 1, 4, 5, 6 and 7 can run on `sonnet`.
- The local database is shared by every worktree (`backend-nest/supabase/config.toml:5`). The new migration reaches it with `psql -v ON_ERROR_STOP=1 --single-transaction -q -f supabase/migrations/20261202140000_asset_transfers.sql` (from `backend-nest/`, `PG*` variables of `supabase/tests/README.md`), once, as PUL-392 did; while it is still being fixed, it is tried inside `BEGIN; \i …; ROLLBACK;`. `bun run supabase:reset` only if `psql` cannot apply it, and then the phase stops and asks the conductor first (phases 2, 3, 7).
- The only Supabase command allowed locally is `bun run supabase:reset` (under the rule above): no `generate-types:local`, no `supabase gen types`, no `supabase migration up`. `database.types.ts` is written by hand, as in PUL-389 to PUL-392.
- Each phase leaves the branch green. Phase 1 adds `currency` to `SideAccount`: every TS fixture typed as `SideAccount` that breaks is fixed in phase 1, server specs and production code included (`supabase-user.repository.ts:203-231` selects and builds a `SideAccount` without `currency`); `bun test` does not type-check, so phase 1 runs `bun run type-check:full` in `backend-nest`.

## Reused, never duplicated

- Lists: `accountChoices` / `isAccountOffered` (`shared/src/calculators/account-sides.ts:157-206`, `:317-326`), Swift `AccountSides.accountChoices` (`AccountSides.swift:25-33` cases), iOS `AssetStore.accountChoices(_:)` (`AssetStore.swift:62-64`).
- Effect: the `MovementEffect` / `AccountEffect` shapes (`movement-effect.ts:57-79`) and their blocks (web `movement-effect-block.ts`, iOS `MovementImpact` + `ImpactBlock`, Android `ImpactBlock` in `impact-confirm-sheet.tsx`). `templateLineEffect` (`movement-effect.ts:174-210`) is the precedent for a third entry point.
- Value rules: `account-value.ts` (`toCents`, `toUnits`); the server value engine `asset.formulas.ts` (`computeNetWorth:53`, `assetValueCents:124`, `assetHistory:217`, `historyRank:197`) gains transfers beside `retainedMoves`, never through it (no rate conversion, no debt floor).
- Write checks: `fetchSideAccounts` / `assertAccountChoice` pattern of `backend-nest/src/common/utils/side-accounts.ts`, same lazy account read, same `ERR_BUSINESS_RULE_VIOLATION`.
- Atomic creation: `create_asset_with_first_snapshot` (`20261201120000_separate_account_from_budget.sql:32-67`), extended like PUL-389 did (DROP + CREATE, defaulted trailing parameters).
- Rekey: the v4 chain of `20261121120000_create_user_reconciliation.sql` (its comment at `:187-192` already says « a future v5 only has to re-create v4 »).
- History lines: `type: 'movement'` entries with `supersededAt` and the « Déjà compris dans ta saisie du … » legend on the three apps (web `fr.json:1692`, iOS `Localizable.xcstrings:49369`, Android `fr.json:1444`).
- Confirmations: iOS `ImpactConfirmSheet` (as `AccountDeletionConfirmation.swift:63`), Android `ImpactConfirmSheet` (`impact-confirm-sheet.tsx:216-241`), web an inline confirm step in the transfer dialog with `pulpe-movement-effect-block`.

## Contract between layers

### Database (phase 2)

One contract migration `backend-nest/supabase/migrations/20261202140000_asset_transfers.sql`, headers `-- pulpe:migration-phase contract` and `-- pulpe:safe-after v0.67.0`.

```sql
CREATE TABLE public.asset_transfer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  from_asset_id uuid,                 -- NULL once that account is deleted
  to_asset_id uuid,
  amount text NOT NULL CHECK (btrim(amount) <> ''),   -- AES-256-GCM, ENCRYPTION_PORT
  transferred_at timestamptz NOT NULL DEFAULT now(),
  is_creation boolean NOT NULL DEFAULT false,
  CONSTRAINT asset_transfer_distinct_accounts CHECK (from_asset_id <> to_asset_id),
  CONSTRAINT asset_transfer_from_fkey FOREIGN KEY (from_asset_id, user_id)
    REFERENCES public.asset (id, user_id) ON DELETE SET NULL (from_asset_id),
  CONSTRAINT asset_transfer_to_fkey FOREIGN KEY (to_asset_id, user_id)
    REFERENCES public.asset (id, user_id) ON DELETE SET NULL (to_asset_id)
);
-- indexes: (user_id, transferred_at), (from_asset_id), (to_asset_id)
-- RLS on, 4 policies TO authenticated USING/WITH CHECK ((SELECT auth.uid()) = user_id)
-- REVOKE ALL FROM anon, authenticated; GRANT SELECT, INSERT, UPDATE, DELETE TO authenticated
```

- The composite foreign keys refuse another user's account without a trigger (as `asset_snapshot`, `20261103120000_create_net_worth_tables.sql`); the column list of `SET NULL` (PostgreSQL 15+, local is 17: `config.toml:31`) keeps `user_id`.
- `create_asset_with_first_snapshot`: `DROP FUNCTION (uuid, text, text, text, boolean, text, boolean)` then `CREATE FUNCTION` with two more trailing parameters `p_funded_from_asset_id uuid DEFAULT NULL, p_funded_amount text DEFAULT NULL`; `SECURITY INVOKER`, `SET search_path TO ''`, `GRANT EXECUTE … TO authenticated`. Both or neither (else `RAISE EXCEPTION 'funding needs an account and an amount' USING ERRCODE = '22023'`). With funding, after the asset and its snapshot (`recorded_at` default `now()`), `INSERT INTO public.asset_transfer (user_id, from_asset_id, to_asset_id, amount, transferred_at, is_creation) VALUES (v_asset.user_id, p_funded_from_asset_id, v_asset.id, p_funded_amount, now(), true)`: same transaction, same `now()` as the snapshot. The six named arguments of the v0.67.0 API (`supabase-asset.repository.ts:376-383` at the tag) and the seven of the branch keep resolving; `separated_account.sql:218-225` checks the privilege on the seven-argument signature, which no longer exists after the `DROP`: phase 2 moves that check to the nine-argument one.
- Rekey v5 `public.rekey_user_encrypted_data_with_asset_transfers(p_user_id uuid, p_asset_transfers jsonb DEFAULT '[]', p_starting_amount text DEFAULT NULL, p_asset_snapshots jsonb DEFAULT '[]', p_plan_withdrawals …, p_budget_lines …, p_transactions …, p_template_lines …, p_savings_goals …, p_monthly_budgets …, p_key_check text DEFAULT NULL)`: v4's body (`20261121120000_create_user_reconciliation.sql:59-176`), plus `LOCK TABLE public.asset_transfer IN SHARE ROW EXCLUSIVE MODE` taken **after** `user_reconciliation` (order plan withdrawals → snapshots → user_reconciliation → asset_transfer in every version), a count-under-lock assertion (payload length = the user's rows, else `RAISE`), `UPDATE public.asset_transfer SET amount = x.amount FROM jsonb_to_recordset(p_asset_transfers) … WHERE id = x.id AND user_id = p_user_id` with an updated-row count check, then `key_check` last. `ALTER FUNCTION … OWNER TO postgres`, `REVOKE ALL … FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE … TO service_role`.
- v4 `rekey_user_encrypted_data_with_starting_amount` is re-created (`CREATE OR REPLACE`, same signature, owner and grant): it takes the four locks, raises `'rekey: asset transfers require v5'` (`P0001`) when the user holds a transfer, then `PERFORM`s v5 with `'[]'`. v1 and v2 already refuse a user holding a snapshot (`asset snapshot requires v3`), which every transfer owner has; v3 forwards to v4 and refuses there. No old version rewrites anything for a transfer owner.

### API (phase 3)

Routes (asset controller, `@ApiTags` as today, flag-free like the rest of `/v1/assets`):

| Route | Body | Answer |
| ----- | ---- | ------ |
| `POST /v1/assets/transfers` | `assetTransferCreateSchema` | 201 `{ success: true, data: AssetTransfer }` |
| `PATCH /v1/assets/transfers/:id` | `assetTransferUpdateSchema` | 200 `{ success: true, data: AssetTransfer }` |
| `DELETE /v1/assets/transfers/:id` | none | 200 `{ success: true }` (same shape as `DELETE /v1/assets/:id`) |
| `POST /v1/assets` | `assetCreateSchema` + `fundedFromAssetId?: uuid` | unchanged |
| `GET /v1/assets/:id/history` | unchanged | entries may carry `transfer` |

```ts
// shared/schemas.ts
export const assetTransferSchema = z.object({
  id: z.uuid(),
  fromAssetId: z.uuid().nullable(),      // null: account deleted
  toAssetId: z.uuid().nullable(),
  amount: z.number().positive(),         // in the currency of both accounts
  transferredAt: z.iso.datetime({ offset: true }),
  isCreation: z.boolean(),
});
export const assetTransferCreateSchema = z.strictObject({
  fromAssetId: z.uuid(),
  toAssetId: z.uuid(),
  amount: z.number().positive(),
  transferredAt: z.iso.datetime({ offset: true }).optional(), // absent: now
});
export const assetTransferUpdateSchema = z
  .strictObject({
    fromAssetId: z.uuid().optional(),
    toAssetId: z.uuid().optional(),
    amount: z.number().positive().optional(),
    transferredAt: z.iso.datetime({ offset: true }).nullable().optional(), // null: now
  })
  .refine((patch) => Object.keys(patch).length > 0, { error: 'Au moins un champ à modifier est requis.' });
// What a history line needs to name itself in each app, for the account whose history it is.
export const assetHistoryTransferSchema = assetTransferSchema.extend({
  label: z.object({
    kind: z.enum(['to', 'from', 'creation']),
    name: z.string().nullable(),   // null: the named account was deleted
    nameStartsWithVowel: z.boolean(), // the French rule that elides « de » into « d' »; false when name is null
  }),
});
// assetHistoryEntrySchema, movement variant: + transfer: assetHistoryTransferSchema.optional()
// assetCreateSchema: + fundedFromAssetId: z.uuid().optional()
```

- Instant: the app sends `transferredAt` only for a past day, as the start of that day in the device zone (the zone where apps already date movements); for today it sends nothing (create) or `null` (update), and the server writes its own `now()`. The server refuses `transferredAt > now` (400 `ERR_BUSINESS_RULE_VIOLATION`). An update that does not carry `transferredAt` keeps the instant (amount change).
- Write checks (`side-accounts.ts`, one read of `fetchSideAccounts`, now with `currency`):
  - create: `from` offered by `{ list: 'transferFrom' }`, `to` offered by `{ list: 'transferTo', fromId: from }`;
  - update, no account in the patch: no account check (archived or re-sided accounts keep their transfer);
  - update with an account: `isAccountOffered(accounts, { list: 'transferFrom', selectedId: fromChanged ? undefined : stored.fromAssetId }, from)` and `isAccountOffered(accounts, { list: 'transferTo', fromId: from, selectedId: fromChanged || toChanged ? undefined : stored.toAssetId }, to)`: an unchanged « De » passes as the stored choice; the stored « Vers » counts as a stored choice only while « De » is unchanged, so changing « De » re-checks the whole pair (Compte courant → Revolut, then `PATCH { fromAssetId: Chantier Dupont }` is refused: it would cross the two sides);
  - creation line (`isCreation`): only `amount`; any other key → 400;
  - `POST /v1/assets` with `fundedFromAssetId`: offered by `{ list: 'creationSource', currency, direction, separatedFromBudget, value }`, else 400.
  - Refusal message for all: `'this transfer account cannot be chosen'`; unknown or foreign transfer → 404 `ERR_ASSET_NOT_FOUND` (no new error code).
- Values (`asset.formulas.ts`): `NetWorthInput.transfers: AssetTransfer[]`, required, so no caller forgets it; `assetValueCents` adds `transferredSince(asset.id, transfers, Date.parse(asset.latestRecordedAt))` (cents, own currency, no rate, no floor) to the `retainedMoves` sum. No rate or archived: unchanged rule, last entry. `GetNetWorthUseCase` reads `repo.findTransfers({ since })` (`transferred_at >= since`, `since` = `movementsSince(assets)`); `GetAssetHistoryUseCase` reads `repo.findTransfers({ assetId })` (all of them, CA10 lists transfers before the first entry) and passes them to both its `computeNetWorth` call (`get-asset-history.use-case.ts:93-99`, the detail page's value and month-end projection) and `assetHistory`, so the value above the history equals what the history adds up to.
- History (`assetHistory(asset, snapshots, movements, rate, transfers, names)`): each transfer touching the asset appears **once**, `type: 'movement'`, `id` = transfer id, `at` = `transferredAt`, `name` the French name for installed apps, `effect` = signed amount (`null` without a rate), `supersededAt` = the first snapshot that already holds it (`!transferCounts(t, asset.id, snapshot.recordedAt)`), `null` when none, plus `transfer`. The starting snapshot of a funded account (a snapshot at the instant of a creation line whose `toAssetId` is this asset) is not listed while that line exists. Ranking and cursors unchanged (`historyRank`, rank 1 for every movement). New apps never show `name` for a transfer: they build the label from `transfer.label`.
- Naming, one rule on the server (`transferLabel(transfer, assetId, names)`, built at read so a rename follows): from the « De » account `{ kind: 'to', name: <« Vers » name> }`, from the « Vers » account `{ kind: 'from', name: <« De » name> }`, a creation line `{ kind: 'creation', name: <created account's name> }` on both accounts; `name` is `null` when the named account was deleted. The server sends it in `transfer.label` with `nameStartsWithVowel` computed by the same elision rule (first letter a vowel, accented or not; `false` when `name` is `null`), and also derives the French `name` from it for installed apps: « Virement vers {name} », « Virement de {name} », « Création de {name} », « de » becoming « d' » before a vowel, accented or not (« Virement d'Épargne »), and the fixed « Virement vers un compte supprimé », « Virement d'un compte supprimé », « Création d'un compte supprimé ».
- Each app maps `label` to its own keys (`to`, `from`, `fromElided`, `creation`, `creationElided`, and the three `…Deleted` fixed strings when `name` is `null`), picking `…Elided` when `nameStartsWithVowel` is true, with no elision logic of its own: a French user reads « Virement d'Épargne », an English user « Transfer to Revolut ». In en/de/it the `…Elided` keys hold the same text as their plain key.
- `RemoveAssetUseCase`: after `repo.delete`, the repository deletes the user's transfers whose two accounts are `NULL`.
- Cache: transfers move no budget figure; no `cacheService.invalidateForUser` call.

### `shared/src/calculators/account-sides.ts` (phase 1)

```ts
export type SideAccount = Pick<Asset, 'id' | 'direction' | 'archivedAt' | 'separatedFromBudget' | 'currency'>;

export type AccountListRequest =
  | … // account, defaultAccount, counterpart, reconcile: unchanged
  | { list: 'transferFrom'; selectedId?: string | null }
  | { list: 'transferTo'; fromId: string | null; selectedId?: string | null }
  | {
      list: 'creationSource';
      currency: SupportedCurrency;
      direction: AssetDirection;
      separatedFromBudget: boolean;
      value: number;
    };

/** « Noter un virement » on this account (CA1). */
export function offersTransfer(accounts: readonly SideAccount[], accountId: string): boolean;

export type TransferToHint =
  | { kind: 'noOtherInCurrency'; currency: SupportedCurrency }
  | { kind: 'separatedNotOffered' }
  | { kind: 'budgetNotOffered' };
/** The sentence under « Vers » (CA4 to CA7), `null` without one. */
export function transferToHint(accounts: readonly SideAccount[], fromId: string | null): TransferToHint | null;

/** « Vers » after « De » changed (CA2 prefill, CA4 swap). */
export function keptTransferTo(
  accounts: readonly SideAccount[],
  change: {
    fromId: string | null;
    toId: string | null;
    previousFromId: string | null;
    stored?: { fromId: string | null; toId: string | null };
  },
): string | null;
```

- `transferFrom`: every active `own`, both sides, every currency, budget ones in `own`, separated ones in `separated`, `owe` always empty; `selectedId` kept in its group even archived.
- `transferTo`: active `own` of the same side and currency as `fromId`, never `fromId`; empty when `fromId` is `null` or unknown; `selectedId` kept even archived or on the other side, never when its currency differs or it equals `fromId`. Callers pass the stored « Vers » as `selectedId` only while « De » is the stored « De ».
- `creationSource`: empty unless `direction === 'own'`, `separatedFromBudget` and `value > 0`; then active budget `own` in `currency` (in `own`).
- `offersTransfer`: the account is an active `own` and another active `own` shares its currency, any side (CA1, CA5, CA7).
- `transferToHint`: `noOtherInCurrency` when no other active `own` shares the currency; else `separatedNotOffered` when `from` is on the budget side and a separated active `own` shares it; else `budgetNotOffered` when `from` is separated and a budget active `own` shares it; else `null`.
- `keptTransferTo`: `fromId === toId` → `previousFromId` if `transferTo` offers it, else `null`; `toId` offered by `{ list: 'transferTo', fromId, selectedId: fromId === stored?.fromId ? stored.toId : undefined }` → kept; else the only account of that list when there is exactly one; else `null`.
- `nameStartsWithVowel(name: string): boolean`: French writes « d' » before the name (a, e, i, o, u, accented or not, œ, æ; never y: « de Yuh »). The server's transfer label and the apps' « Vers » hint (« tiré de {{name}} » / « tiré d'{{name}} ») read it; Swift `AccountSides.nameStartsWithVowel(_:)`.
- With `currency` in `SideAccount`, the reconcile overload (`:157-160`) folds into the general one.
- Swift twin (`AccountSides.swift` + new `AccountSides+Transfer.swift`): `case transferFrom(selectedId: String?)`, `case transferTo(fromId: String?, selectedId: String?)`, `case creationSource(currency: SupportedCurrency, direction: AssetDirection, separated: Bool, value: Decimal)`; `static func offersTransfer(_ assets: [Asset], accountId: String) -> Bool`; `enum TransferToHint: Equatable { case noOtherInCurrency(SupportedCurrency), separatedNotOffered, budgetNotOffered }`; `static func transferToHint(_ assets: [Asset], fromId: String?) -> TransferToHint?`; `static func keptTransferTo(_ assets: [Asset], fromId: String?, toId: String?, previousFromId: String?, storedFromId: String?, storedToId: String?) -> String?`. Swift already works on `Asset`, which carries `currency` (`Asset.swift:30`).

### `account-value.ts` and `movement-effect.ts` (phase 1)

```ts
// account-value.ts
export type TransferMove = Pick<AssetTransfer, 'fromAssetId' | 'toAssetId' | 'amount' | 'transferredAt' | 'isCreation'>;
/** −1 on its « De », +1 on its « Vers », 0 elsewhere. */
export function transferSign(accountId: string, transfer: TransferMove): -1 | 0 | 1;
/** Counts after an entry at `since`: strictly after it, or at it for the account a creation line opens. */
export function transferCounts(transfer: TransferMove, accountId: string, since: number): boolean;
/** Signed cents in the account's own currency of the transfers that count after `since`. */
export function transferredSince(accountId: string, transfers: readonly TransferMove[], since: number): number;

// movement-effect.ts
export interface AccountEffect { …; /** The entry that already holds the transfer: the line reads « déjà compris dans ta saisie du … ». */ includedIn?: string }
export interface TransferItem extends TransferMove { id?: string }
export function transferEffect(input: {
  accounts: readonly EffectAccount[];
  rates: Partial<Record<SupportedCurrency, number>>;
  baseCurrency: SupportedCurrency;
  before: TransferItem | null;   // null: a creation
  after: TransferItem | null;    // null: a removal
}): MovementEffect | null;
```

- `transferEffect` returns `null` when `after.amount <= 0` or when nothing of amount, accounts and instant changed; else `available: { before: 0, after: 0, delta: 0 }` (the blocks then say « Ton disponible ne bouge pas » without figures), `onceChecked: false`.
- Account lines: for each account of `before`/`after` that is active with a rate, `after = latestValue + (transferredSince over [after] − transferredSince over [before]) / 100`, no floor, no conversion. A line shows when the value moves; when it does not move and the account is an end of `after ?? before` that `transferCounts` says is not counted, the line carries `before === after` and `includedIn: latestRecordedAt`. Order: « De » then « Vers » (money's way), others after. A line with no `fromAssetId` or `toAssetId` simply has one account.
- Swift twin (`MovementEffect.swift` + new `MovementEffect+Transfer.swift`): `struct TransferItem { id: String?; amount: Decimal; fromAssetId: String?; toAssetId: String?; transferredAt: Date; isCreation: Bool }`, `static func transfer(accounts: [Asset], rates: [SupportedCurrency: Decimal], baseCurrency: SupportedCurrency, before: TransferItem?, after: TransferItem?) -> MovementEffect?`, `Account.includedIn: Date? = nil`; the value helpers stay private, as the other value rules (`formula-mirrors-ts-swift.md`, per function).

### Day and instant in the apps (phases 4, 5, 6)

- The date field starts on today, `max` = today, no `min`. Today → no `transferredAt` (create) or `null` (update, when the date changed to today); a past day → start of that day in the device zone as ISO (web `new Date(y, m - 1, d).toISOString()`, iOS `Calendar.current.startOfDay(for:)`, Android same as web). An edit sends `transferredAt` only when the day changed.
- The effect preview uses that same instant, `new Date().toISOString()` for today.

### Shared case set (same numbers in the TS specs and their Swift twins)

Fixtures (ids in kebab case), `now = 2026-11-12T09:00:00Z`, base CHF, rates `{ EUR: 0.94 }`:

- Compte courant: own, budget, CHF, 5 000, entry `2026-11-01T08:00:00Z`.
- Revolut: own, budget, CHF, 200, entry `2026-11-11T08:00:00Z`.
- Chantier Dupont: own, separated, CHF, 20 000, entry `2026-11-01T08:00:00Z`.
- Chantier Martin: own, separated, CHF, 3 000, entry `2026-11-12T08:30:00Z` (CA6, no funding).
- Chantier Lyon: own, separated, EUR, 1 000, entry `2026-11-05T08:00:00Z`.
- Crédit auto: owe, budget, CHF, 12 000.
- Ancien: own, budget, CHF, 300, archived.

Start of 10 November in Zurich: `2026-11-09T23:00:00Z`; of 11 November: `2026-11-10T23:00:00Z`.

Lists (`account-sides-transfer.spec.ts` / `AccountSidesTransferTests`):

1. `offersTransfer`: Compte courant, Revolut, Chantier Dupont, Chantier Martin true; Chantier Lyon, Crédit auto, Ancien false. Without Revolut and Chantier Martin: Compte courant true (Chantier Dupont is CHF, CA5), Chantier Dupont true.
2. `transferFrom`: `own` [Compte courant, Revolut], `separated` [Chantier Dupont, Chantier Martin, Chantier Lyon], `owe` []; with `selectedId` Ancien: Ancien kept in `own`.
3. `transferTo` from Compte courant: `own` [Revolut], `separated` []; hint `separatedNotOffered` (CA4).
4. Same without Revolut: three empty groups; hint `separatedNotOffered` (CA5).
5. From Chantier Dupont: `separated` [Chantier Martin]; hint `budgetNotOffered` (CA6).
6. From Chantier Lyon: empty, hint `noOtherInCurrency` EUR; from Compte courant or Chantier Dupont: never Chantier Lyon (CA7).
7. `selectedId`: Revolut moved to the separated side (story 2), from Compte courant → kept in `separated`; Ancien → kept; Chantier Lyon from Compte courant → not kept; `selectedId === fromId` → not kept.
8. `keptTransferTo`: a. De Compte courant, Vers `null` → Revolut (CA2); b. De → Revolut with Vers Revolut, previous De Compte courant → Compte courant (CA4 swap); c. De → Chantier Dupont with Vers Revolut → Chantier Martin; d. De → Chantier Lyon → `null`; e. stored Vers Revolut now separated, De unchanged → Revolut; f. same stored transfer, De → Chantier Dupont → Chantier Martin (Revolut is no longer the stored choice, the pair would cross the sides).
9. `creationSource` CHF, own, separated, 3 000: `own` [Compte courant, Revolut]; value 0, −50, `owe`, not separated, EUR → empty (CA13).

Values (`movement-effect-transfer.spec.ts` / `MovementEffectTransferTests`, `account-value.ts` having no spec of its own; server `asset.formulas.spec.ts`):

10. `transferCounts`: at > since true; at = since false; creation line at = since true for its « Vers », false for its « De ».
11. Server: CA2 transfer → Compte courant 4 400, Revolut 800, net worth unchanged; CA11 (Chantier Martin snapshot 0 at T, creation 3 000 at T) → Chantier Martin 3 000, Compte courant 2 000, net unchanged; EUR without rate → last entry.

Effects (`movement-effect-transfer.spec.ts` / `MovementEffectTransferTests`):

12. CA2: 600 Compte courant → Revolut at now: neutral available; [Compte courant 5 000 → 4 400, Revolut 200 → 800].
13. CA6: 2 000 Chantier Dupont → Chantier Martin: [Chantier Dupont 20 000 → 18 000, Chantier Martin 3 000 → 5 000].
14. CA8: accounts at 4 400 / 800, before 600 at `2026-11-12T09:00:00Z`, after 700: [4 400 → 4 300, 800 → 900].
15. CA9: accounts at 4 300 / 900, before 700, after `null`: [4 300 → 5 000, 900 → 200].
16. CA10: 600 at `2026-11-09T23:00:00Z`, then at `2026-11-10T23:00:00Z`: [Compte courant 5 000 → 4 400, Revolut 200 → 200 `includedIn` `2026-11-11T08:00:00Z`].
17. CA11: creation 3 000 from Compte courant, `toAssetId` `null`, at now: [Compte courant 5 000 → 2 000].
18. CA14: Compte courant 2 000, Chantier Martin 3 000 with entry at T, creation 3 000 at T → 3 500: [2 000 → 1 500, 3 000 → 3 500]; with a later Chantier Martin entry: Chantier Martin `includedIn`, Compte courant 2 000 → 1 500.
19. CA15: same, after `null`: [2 000 → 5 000, 3 000 → 0].
20. Overdraft: 6 000 Compte courant → Revolut: Compte courant 5 000 → −1 000 (after < 0, amber in the apps).
21. No change (same amount, accounts, instant) → `null`; amount 0 → `null`.
22. EUR: 100 Chantier Lyon → « Chantier Annecy » (own, separated, EUR, 500): [1 000 → 900, 500 → 600], never converted; without the EUR rate: no account line.
23. Archived end (edit of a transfer whose « Vers » is Ancien): no line for Ancien, Compte courant moves.

### UI text (each platform's own catalog; same French everywhere)

| Where | French | English | German | Italian |
| ----- | ------ | ------- | ------ | ------- |
| Menu entry and detail action | « Noter un virement » | « Record a transfer » | « Überweisung erfassen » | « Registra un bonifico » |
| Form title, edit | « Modifier le virement » | « Edit transfer » | « Überweisung bearbeiten » | « Modifica bonifico » |
| Fields | « Montant », « Date », « De », « Vers » | « Amount », « Date », « From », « To » | « Betrag », « Datum », « Von », « An » | « Importo », « Data », « Da », « A » |
| Submit, create | « Noter le virement » | « Record transfer » | « Überweisung erfassen » | « Registra bonifico » |
| Submit, edit | « Enregistrer » (existing key) | | | |
| Empty « Vers » | « Aucun compte possible » | « No account available » | « Kein Konto möglich » | « Nessun conto disponibile » |
| Hint CA4 | « Les comptes séparés du budget ne sont pas proposés. Pour mettre de l'argent sur l'un d'eux, ajoute dans ton budget une dépense ou une épargne versée sur ce compte. » | « Accounts separated from the budget aren't offered. To put money into one of them, add an expense or a saving paid into that account in your budget. » | with « Ausgabe », « Sparen » | with « Spesa », « Risparmio » |
| Hint CA6 | « Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, ajoute un revenu tiré de {name}. » | « Your budget accounts aren't offered. To bring this money back into your budget, add an income drawn from {name}. » | with « Einnahme » | with « Entrata » |
| Hint CA7 | « Aucun autre compte en {currency}. » | « No other account in {currency}. » | « Kein anderes Konto in {currency}. » | « Nessun altro conto in {currency}. » |
| Delete, transfer | « Supprimer le virement » / « Supprimer ce virement ? » | « Delete transfer » / « Delete this transfer? » | « Überweisung löschen » / « Diese Überweisung löschen? » | « Elimina bonifico » / « Eliminare questo bonifico? » |
| Delete, creation line | « Supprimer la ligne » / « Supprimer cette ligne ? » | « Delete line » / « Delete this line? » | « Zeile löschen » / « Diese Zeile löschen? » | « Elimina riga » / « Eliminare questa riga? » |
| Effect line, included | « {name} : déjà compris dans ta saisie du {date} » | « {name}: already in your entry of {date} » | « {name}: bereits in deiner Eingabe vom {date} enthalten » | « {name}: già compreso nel tuo inserimento del {date} » |
| Creation question | « Cet argent est sur un de tes comptes ? », first choice « Non » | « Is this money on one of your accounts? », « No » | « Liegt dieses Geld auf einem deiner Konten? », « Nein » | « Questi soldi sono su uno dei tuoi conti? », « No » |
| Creation sentence | « {name} passera de {before} à {after} » | « {name} will go from {before} to {after} » | « {name} sinkt von {before} auf {after} » | « {name} passerà da {before} a {after} » |
| Transfer icon label | « Virement » | « Transfer » | « Überweisung » | « Bonifico » |
| Read-only deleted account in the form | « Compte supprimé » | « Deleted account » | « Gelöschtes Konto » | « Conto eliminato » |
| History label `to` | « Virement vers {name} » | « Transfer to {name} » | « Überweisung an {name} » | « Bonifico verso {name} » |
| History label `from` | « Virement de {name} » | « Transfer from {name} » | « Überweisung von {name} » | « Bonifico da {name} » |
| History label `fromElided` | « Virement d'{name} » | same as `from` | same as `from` | same as `from` |
| History label `creation` | « Création de {name} » | « Opening of {name} » | « Eröffnung von {name} » | « Apertura di {name} » |
| History label `creationElided` | « Création d'{name} » | same as `creation` | same as `creation` | same as `creation` |
| `toDeleted` | « Virement vers un compte supprimé » | « Transfer to a deleted account » | « Überweisung an ein gelöschtes Konto » | « Bonifico verso un conto eliminato » |
| `fromDeleted` | « Virement d'un compte supprimé » | « Transfer from a deleted account » | « Überweisung von einem gelöschten Konto » | « Bonifico da un conto eliminato » |
| `creationDeleted` | « Création d'un compte supprimé » | « Opening of a deleted account » | « Eröffnung eines gelöschten Kontos » | « Apertura di un conto eliminato » |

- `{date}` is formatted like the history's superseded legend (« 11 novembre », « 1er novembre »: web `entry-date.ts`, iOS `Formatters.dayMonthLabel`, Android `date-format.ts`); figures like the effect block (no currency).
- German and Italian sentences: written by the implementer with each catalog's existing words for Dépense, Épargne, Revenu (`pnpm test:lexicon`).
- The en/de/it `creation` labels above are fallbacks: phases 4 to 6 first reuse the word each catalog already uses for an account's creation, found by grep, then run `pnpm test:lexicon`.
- History labels come from `transfer.label` through each catalog (choice 9); the server's French `name` is only for installed apps. The creation-line form title uses the same label.

## CA traceability

Runtime replay = phase 7 task 2, with the story's data on web, iOS simulator and Android emulator; each CA noted « piloté à la main », « couvert par un test » or « non vérifié ».

- CA1: phases 1, 4, 5, 6, 7. Case 1; web `net-worth-asset-row.spec.ts`, `asset-detail-page.spec.ts`; iOS `NetWorthAssetRowTests`; Android `net-worth-rows.spec.tsx`, `asset-detail-screen.spec.tsx`; replay (menu order, detail action, absent on Crédit auto, Ancien, Chantier Lyon).
- CA2: phases 1, 2, 3, 4, 5, 6, 7. Cases 8a, 12, 11; API `create-asset-transfer.use-case.spec.ts`; integration `asset-transfer.integration.spec.ts` (4 400, 800, net and available unchanged, no budget row); form specs; replay (Vers prefilled, block, values, budget untouched).
- CA3: phases 1, 3, 4, 5, 6, 7. `asset-history-schema.spec.ts` (`label`); `asset.formulas.spec.ts` labels, French names and signs; integration spec; each platform's history row spec maps `label` to « Virement vers Revolut » / « Virement de Compte courant » and, with `nameStartsWithVowel`, « Virement d'Épargne » / « Création d'Épargne » in French, « Transfer to Revolut » in English; replay in French with an account named « Épargne », and once in English on the web.
- CA4: phases 1, 3, 4, 5, 6, 7. Cases 3, 8b; API refusal of Chantier Dupont from Compte courant; form specs (hint, swap); replay.
- CA5: phases 1, 4, 5, 6, 7. Cases 1, 4; form specs (« Aucun compte possible », submit disabled); replay.
- CA6: phases 1, 3, 4, 5, 6, 7. Cases 5, 13; integration spec (18 000, 5 000, available 6 000); replay.
- CA7: phases 1, 3, 4, 5, 6, 7. Case 6; API refusal of a CHF → EUR pair; replay.
- CA8: phases 1, 3, 4, 5, 6, 7. Case 14, 8e; API update spec (both accounts, date, amount); history row tap specs; replay.
- CA9: phases 1, 3, 4, 5, 6, 7. Case 15; API delete spec; confirm specs; history specs: after the delete, no entry with that `transfer.id` on either account; replay (the line leaves both histories).
- CA10: phases 1, 3, 4, 5, 6, 7. Cases 10, 16; history spec (superseded by the 11 November entry, listed before the first entry, a new entry greys CA2's transfer); future date refused; date `max` today in each form spec; replay with both dates.
- CA11: phases 1, 2, 3, 4, 5, 6, 7. Cases 9, 11, 17; SQL suite (one transaction, same instant, rollback when the transfer insert fails); integration spec (2 000, 3 000, one history line each, starting entry hidden); asset form specs; replay.
- CA12: phases 3, 4, 5, 6, 7. Integration spec (no funding: 5 000, Chantier Martin entry 3 000, net + 3 000); replay.
- CA13: phases 1, 3, 4, 5, 6, 7. Case 9; API refusal of funding for a debt, a value ≤ 0, a budget account, another currency; asset form specs (question absent in edit and side change); replay.
- CA14: phases 1, 3, 4, 5, 6, 7. Case 18; API refuses accounts or date on a creation line; integration spec (1 500, 3 500); replay.
- CA15: phases 1, 3, 4, 5, 6, 7. Case 19; integration spec (5 000, Chantier Martin 0, its starting entry listed again, no « Création de Chantier Martin » entry left on either account); the confirm title and button come from the `creation` label's form (« Supprimer la ligne », « Supprimer cette ligne ? »); replay.

Proof recorded by phase 7 ([assert.md](./assert.md), round 1 on `48dcd5ed5`), with the ticket's numbers:

- Driven by hand on web, iOS and Android: CA1, CA2, CA4, CA8, CA9, CA11, CA14, CA15; CA13 (iOS: EUR and edit only).
- CA3: by hand on the three apps; « Virement d'Épargne » on web and iOS, Android by `asset-history-row.spec.tsx` only; English on web and iOS; rename and deleted account on the web. « Yuh » keeps « de »: the server label reads the shared `nameStartsWithVowel` (`asset.formulas.spec.ts`, `account-sides-transfer.spec.ts`, `AccountSidesTransferTests`).
- CA5, CA7, CA12: by hand on web and iOS; Android by its specs only. CA6: web and iOS; Android shows the action, the transfer itself by specs only.
- CA10: by hand on web and Android with both dates, on iOS before the entry; the new entry that greys a transfer on the web only; iOS same-day and new-entry cases by `AccountSidesTransferTests` and specs only.
- PIN change with a noted transfer: by hand on the web (rekey v5, values read back).
- Not checked: the PUL-391 comparison after CA2 and CA11 (only its first step opened).

## Installed apps until the forced update

Apps from tag `v0.67.0` (iOS and Android) predate the epic. The web ships with the API and has no installed versions.

- Values stay right: they read `latestValue` from `GET /v1/assets`, which counts transfers. Net worth and comparison (PUL-391 deducts `latestValue`, `account-reconciliation.ts:148-161`, `AccountReconciliation.swift:381-385`) follow without change.
- History: a transfer arrives as a `movement` entry; iOS decodes it (unknown keys ignored, `AssetHistory.swift:56-75`), web and Android `v0.67.0` parse it with a non-strict `z.object` (checked on the tag: `shared/schemas.ts:3276-3283` at `v0.67.0`), so `transfer` is stripped. They show « Virement vers Revolut » −600 as a plain, non-tappable line, grey with the legend when superseded.
- They cannot note, edit or delete a transfer, and create a separated account without the question (CA12 behaviour).
- The PIN change of a v0.67.0 API pod still running during the rolling deploy calls v4: it refuses for a user who already noted a transfer, with no mutation (rekey suite).
- Seen in phase 7 task 3: the iOS `v0.67.0` app shows, after CA2, Compte courant 4 400 and Revolut 800 (net worth right), a plain non-tappable « Virement vers Revolut » −600 and « Virement de Compte courant » +600, no transfer action; creating Chantier Martin 3 000 asks nothing (`POST /assets` 201) and Compte courant stays 4 400. Android `v0.67.0` not driven (no Expo client of the tag): proof by reading, its schemas are plain `z.object` and drop `transfer`.

## Docs updates (phase 3, same change)

- `docs/BUSINESS_RULES.md` « Patrimoine »:
  - After line 70, new bullet: « Un virement (`asset_transfer`, montant chiffré) relie deux comptes « ce que j'ai » actifs, du même côté et de la même devise ; il ne touche ni « Disponible à dépenser », ni le solde pointé, ni un total du mois, ni la fortune nette. « Noter un virement » s'offre sur un compte « ce que j'ai » actif quand un autre compte « ce que j'ai » actif a sa devise, de n'importe quel côté ; « De » liste mes comptes « ce que j'ai » actifs, « Vers » ceux du même côté et de la même devise. Les listes et la présence de l'action viennent de [`account-sides.ts`](../shared/src/calculators/account-sides.ts) ; l'API refuse (400 `ERR_BUSINESS_RULE_VIOLATION`) ce qu'elles ne proposent pas, une date future, et pour un virement existant seulement un compte qui change. Un virement garde ses comptes quand l'un d'eux est archivé ou change de côté. »
  - New bullet: « « Création de … » est la seule ligne entre les deux côtés : à la création d'un compte séparé « ce que j'ai » de valeur positive, « Cet argent est sur un de tes comptes ? » propose mes comptes « ce que j'ai » actifs du budget dans sa devise. Le compte, sa saisie de départ à 0 et la ligne s'écrivent dans une seule transaction, au même instant ; seule la ligne apparaît dans l'historique du nouveau compte, et seul son montant se modifie. Limite acceptée : le disponible ne bouge pas, même si cet argent comptait déjà dans le budget. »
  - Line 83, after « … plus ce que j'ai pointé depuis »: « et les virements notés depuis ».
  - Line 85, new sentence: « Un virement compte à son heure : le moment où il est noté s'il est daté d'aujourd'hui, le début de sa journée (fuseau de l'app) sinon ; il compte s'il suit strictement la dernière saisie, et une ligne de création compte aussi pour son nouveau compte, dont la saisie de départ tombe au même instant. Il n'est jamais converti : son montant est dans la devise de ses deux comptes. »
  - Line 91, new sentence: « Un virement y apparaît une fois, à son heure, même avant la première saisie. Il porte `transfer`, dont `label` (sens et nom du compte nommé, `null` s'il est supprimé) donne à chaque app son libellé traduit (« Virement vers … », « Virement de … », « Création de … », « … un compte supprimé ») et suit un renommage ; `name` garde ce libellé en français pour les apps installées. Supprimer un compte garde ses virements chez l'autre compte, sans changer sa valeur. »
- `docs/ENCRYPTION.md`: table row `asset_transfer` | `amount` after `user_reconciliation` (`:54`); `:109` RPC name `rekey_user_encrypted_data_with_asset_transfers`; `:128` « … `asset_snapshot`, `user_reconciliation` et `asset_transfer` sont traitées … »; `:130` « Les quatre signatures antérieures … ».
- `.claude/rules/05-workflows-and-processes/encryption-backend.md:44`: row `asset_transfer` | `amount`.
- `backend-nest/supabase/tests/README.md`: rows for `asset_transfer_tenant_integrity.sql` and `rekey_asset_transfer_rolling_deploy.sql`; the `separated_account.sql` row mentions the funded creation.
- `backend-nest/src/modules/account-deletion/application/cleanup-expired-deletions.use-case.ts:33` comment: `asset_transfer (user_id)` in the cascaded list.
- `docs/VERSIONING.md:140`: nothing new for the floor (installed apps read transfers as plain lines); no change.

## Risks

1. Contract, not expand: the conductor asked for expand-only, but `check-migration-contract.cjs` refuses in expand every `EXECUTE` keyword (so `GRANT EXECUTE` the creation function and rekey v5 need), `REVOKE` and `DROP FUNCTION`. PUL-389 and PUL-391 used the same `safe-after v0.67.0`. Splitting the table into an expand file would still leave a contract file and give `anon` default table privileges until it lands.
2. Rekey v5 is the riskiest code: a payload that misses `asset_transfer` rows blocks every PIN change and recovery of a user with transfers (count-under-lock raises, nothing written); a wrong update would leave amounts under the old key (unreadable). Covered by the SQL rolling-deploy suite, `aes-gcm.crypto-service.spec.ts`, `supabase-encryption-key.repository.spec.ts` and the real-database `encryption.integration.spec.ts` (`:417-445` already rekeys snapshots) with a transfer.
3. History volume: `findTransfers({ assetId })` reads every transfer of an account (CA10 needs those before the first entry). Paul's 600 a month is 12 rows a year: negligible, no pagination in SQL.
4. Funded creation and the comparison: after CA11 a separated account chosen in the comparison is deducted at 3 000 while the budget never counted it (accepted limit of the ticket).
5. iOS `ImpactBlock` keys rows by name (`ForEach … id: \.name`, `ImpactBlock.swift:160`): two accounts with the same name would collide in a transfer block; phase 5 keys by `accountId`.
6. iOS `AssetStore.create` rebuilds `AssetCreate` field by field (`AssetStore.swift:156-165`): `fundedFromAssetId` must be copied there or it never leaves the app.
7. `SideAccount` gains `currency`: server code and fixtures that build a `SideAccount` without it stop compiling, `supabase-user.repository.ts:203-231` included (phase 1 fixes them and runs `bun run type-check:full`); the web has no `SideAccount` literal; `Asset` fixtures already carry it.
8. Android `ImpactBlock` keys account lines by label (`impact-confirm-sheet.tsx:145`), and `MonthEffect` / `ImpactAccountLine` drop `includedIn` (`month-impact.ts:147-160`, `impact-confirm-sheet.tsx:31-37`): phase 6 carries `accountId` and `includedIn` through and keys by `accountId`.
9. Shared local database: the migration is applied once with `psql --single-transaction -f`, so a failure halfway (DROP done, CREATE failed) rolls back and never leaves the shared base without the creation function; it is first tried inside `BEGIN; \i …; ROLLBACK;`. A reset is the conductor's call only.
10. Day start through a past date: an app whose clock is wrong by a day sends a wrong day; the server only refuses the future.

## What each phase must not touch

- Nothing of PUL-394: the form subtitle « Note un virement déjà fait à ta banque. Je n'envoie pas d'argent. », the comparison message, guides, analytics events.
- No « Noter un virement » button in the « Mon patrimoine » header (« Ajouter » stays alone).
- No cross-currency transfer, no recurring transfer, no template line, no transfer to or from a debt.
- No published migration edited; no `supabase` command against a linked project; locally no Supabase command but `bun run supabase:reset`, and that one only after the conductor's go (no `generate-types:local`, no `supabase gen types`, no `supabase migration up`).
- No app filters a list or computes an effect itself: lists from `account-sides.ts`, effects from `transferEffect` (iOS twins).
- `retainedMoves`, `lineEvents`, `linkSign` and the budget calculators stay as they are.

## Choix faits seul

1. One contract migration (not expand), `safe-after v0.67.0`: the checker refuses the grants and drops this story needs in expand (risk 1).
2. The repo has no pgTAP: SQL proofs follow `backend-nest/supabase/tests/README.md` (psql scripts, `BEGIN … ROLLBACK`, `ASSERTIONS PASSED`).
3. A transfer row stores both accounts, the ciphertext amount, its instant and `is_creation`; deleting an account sets its side to `NULL` (`ON DELETE SET NULL (col)`), and the API removes a row whose two sides are `NULL`: the ticket keeps lines on the other account, nothing needs a row with no account.
4. CA11 extends `create_asset_with_first_snapshot` with two defaulted parameters (PUL-389 precedent) instead of a new RPC: one atomic path for every creation, the v0.67.0 call unchanged.
5. Rekey v5 is a new signature and v4 becomes a fail-closed forwarder, following the comment left by v4 (`20261121120000_create_user_reconciliation.sql:187-192`).
6. The app sends no instant for today and the start of the chosen local day otherwise; the server writes `now()` and refuses the future: exact on DST days and immune to a client clock a few seconds ahead.
7. A transfer counts when strictly after the last entry, and a creation line also at its new account's starting entry; summed beside `retainedMoves`, in the account's currency, without floor or conversion (transfers never touch a debt).
8. Without a rate, or on an archived account, a transfer changes nothing, as every other movement (`computeNetWorth:61-64`, `BUSINESS_RULES.md:88`).
9. (Conductor's decision, replaces the first choice.) The server's French `name` is the fallback for installed apps only; new apps show a localized label built from `transfer.label` (`kind` `to` / `from` / `creation`, `name` of the named account or `null` when deleted). Who is named lives once, on the server; each app only maps the kind to its keys, and the deleted variants are fixed strings, so no app carries French elision. The elision rule also lives only there: `transferLabel` sends `nameStartsWithVowel`, and the French catalogs carry an elided key wherever « de » is used (« Virement d'{name} », « Création d'{name} »), which the apps pick by the flag.
10. A transfer is listed once at its instant, before the first entry too, superseded by the first entry that holds it; the hidden starting entry of a funded account reappears when its creation line is deleted (CA15 leaves Chantier Martin at 0 with that entry).
11. Write checks reuse the lists: an unchanged « De » is the stored choice of `transferFrom`, and the stored « Vers » is the stored choice of `transferTo` only while « De » is unchanged. An archived or re-sided account keeps its transfer editable for amount and date; a changed account, or a « Vers » under a changed « De », follows CA4 to CA7 exactly as the form showed it, so no edit can create a pair across the sides.
12. `transferTo` keeps a stored `selectedId` across sides and archiving but never across currencies or onto « De », and callers pass it only while « De » is the stored one: a cross-currency or cross-side pair would break the no-conversion rule and the « même côté » rule.
13. `offersTransfer` looks at both sides (CA5 keeps the action because Chantier Dupont is CHF); `transferFrom` offers Chantier Lyon although it has no possible « Vers » (CA7 picks it in « De »).
14. When « Vers » is empty it shows « Aucun compte possible » and the hint below, CA7's sentence included; « De » and « Vers » have no « Aucun » choice.
15. The creation question is a list request (`creationSource`) whose conditions (own, separated, value > 0) live in the shared function, so the server check and the three forms read one rule; it is asked only in the creation form.
16. A creation line opens the same form titled with its localized `creation` label (« Création de Chantier Martin »), « De », « Vers » and the date read-only, only the amount editable, « Supprimer la ligne » at the bottom.
17. A transfer whose other account was deleted opens with that account read « un compte supprimé » and read-only; amount, date and delete stay available.
18. Delete confirmations show the effect block with the neutral « Ton disponible ne bouge pas » line, as every other confirmation of the epic.
19. `AccountEffect.includedIn` is optional and only set by `transferEffect`; movement effects never set it, so existing blocks render unchanged.
20. `available` of a transfer effect is `{ 0, 0, 0 }`: the transfer form has no month loaded, and every block shows only the neutral title when `delta` is 0 (to check on iOS and Android in phases 5 and 6).
21. Swift additions go to `AccountSides+Transfer.swift` and `MovementEffect+Transfer.swift` (precedent `BudgetFormulas+Metrics.swift`), TS specs to `account-sides-transfer.spec.ts` and `movement-effect-transfer.spec.ts`, Swift tests to `AccountSidesTransferTests.swift` and `MovementEffectTransferTests.swift` (precedent `*CounterpartTests.swift`): SwiftLint `file_length` and `type_body_length` limits.
22. Routes live in the existing asset controller under `transfers` (as `snapshots`); three use cases, no new module.
23. Unknown transfer → 404 `ERR_ASSET_NOT_FOUND`, refused choice → 400 `ERR_BUSINESS_RULE_VIOLATION`: no new error code for the apps to learn.
24. Web opens « Noter un virement » as a dialog (`MatDialog`, like the asset form) with an inline confirm step for the delete; iOS and Android open a sheet (`AssetFormSheet` / `FormModal` precedent) and confirm with their `ImpactConfirmSheet`.
25. The tappable transfer line shows a transfer icon before its name (web `swap_horiz`, iOS `arrow.left.arrow.right`, Android `swap-horizontal`) with the « Virement » accessibility label: the ticket asks to show it « comme un virement ».
26. Saving a transfer invalidates the account list and the history only (web `['assets']`, Android `netWorthKeys.all`, iOS reload of `AssetStore` and the detail model): no budget data changes.
27. Every app sends `fundedFromAssetId` only while `creationSource` still offers it (the value went to 0, the account became a debt, went back into the budget or changed currency after the choice: nothing is sent), so a stale choice never meets the server's 400.

## Out of scope

- A transfer between the two sides (story 4), between two currencies, or repeated each month.
- A header button « Noter un virement ».
- An analytics event, a guide, the form subtitle and the comparison message (PUL-394).
- A transfer to or from a debt.

## Unverified, to settle while implementing

- PostgREST resolution of the nine-parameter creation function from the six named arguments of the v0.67.0 API: settled by a phase 3 integration case calling `.rpc('create_asset_with_first_snapshot', { six keys })` through supabase-js (the psql suite bypasses PostgREST).
- Whether `netWorthKeys.all` prefixes the Android history key (phase 6, task 1). The web needs nothing: `invalidateKeys: [['assets']]` marks stale every key whose JSON starts with that prefix (`ngx-ziflux.mjs:665-692`), `['assets', 'history', id]` (`asset-history-store.ts:36`) included, so `asset-history-store.ts` stays unchanged.
- Whether the iOS `MovementImpact` and Android `ImpactBlock` show figures for `available.delta === 0` (choice 20).
- The Android icon name `swap-horizontal` in the icon set the app ships.
- Whether the `v0.67.0` apps still build against the branch API (phase 7, task 3).
