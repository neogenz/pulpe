---
status: pending
---

# Instruction: Encrypted writes and the pass over every account

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── backend-nest/
│   ├── .env.example ✏️
│   ├── scripts/
│   │   ├── label-encryption-pass.ts ✅
│   │   └── label-snapshot.ts ✅
│   ├── supabase/
│   │   ├── migrations/
│   │   │   ├── YYYYMMDDHHMMSS_replace_user_label_values.sql ✅
│   │   │   └── YYYYMMDDHHMMSS_release_label_constraints.sql ✅
│   │   └── tests/
│   │       ├── README.md ✏️
│   │       └── replace_user_label_values.sql ✅
│   └── src/
│       ├── config/
│       │   ├── environment.ts ✏️
│       │   └── environment.spec.ts ✏️
│       ├── test/
│       │   └── label-journey.ts ✏️
│       ├── types/
│       │   └── database.types.ts ✏️
│       ├── common/
│       │   └── utils/
│       │       └── tag-links.util.ts ✏️
│       └── modules/
│           ├── encryption/
│           │   ├── label-encryption-gates.integration.spec.ts ✅
│           │   ├── application/
│           │   │   ├── replace-account-labels.use-case.ts ✅
│           │   │   └── replace-account-labels.use-case.spec.ts ✅
│           │   ├── domain/
│           │   │   └── ports/
│           │   │       ├── encryption.port.ts ✏️
│           │   │       └── encryption-key-repository.port.ts ✏️
│           │   └── infrastructure/
│           │       ├── crypto/
│           │       │   ├── aes-gcm.crypto-service.ts ✏️
│           │       │   └── aes-gcm.crypto-service.spec.ts ✏️
│           │       ├── persistence/
│           │       │   ├── schemas/
│           │       │   │   ├── rpc-payload.schemas.ts ✏️
│           │       │   │   └── rpc-payload.schemas.spec.ts ✏️
│           │       │   └── supabase-encryption-key.repository.ts ✏️
│           │       └── scheduler/
│           │           └── label-encryption-status.cron.ts ✅
│           ├── transaction/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-transaction.repository.ts ✏️
│           ├── budget-line/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-budget-line.repository.ts ✏️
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
│           │   ├── domain/
│           │   │   └── tag.entity.ts ✏️
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-tag.repository.ts ✏️
│           ├── asset/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-asset.repository.ts ✏️
│           ├── transaction-import/
│           │   └── infrastructure/
│           │       └── persistence/
│           │           └── supabase-transaction-import.repository.ts ✏️
│           └── demo/
│               └── infrastructure/
│                   └── persistence/
│                       └── supabase-demo.repository.ts ✏️
├── docs/
│   └── ENCRYPTION.md ✏️
└── .claude/
    └── rules/
        └── 05-workflows-and-processes/
            └── encryption-backend.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Local Supabase up; a plaintext account built by the journey with the switch off, its decoded content and its raw rows saved; switch then set to `listed` with that account | An account with plaintext in the 13 columns and two reference snapshots | api |
| Happy path | Run the pass on that account | No label of the account is left without the marker; the decoded content equals the snapshot; one structured log line with counts and no content | cli |
| Happy path | Run the pass in reverse on that account | Every label is back in plaintext, equal to the saved raw rows; the decoded content equals the snapshot | cli |
| Happy path | Run the journey with the switch on | Every written label carries the marker and decrypts to what was sent; no response contains the marker | api |
| Happy path | Canary token: one unique string used in every label of the journey | Switch on: absent from a dump of the database and from the captured server logs. Switch off: present in the dump, which proves the dump check can go red. The log check is proven red by a deliberate log line: the sanitizer already redacts `name`, `description`, `label`, `title` and `q` | system |
| Edge case  | A request changes a row between the read and the write of the pass | The pass rolls back as a whole for that account and reports it; a second run completes it | system |
| Edge case  | The pass runs twice on the same account | The second run finds nothing to do | cli |
| Edge case  | A PIN change and the pass reach the same account together | One waits for the other on the key row; both complete and every label and amount reads | system |
| Edge case  | A goal withdrawal prepared before the pass is confirmed after it | Refused once with the balance-changed error; the retry succeeds | api |
| Edge case  | Plaintext reappears in a passed account, as an old backend writes during a deploy | The next run encrypts the remainder | cli |
| Edge case  | The pass is asked for an account the write switch does not cover | It refuses that account and says why | cli |
| Edge case  | Switch turned back to `off` after a pass | New writes are plaintext, older values stay encrypted, every read works | api |
| Edge case  | The PIN of a passed account changes | Every label still reads: the label key does not depend on the PIN | api |
| Edge case  | The plan apply or the budget generation is called without its text | Raises: SQL can no longer write a label | system |
| Edge case  | Goal with linked lines and movements, created and renamed under the switch | Each `source_savings_goal_name` equals the goal's stored value byte for byte and decodes to its name | api |
| Edge case  | Goal saved with its name unchanged, as a client that edits only the target amount sends it | The stored name is the same bytes as before, its copies are untouched, and `balance_revision` moves as it does today | api |
| Edge case  | Account created with a funding line | `asset.name` and the line's `name` hold the same stored value and decode to the same text | api |
| Edge case  | 30-character tag and 100-character asset name, encrypted | Stored; a 31-character tag is still refused by the request schema | api |
| Edge case  | Demo session with the switch on `all` | Demo labels are stored encrypted | api |
| Edge case  | Key row with no `key_check`, whose labels the pass encrypted, then sets up its vault | The setup succeeds: `#hasEncryptedUserData` counts amounts, not labels | api |
| Edge case  | Break each gate on purpose once: skip a column in a write, log a name, return a raw value | The matching gate goes red | system |
| Teardown   | `bun run supabase:reset` | Seed restored, in plaintext by design: it exercises the legacy read and the pass | system |

## Tasks to do

### `1)` Add the switch

> Off by default, then one account, then everyone (Q11).

1. `environment.ts`: `LABEL_ENCRYPTION_SCOPE` (`off` by default, `listed`, `all`) and `LABEL_ENCRYPTION_USER_IDS`; cases in `environment.spec.ts`; both documented in `.env.example`.

### `2)` Release the database constraints

> Ciphertext is longer than a name and never equal to another.

1. Contract migration, `-- pulpe:safe-after` the release that ships phase 3: drop the three length `CHECK` constraints on `tag.name`, `asset_category.name` and `asset.name`, the unique indexes `idx_tag_user_id_name_lower` and `asset_category_user_id_name_lower_idx`, and the trigram indexes `idx_transaction_name_trgm` and `idx_budget_line_name_trgm`.
2. In the same migration the plan apply and the budget generation raise when the caller sends no text: the SQL fallback kept in phase 3 goes.
3. The two `source_savings_goal_name_not_blank` checks (`btrim(...) <> ''`) stay: a marked value is never blank.

### `3)` Encrypt on write

> One decision point, every write path.

1. `encryption.port.ts` and the crypto service: one method returns the value to store for a user, ciphertext under its label key when the switch covers the account, plaintext otherwise.
2. Every repository of the projection and `tag-links.util.ts` store labels through it, the write paths that load no key today included; the texts built by the server in phase 3 go through it too.
3. A label sent to a function is encrypted before the call: the three `update_*_with_tags`, `apply_template_line_operations`, `create_budget_lines_spread`, `create_template_with_lines`, the budget creations from a template, the goal withdrawal functions, `reconcile_savings_goal_target_date` and `create_asset_with_first_snapshot`, which stores the same value as the account name and as the name of its funding line.
4. `supabase-savings-goal.repository.ts`: when the incoming name equals the decoded stored one, the update leaves the name out. `sync_savings_goal_withdrawal_name` compares stored bytes, so a re-encrypted identical name would rewrite every copy.
5. `supabase-demo.repository.ts` follows the same rule as any account.
6. `tag.entity.ts`: the comment that documents the plaintext posture is rewritten.
7. SQL keeps copying a goal's stored name into `source_savings_goal_name` as an opaque value: `enforce_budget_line_savings_goal_source`, `create_savings_goal_withdrawal`, `update_savings_goal_withdrawal`, the plan apply and `sync_savings_goal_withdrawal_name` need no change.

### `4)` Build the pass and its reverse

> Whole account, all or nothing, safe to run again; no user key involved.

1. `replace_user_label_values` in its own contract migration, modelled on the rekey entry points: `SECURITY DEFINER`, empty `search_path`, `service_role` only, one JSONB array per table with fixed columns, every statement bound to `p_user_id`. It locks the account's key row first, as the rekey core does (`20260804130000_lock_down_user_encryption_key.sql:45-47`), so a PIN change and the pass never interleave. It replaces each value only if the stored one still equals the value it was computed from, checks a row count per table, writes `savings_goal` names last so the copies made by `sync_savings_goal_withdrawal_name` end equal to the goal's stored value, and rolls back as a whole otherwise.
2. `supabase-encryption-key.repository.ts` and its port: read the registry columns of one account with the service-role client, bound by its user id and paged; call the function through a strict Zod schema in `rpc-payload.schemas.ts`, with its spec.
3. `replace-account-labels.use-case.ts`, forward: take the account's label key, encrypt every value without the marker, decrypt each result in memory and compare it with the source before sending.
4. Same use case, reverse: decrypt every marked value and send the plaintext back, for an account whose label key the server can unwrap.
5. Forward, it refuses with a reason and no write an account the write switch does not cover: plaintext would keep arriving behind it. Reverse has no such condition, and a rollback turns the switch `off` before running it.
6. `scripts/label-encryption-pass.ts` builds a context with the encryption module only and calls the use case for one user id or for every key row, forward by default, reverse on a flag. It never loads `AppModule`, which registers the scheduled jobs (`app.module.ts:337`): they must not start in a second process. It prints one line per account, counts and outcome only, and exits non-zero when an account failed. A failure that PostgreSQL reports as a deadlock or a changed value is an account to run again, not a defect.
7. `replace_user_label_values.sql`: atomicity, compare-and-set, row counts, cross-user refusal, goal-name copies, and the key-row lock held against a rekey in a second session; listed in the tests README.

### `5)` Gates in CI

> Blocking, each proven able to go red (Q13).

1. `label-encryption-gates.integration.spec.ts`: the journey under the switch, the marker absent from every response, the canary token in a database dump and in the captured logs, the pass and its reverse against their reference snapshots, and every edge case of the Test Scope.
2. The column gate of phase 4 and the parity spec of phase 2 stay in the same run.
3. Record one deliberate red run per gate in the pull request.
4. `label-journey.ts` exposes the account snapshot the gate uses: every label read through the API, keyed by table, column and row id. `scripts/label-snapshot.ts` runs it against a base URL with a bearer token and a client key taken from the environment and prints the sorted result, nothing else. Phases 6 and 8 use it on a real account.

### `6)` Observe

> Know the same day that plaintext came back.

1. One structured log line per account of the pass: outcome, duration, counts per table, never a value.
2. `label-encryption-status.cron.ts`: once a day, log the number of accounts with a label key, of accounts holding at least one label without the marker, and of labels without the marker per table. The count tests the marker prefix only.
3. The backend has no error tracker and no notification channel today: choose one, then wire one alert, a label without the marker on an account the switch covers, older than a day.

### `7)` Rule and documentation

> The written rule changes with the code.

1. `encryption-backend.md`: label columns in the encrypted-columns table and in the write rule; SQL never sorts, compares or builds a label.
2. `docs/ENCRYPTION.md`: format, label key, switch, pass and reverse.
3. `bun run generate-types:local`, then `bun run format`.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | The backend refuses to start on an unknown scope value; with `off` the phase 2 and phase 4 specs stay green untouched |
| 2    | A 30-character tag stores encrypted; the plan apply and the budget generation raise without their text |
| 3    | After the journey under the switch, no label of the test account is stored without the marker, each goal-name copy equals the goal's stored value, and a goal saved with an unchanged name keeps its stored bytes |
| 4    | The passed account decodes to its reference snapshot, the reverse restores its raw rows, a concurrent write rolls the pass back and the next run completes it, and an account outside the switch is refused |
| 5    | The gates run in the CI integration job and the pull request holds one red run per gate; the snapshot script prints the same content before and after a local pass |
| 6    | A forced plaintext write on a covered account produces its alert the next day; the daily line shows the three counters |
| 7    | `encryption-backend.md` and `docs/ENCRYPTION.md` list the label columns; `database.types.ts` exposes the new function |
