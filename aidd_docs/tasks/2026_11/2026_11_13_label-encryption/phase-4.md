---
status: pending
---

# Instruction: Label key and both formats on read

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── backend-nest/
│   ├── supabase/
│   │   └── migrations/
│   │       └── YYYYMMDDHHMMSS_add_server_wrapped_label_key.sql ✅
│   └── src/
│       ├── types/
│       │   └── database.types.ts ✏️
│       ├── test/
│       │   └── label-journey.ts ✏️
│       ├── common/
│       │   └── utils/
│       │       └── side-accounts.ts ✏️
│       └── modules/
│           ├── encryption/
│           │   ├── label-columns.integration.spec.ts ✅
│           │   ├── label-parity.integration.spec.ts ✏️
│           │   ├── domain/
│           │   │   ├── encryption.entity.ts ✏️
│           │   │   ├── label-columns.ts ✅
│           │   │   └── ports/
│           │   │       ├── encryption.port.ts ✏️
│           │   │       └── encryption-key-repository.port.ts ✏️
│           │   └── infrastructure/
│           │       ├── crypto/
│           │       │   ├── aes-gcm.crypto-service.ts ✏️
│           │       │   └── aes-gcm.crypto-service.spec.ts ✏️
│           │       └── persistence/
│           │           ├── supabase-encryption-key.repository.ts ✏️
│           │           └── supabase-encryption-key.repository.spec.ts ✏️
│           ├── transaction/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-transaction.repository.ts ✏️
│           ├── budget-line/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           ├── supabase-budget-line.repository.ts ✏️
│           │           └── supabase-budget-line-spread.reader.ts ✏️
│           ├── budget/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-budget.repository.ts ✏️
│           ├── budget-template/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-budget-template.repository.ts ✏️
│           ├── savings-goal/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-savings-goal.repository.ts ✏️
│           ├── tag/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-tag.repository.ts ✏️
│           ├── asset/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-asset.repository.ts ✏️
│           ├── user/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-user.repository.ts ✏️
│           ├── transaction-import/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-transaction-import.repository.ts ✏️
│           └── demo/
│               └── infrastructure/
│                   └── persistence/
│                       └── supabase-demo.repository.ts ✏️
└── docs/
    └── adr/
        ├── 0020-label-encryption-format.md ✅
        └── README.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Phase 2 spec green; a second fixture account whose labels the test writes already encrypted, with the crypto service and that account's label key | One plaintext account and one encrypted account holding the same content | api |
| Happy path | Run every read endpoint, the search, the orders and the duplicate checks on both accounts | Identical decoded responses for both | api |
| Happy path | Column gate: compare the text columns of the nine tables in `information_schema` with the registry plus the list of columns left in clear | Green; a text column in neither list turns it red | system |
| Happy path | Create an account; then read a label on an account whose key row predates the migration | The new row is born with a server-wrapped label key; the older row gets one at that read; both unwrap to 32 bytes and never change afterwards | api |
| Edge case  | Two simultaneous first uses on a key row with no label key | One key is stored and both requests end up holding it | system |
| Edge case  | A PIN change clears the key cache while a request still holds the label key | The key that request holds is intact: what it then encrypts decodes with the stored key | system |
| Edge case  | `decryptLabel` on a value carrying the marker that fails authentication (tampered, or encrypted under another key) | It throws: never the ciphertext nor garbage | system |
| Edge case  | One such value among the rows of a list or a detail read through the API | That row shows the neutral placeholder of Q8, the other rows their names; one warning is logged with the table, the row id and the error type, never the value; no response contains the marker | api |
| Edge case  | `null` and empty string | Returned as they are, never treated as ciphertext | api |
| Edge case  | Plaintext write whose value starts with the marker | Refused with a validation error | api |
| Edge case  | Account mixing both formats inside one table | Each value decoded by its own format | api |
| Edge case  | Every response recorded for the encrypted account | None contains the marker | api |
| Teardown   | The specs delete their users | No row left for the test users | system |

## Tasks to do

### `1)` Decide and record the format and the key model

> ADR-0020, written with the code that introduces them (Q16).

1. `0020-label-encryption-format.md`, format: a versioned ASCII marker followed by `base64(IV ‖ tag ‖ ciphertext)`, AES-256-GCM, no AAD as in ADR-0015. A value without the marker is plaintext and stays readable. Decoding is strict.
2. Same ADR, key model: one random 32-byte label key per account, never rotated, stored wrapped on `user_encryption_key`; wrapped by a key derived from the master key in step 1, by the PIN-bound key in step 2. No AAD is what lets PostgreSQL copy a stored value to another row or table of the same account.
3. State the accepted limits: what step 1 does not protect against, the key that never rotates, the PIN brute force, the client key stored for assistant connections, the loss of SQL support for names.
4. Add the ADR to `docs/adr/README.md`.
5. Before merging, count in production the existing values that start with the marker over the 13 columns: read-only, expected 0, figure in the pull request.

### `2)` Give every account a label key

> One key per account, created once, never overwritten.

1. Expand migration: nullable `server_wrapped_label_key text` on `user_encryption_key`. Then `bun run generate-types:local` and `bun run format`.
2. `aes-gcm.crypto-service.ts`: the server wrapping key is `HKDF-SHA256(masterKey, no salt, "pulpe-label-key-wrap-{userId}")`, built like the key of `fingerprints()`; the label key is wrapped and unwrapped with the existing `wrapDEK` and `unwrapDEK`.
3. `supabase-encryption-key.repository.ts`, its port and `encryption.entity.ts`: `upsertSalt` inserts the wrapped key with the row; a new conditional update writes it only while the column is null; `findSaltByUserId` and `findByUserId` return it.
4. `encryption.port.ts` and the crypto service: `getLabelKeyFor(user)` returns the account's label key. A row without one gets it on the spot through the conditional update, then the winner is read back, as `#ensureUserSalt` does for the salt.
5. Cache the unwrapped key per user with the lifetime of the existing cache. Clearing the cache drops the reference and never overwrites the buffer: `#invalidateUserDEKCache` and `#evictCachedDEK` zero the PIN-bound key only.
6. `aes-gcm.crypto-service.spec.ts` and `supabase-encryption-key.repository.spec.ts`: key born with the row, key added to an older row, the two-request race, the cache cleared under a request.

### `3)` Add text primitives to the port

> The only door to label crypto, for every module.

1. `encryption.port.ts` and `aes-gcm.crypto-service.ts`: `encryptLabel(value, labelKey)` and `decryptLabel(value, labelKey)`. Decryption passes a value without the marker through, throws on a marked value that fails, and leaves `null` and the empty string alone.
2. A plaintext write whose value starts with the marker is refused at this boundary.
3. `aes-gcm.crypto-service.spec.ts`: round trip, tampered value, wrong key, legacy passthrough, `null`, empty string, marker-prefixed plaintext.

### `4)` Add the column registry

> One list of what is a label, read by the gates and the pass.

1. `label-columns.ts`: the 13 columns, each with how its row reaches its user, directly or through a parent table.
2. `label-columns.integration.spec.ts`: every text column of the nine tables is in the registry or in an explicit list of columns left in clear.
3. `label-journey.ts` takes its column list from the registry.

### `5)` Decode on every read

> No label leaves a repository undecoded.

1. The repositories of the projection decode in their mappers.
2. `side-accounts.ts`: `fetchSideAccounts` reads `asset.name` with no mapper and feeds section titles, the export, the import and the assistant search. It receives the decoder of the repository that calls it; its six callers are the budget, budget-template, savings-goal, tag, user and transaction-import repositories.
3. Reads that bypass a mapper: budgets of a template usage, search rows and the embedded budget description, history names, the mutation context and allocation lookups, the deletion impact, the plan-apply rows, the attachable lines of an import, the tags the demo repository reads back to match them by name.
4. Function results that carry labels: `create_budget_from_template`, `create_budgets_from_template`, `create_template_with_lines`, the goal-plan apply, `reconcile_savings_goal_target_date`, `get_savings_goal_deletion_impact`, `list_asset_movements_for`, the three `update_*_with_tags`, `apply_template_line_operations`, `create_budget_lines_spread`, and the three that return whole rows: `toggle_budget_line_check`, `toggle_transaction_check` and `check_unchecked_transactions` (`supabase-budget-line.repository.ts:852, 897`, `supabase-transaction.repository.ts:458`). `lock_savings_goal_for_withdrawal` returns a goal's stored name to SQL callers only, which copy it as it is: nothing to decode.
5. Read paths that load no key today get the label key: template header, tag and asset-category reads, asset list and update, allocation lookup, side accounts.
6. Code that matches, sorts or composes with a name outside a repository keeps working on decoded values and needs no change: `separated-sections.ts`, `find-template-lines.use-case.ts`, `checking-days.ts`, `transaction-import.matching.ts`, `adjust-over-months.use-case.ts`, `asset.formulas.ts`.

### `6)` Show a placeholder for an isolated unreadable label

> One bad value must not take a screen down (Q8).

1. `tryDecryptLabel` beside `tryDecryptAmount`, on the port and in the crypto service: a marked value that fails returns the placeholder and logs a warning with the table, the row id and the error type, never the value.
2. The mappers of lists and details use it. The strict `decryptLabel` stays for the pass, where a failure must abort.
3. ADR-0020 fixes the placeholder text, one server-side string for every client and language, and states what saving such a row from a client does.

### `7)` Prove both formats

> Before any production write is encrypted.

1. `label-parity.integration.spec.ts`: add the encrypted fixture account and compare it with the plaintext one, response by response.
2. Assert no recorded response of the encrypted account contains the marker.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | ADR-0020 is listed as Proposed in the index and the production count of marker-prefixed values is 0 |
| 2    | Every account that reads or writes a label ends with exactly one stored label key, the race and cache cases pass, and `database.types.ts` exposes the column |
| 3    | The seven unit cases pass; `bun run lint:arch` shows no module reaching crypto outside the port |
| 4    | The column gate is green, and red when a text column is added to one of the nine tables without being listed |
| 5    | The plaintext account behaves exactly as before: the phase 2 spec stays green untouched |
| 6    | A tampered value shows the placeholder on its row only, the warning carries no value, and the strict primitive still throws on it |
| 7    | The encrypted account returns the same decoded responses as the plaintext one, and none contains the marker |
