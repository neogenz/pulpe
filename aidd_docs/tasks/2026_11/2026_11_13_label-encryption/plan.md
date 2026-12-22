---
objective: "Every free-text label a user types is stored encrypted, for every account under a key the server holds and then under the same PIN-bound key as the amounts once the account returns, with no client change and no lost feature."
status: pending
---

# Plan: Encrypt user labels at rest

Source: design interview of 2026-11-12 and 2026-11-13 (decisions Q1 to Q16, recorded in Linear epic PUL-382) and its review of 2026-12-22; [`decisions.md`](./decisions.md) holds both. The feature is parked: build it only if the epic is reopened. Phase 1 is worth shipping on its own and is tracked as PUL-381; phase 2 is PUL-383. The plan can stop after phase 6: every name is then encrypted and the change can still be undone by script.

"Label" means the 13 columns of Q2: `transaction.name`, `transaction.source_savings_goal_name`, `budget_line.name`, `budget_line.source_savings_goal_name`, `template_line.name`, `template_line.description`, `template.name`, `template.description`, `savings_goal.name`, `monthly_budget.description`, `tag.name`, `asset.name`, `asset_category.name`.

Each account gets one random 32-byte "label key" that encrypts its labels and never changes. The key is stored wrapped in `user_encryption_key`. Step 1 (phases 4 to 6) wraps it under a key the server derives from `ENCRYPTION_MASTER_KEY` and encrypts every account in one operator-run pass. Step 2 (phases 7 and 8) re-wraps it under the account's PIN-bound key at its first request with a validated key: from then on a name is protected the way an amount is.

## Phases

| #   | Phase                                            | File                         | Depends on |
| --- | ------------------------------------------------ | ---------------------------- | ---------- |
| 1   | Stale key lands on the PIN screen                | [`phase-1.md`](./phase-1.md) | none       |
| 2   | Safety net on the real database                  | [`phase-2.md`](./phase-2.md) | none       |
| 3   | Postgres stops reading labels                    | [`phase-3.md`](./phase-3.md) | 2          |
| 4   | Label key and both formats on read               | [`phase-4.md`](./phase-4.md) | 2, 3       |
| 5   | Encrypted writes and the pass over every account | [`phase-5.md`](./phase-5.md) | 2, 3, 4    |
| 6   | Step 1 live: every name encrypted                | [`phase-6.md`](./phase-6.md) | 5          |
| 7   | The label key follows the PIN                    | [`phase-7.md`](./phase-7.md) | 1, 4, 5    |
| 8   | Step 2 live and public wording                   | [`phase-8.md`](./phase-8.md) | 6, 7       |

## External sources

| URL                                                           | What it settled |
| ------------------------------------------------------------- | --------------- |
| https://supabase.com/docs/guides/database/extensions/pgsodium | Encrypting inside the database is not an option: Supabase no longer recommends pgsodium, and ADR-0012 and ADR-0013 already keep every key out of PostgreSQL |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | A read with a stale key answers 400 `ERR_ENCRYPTION_KEY_CHECK_FAILED` instead of 200 with zero amounts. Observed: `getUserDEK` still returns the unvalidated key (`aes-gcm.crypto-service.ts:315-321`); iOS handles the code on any request since commit `033198e10`, Android since v0.46.0, the web only validates the stored key at start. Unverified: whether an iOS build older than its handler still has active devices. Step 1 does not need this phase, step 2 does. | 1 |
| runtime       | Search leaves Postgres: labels are matched in memory, newest first, until 25 hits per type. Observed in production on 2026-12-22 (read-only counts): the largest account holds 807 movements and 1,216 budget lines, so a search reads and decrypts about 2,000 rows at most; decrypting and matching 2,023 names took 14 ms at best on a loaded machine. Response time unverified until the bench and the production p95 of phase 3. | 3 |
| runtime       | Ordering moves to the server. Observed on 2026-12-22: production runs PostgreSQL 17.6 with the ICU provider and locale `en-US`, like the local stack. | 2, 3 |
| runtime       | One operator-run pass encrypts every account. Observed on 2026-12-22: 201 accounts, all with a vault, and 19,912 rows across the nine label tables. Duration unverified until the rehearsal of phase 6. | 5, 6 |
| runtime       | Label reads on paths that load no key today (tags, asset categories, assets, template header) read the key row once per cache lifetime. Cost in production unverified. | 4 |
| runtime       | PIN change and recovery re-wrap one value: the rekey payload does not grow with the number of labels, and no label row is rewritten. | 7 |
| regression    | Tag and asset-category names lose their unique index: two simultaneous creations of the same name can both succeed. Accepted in Q10. | 3, 5 |
| regression    | The pass rewrites `updated_at` on every row it touches, as a PIN change already does for amounts: on the web each budget then shows the date of the pass as its last change (`budget-details-page.html:193-196`). Observed on 2026-12-22: no backend read orders or filters on `updated_at`, iOS decodes it without using it, Android only keys two overlays on it. | 5 |
| regression    | The pass moves a goal's `balance_revision` once per rewritten line or movement linked to it: both bump triggers fire on any update of a linked row (`20260805120000_add_planned_savings_goal_withdrawals.sql:142`, `20260802120000_add_savings_goal_withdrawals.sql:178`). A goal operation prepared before the pass and confirmed after it is refused once with "Reload and retry" (`error-definitions.ts:785`). | 5 |
| runtime       | The pass and a PIN change rewrite the same rows of an account. The rekey core locks the account's key row before any of them (`20260804130000_lock_down_user_encryption_key.sql:45-47`): the pass function takes that lock first too, so the two run one after the other. Left as today for any other write of the same account caught in a lock cycle: PostgreSQL aborts one of the two; the pass then rolls its account back for the next run, and the request can be the one aborted. | 5 |
| regression    | `sync_savings_goal_withdrawal_name` compares the stored name before and after an update (`20260805120000_add_planned_savings_goal_withdrawals.sql:118`). A goal saved with an unchanged name would be re-encrypted, look renamed and rewrite its copies: the repository keeps the stored value when the name did not change. | 5 |
| regression    | A name can no longer be read in the database for support or analysis: after step 1 only with the master key and a script, after step 2 not at all for a bound account. Accepted. | 6, 8 |
| regression    | An account that lost both its PIN and its recovery key keeps its names today, since only amounts depend on the key. Observed: the recovery screen then offers a support link only (`recover-vault-code.ts:271`) and `encryption.controller.ts` has no reset endpoint. After step 2 those names are lost with the amounts. Accepted in Q9. | 8 |
| architecture  | `EncryptionPort` gains text primitives and the label key. Other modules still reach crypto only through the port (ADR-0008), repositories keep the boundary (ADR-0004), and PostgreSQL never receives a key (ADR-0013). | 4 |
| architecture  | `user_encryption_key` stores the wrapped label key. The server wrapping key is derived from the master key alone, as `fingerprints()` already does (`aes-gcm.crypto-service.ts:225-232`); no new secret. | 4, 7 |
| architecture  | The plaintext read path stays: the reverse of step 1 and the local seed rely on it. | 4 |
| architecture  | Rekey gets a sixth entry point. The guard a superseded entry point runs today comes before the key row is locked (`20261202140000_asset_transfers.sql:317-330`; the row lock sits in the shared core, `20260804130000_lock_down_user_encryption_key.sql:45-47`, renamed in `20260808170000`). That is safe for rows protected by a table lock and not for a value stored on the key row itself: the guard added for the label key locks that row first. | 7 |
| security      | Step 1 protects names against a leak of the database alone and against casual reading. Whoever holds the database and `ENCRYPTION_MASTER_KEY` reads every name. | 6 |
| security      | Step 2: that same holder must also try the 10,000 PINs of each bound account, except an account that connected an assistant, whose client key is already stored wrapped by `MCP_WRAPPING_KEY` (`approve-connection.use-case.ts:51`), for amounts as for names. Time per account not measured: the measurement of 2026-12-22 ran on a saturated machine and is void. An account that never returns keeps the protection of step 1, and a backup taken before a binding still holds that account's label key wrapped by the server: production keeps daily backups for about a week, with no point-in-time recovery (8 listed on 2026-12-22). | 8 |
| security      | The label key never rotates: whoever obtained it once, or an old backup plus the master key, still reads labels written later, and a PIN change does not cut them off. Accepted, stated in ADR-0020. | 4 |
| security      | The key cache hands out its own buffer and overwrites it with zeros on a PIN change (`aes-gcm.crypto-service.ts:263, 274, 300, 935, 1393-1408`). A label key treated that way would encrypt an in-flight write under a known all-zero key: the cached label key is never overwritten, the binding works on its own copy of the PIN-bound key inside one synchronous block, and a bound account's label key is unwrapped in the same step that validates the key, before any wait. | 4, 7 |
| data          | Step 1 can be undone: the reverse pass restores plaintext for every account whose label key the server still wraps. | 5, 6 |
| data          | Step 2 cannot be undone for a bound account: its label key is out of the server's reach. Turning the binding switch off only stops new bindings. Once an account is bound, no release older than phase 7 may serve traffic: it reads one wrapped column and would find no label key on a bound row. | 7, 8 |
| data          | After step 2, a label written while the write switch is off stays in clear for a bound account until it is edited again: the pass cannot reach that key. The daily counters show it. | 5, 8 |
| data          | A label written by a request that validated its key just before a PIN change stays readable, because the label key does not change. The window remains for amounts, as today. | 7 |
| documentation | `docs/ENCRYPTION.md`, `.claude/rules/05-workflows-and-processes/encryption-backend.md`, new ADR-0020, `backend-nest/supabase/tests/README.md`, `backend-nest/.env.example`. Public copy says "montants" only today (`landing/content/dictionaries/fr.ts`, the privacy and about pages, and one in-app sentence on web, iOS and Android), so no current claim is false. | 1, 4, 5, 6, 7, 8 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| Encrypt through `ENCRYPTION_PORT`; repositories own the boundary (`encryption-backend.md`, ADR-0004, ADR-0008) | Labels follow the path of the amounts; use cases keep seeing plain strings |
| An RPC with a JSONB parameter holding ciphertexts gets a strict Zod schema and its spec (`supabase.md`) | The pass and the text parameters of phase 3 carry label values in JSONB; the wrapped label key of the rekey is a scalar and needs none |
| Each migration declares `-- pulpe:migration-phase expand\|contract`; `DROP`, `RENAME`, `REVOKE` and any `EXECUTE`, a grant included, only in contract, with `-- pulpe:safe-after vX.Y.Z` (`.github/scripts/check-migration-contract.cjs`, `docs/DEPLOYMENT.md`) | Phase 3 replaces a function signature and grants execute on it; phases 5 and 7 create functions with grants and drop indexes and constraints |
| Never edit an existing migration; after a schema change run `bun run generate-types:local`, then `bun run format` | Columns and functions arrive in new migrations in phases 3, 4, 5 and 7 |
| `SECURITY DEFINER` only with an explicit authorization check, an empty `search_path` and least-privilege grants (ADR-0013) | Rekey v6 and the pass function run with the service role |
| `user_encryption_key` is reachable by the service role only; never restore a grant to unblock a flow (ADR-0014, `encryption-backend.md`) | The wrapped label key lives on that row |
| The service-role client stays limited to administrative infrastructure (`supabase.md`) | The pass reads and rewrites the labels of an account without its session, through the encryption key repository only |
| Never log a label, an amount or a raw error payload (`logging.md`, `posthog-privacy.md`) | Pass, binding and status logs carry counts and error types only |
| Never a destructive Supabase command on a linked database; locally only `bun run supabase:reset` | The export and restore drill of phase 6 reads production and restores elsewhere |
| A written rule beats the code next to it | The label encryption rule lands in `encryption-backend.md` before the last repository follows it |
| Past about 300 net lines, stop and propose alternatives | Phases 3, 4 and 5 will pass it: re-slice each one when it starts |
| Product copy is French and solo-voiced; the word "transaction" never shows; no "tous", "100 %" or "au maximum" (Q12) | The What's New note and the public pages of phase 8 |

## Decisions

| Decision | Why |
| -------- | --- |
| One random key per account encrypts its labels; it is stored wrapped, first by a server-derived key, then by the PIN-bound key (Maxime, 2026-12-22; keeps Q1) | A PIN change re-wraps one value instead of every label, accounts that never return are covered, and step 1 stands alone and can be undone |
| Ciphertext with a versioned marker in the existing `text` column, no AAD; a value without the marker is plaintext and stays readable (Q3) | No parallel columns; a stored value must keep decoding after PostgreSQL copies it to another row or table (goal names, template to budget line, asset name to its funding line) |
| The 13 columns ship as one lot (Q2, Q10) | A partial state would leave the same name readable through a sibling column |
| Postgres never reads a label: search, order, duplicates and generated texts move to the server (Q5, Q10) | Ciphertext is opaque and PostgreSQL never receives a key (ADR-0012, ADR-0013) |
| One operator-run pass encrypts every account, all or nothing per account, safe to re-run (replaces the per-request conversion of Q7 and the dormant accounts left in clear of Q6) | In step 1 the server holds every label key, so no request, no user key and no background job is needed |
| A stale key lands on the PIN screen; only an isolated unreadable label shows a neutral placeholder (Q8) | A wrong key must never look like data, and one bad row must not blank a screen |
| PIN and recovery key both lost means the labels of a bound account are lost with the amounts (Q9) | Same guarantee as the amounts; the server has no path back into such an account |
| The rekey carries the label key before the first account is bound (was Q15) | A PIN change must never leave a label key wrapped by the old key |
| Step 1 is undone by the reverse pass; step 2 has no way back for a bound account, so it waits behind its own switch and an observation period (Q11) | Once the server copy of a label key is deleted, only the user's key opens it |
