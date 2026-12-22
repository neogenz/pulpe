---
status: pending
---

# Instruction: The label key follows the PIN

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── backend-nest/
│   ├── .env.example ✏️
│   ├── supabase/
│   │   ├── migrations/
│   │   │   └── YYYYMMDDHHMMSS_rekey_label_key.sql ✅
│   │   └── tests/
│   │       ├── README.md ✏️
│   │       ├── rekey_label_key_rolling_deploy.sql ✅
│   │       └── replace_user_label_values.sql ✏️
│   └── src/
│       ├── config/
│       │   ├── environment.ts ✏️
│       │   └── environment.spec.ts ✏️
│       ├── types/
│       │   └── database.types.ts ✏️
│       └── modules/
│           └── encryption/
│               ├── encryption.integration.spec.ts ✏️
│               ├── application/
│               │   └── replace-account-labels.use-case.ts ✏️
│               ├── domain/
│               │   ├── encryption.entity.ts ✏️
│               │   └── ports/
│               │       └── encryption-key-repository.port.ts ✏️
│               └── infrastructure/
│                   ├── crypto/
│                   │   ├── aes-gcm.crypto-service.ts ✏️
│                   │   └── aes-gcm.crypto-service.spec.ts ✏️
│                   ├── persistence/
│                   │   ├── supabase-encryption-key.repository.ts ✏️
│                   │   └── supabase-encryption-key.repository.spec.ts ✏️
│                   └── scheduler/
│                       └── label-encryption-status.cron.ts ✏️
└── docs/
    └── ENCRYPTION.md ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | The rekey specs and the four rolling-deploy SQL tests green on the code before this phase; fixture account with encrypted labels and a server-wrapped label key; binding switch `listed` with that account | Green baseline, fixture ready | system |
| Happy path | Enter the PIN (`POST /encryption/validate-key`) | The key row holds the label key wrapped by the PIN-bound key and no server-wrapped copy; every label still reads; one log line with no key material | api |
| Happy path | On another covered account, send a first read with a remembered key and an empty cache | Same outcome: that read validated the key against the key row | api |
| Happy path | Change the PIN of the bound account | Every label reads with the new PIN and a request with the old key answers 400; no label row was rewritten; amounts behave as before; `key_check` is written last | api |
| Happy path | Recover the bound account with its recovery key | Same outcome | api |
| Happy path | Change the PIN of an account that is not bound | Labels read as before; the key row still holds the server-wrapped label key only | api |
| Edge case  | A binding computed before a PIN change reaches the database after it | Its update matches no row and writes nothing; the next validated request binds under the new key | system |
| Edge case  | A binding commits between the read and the lock of a PIN change | The rekey writes the label key wrapped by the new key; every label reads with the new PIN | system |
| Edge case  | v5 called for a bound account, as an old backend does | Raises `rekey: label key requires v6`, nothing rewritten | system |
| Edge case  | v5 called for an account that is not bound | Works as today | system |
| Edge case  | v6 called for a bound account without the wrapped label key | Raises, nothing rewritten, the old key still validates | system |
| Edge case  | Two devices send their first validated request together | One binds, the other finds nothing to do | system |
| Edge case  | A PIN change clears the key cache while a binding is being computed | The stored wrap unwraps to the label key: the binding worked on its own copy, never on a zeroed buffer | system |
| Edge case  | Another request zeroes the cached key of a bound account while one of its reads is in flight | That read still decodes its labels: the label key was unwrapped when the key was validated | system |
| Edge case  | Request with a stale key on a bound or covered account, on a route that reads names only, such as the tag list | 400 from phase 1 before any row is read; no screen of placeholders | api |
| Edge case  | Binding switch turned back to `off` | Bound accounts stay bound and readable; no new binding | api |
| Edge case  | Demo session with the binding switch on `all`, through its creation and its ordinary requests | The demo account keeps its server-wrapped key: its client key is a public constant | api |
| Edge case  | The pass, forward or reverse, is asked for a bound account | It refuses that account and says why | cli |
| Edge case  | A reverse pass computed before a binding reaches the database after it | The function raises under its key-row lock; nothing is written | system |
| Edge case  | A backend older than this phase asks for the label key of a bound row | Its attempt to create one is refused by the `CHECK`; the row keeps its single key | system |
| Teardown   | `bun run supabase:reset` | Seed restored | system |

## Tasks to do

### `1)` Lock the current rekey

> Green before, green after.

1. Run `aes-gcm.crypto-service.spec.ts`, `supabase-encryption-key.repository.spec.ts`, `rpc-payload.schemas.spec.ts`, `change-pin.use-case.spec.ts`, `recover-with-recovery-key.use-case.spec.ts`, `encryption.integration.spec.ts`, `encryption.e2e.spec.ts`.
2. Run the four `rekey_*_rolling_deploy.sql` tests per `backend-nest/supabase/tests/README.md`; record the baseline.

### `2)` Add rekey v6 and guard v5

> No backend, old or new, can leave a label key wrapped by the old key.

1. One contract migration, `-- pulpe:safe-after` the release in production when it merges: nullable `dek_wrapped_label_key text` on `user_encryption_key`, with a `CHECK` that the two wrapped columns are never both set. That check is also what refuses a backend older than this phase that would give a bound row a second key.
2. `rekey_user_encrypted_data_with_label_key`, modelled on v5 in `20261202140000_asset_transfers.sql`: the v5 parameters plus the label key wrapped by the new key. `SECURITY DEFINER`, empty `search_path`, execute granted to `service_role` only.
3. It takes the table locks in the order of v1 to v5, then locks the key row before reading it. A bound row requires the parameter and gets it written; a row that is not bound ignores it. `key_check` is still written last.
4. v5 is re-created with its signature: under the same locks and the key-row lock it raises `rekey: label key requires v6` for a bound row, then hands its payload to v6. v1 to v4 forward to it and refuse too.
5. `replace_user_label_values` is re-created in the same migration: under its key-row lock it raises for a bound row, forward and reverse.
6. `rekey_label_key_rolling_deploy.sql` on the model of `rekey_asset_transfer_rolling_deploy.sql`, listed in the tests README; `replace_user_label_values.sql` gains the bound-row case.

### `3)` Carry the label key through PIN change and recovery

> The backend always sends the label key wrapped by the new key.

1. `supabase-encryption-key.repository.ts`, its port and `encryption.entity.ts`: `findSaltByUserId` and `findByUserId` both return both wrapped columns, since requests read the key row through the first (`aes-gcm.crypto-service.ts:303, 1442`) and the PIN entry and the rekey through the second. The conditional creation of phase 4 now writes only when both are null. `rekeyUserData` calls v6 with the new parameter, a scalar that needs no Zod schema.
2. `aes-gcm.crypto-service.ts`, `reEncryptAllUserData`: unwrap the label key from the row read by `changePinRekey` or `recoverWithKey`, with the server key or with the old PIN-bound key, wrap it with the new one, and send it whatever the state read; a row with no label key sends none. The function decides under its lock whether to store it, which closes the window where a binding lands between that read and the lock.
3. Extend the specs and `encryption.integration.spec.ts` with the PIN change and recovery cases of the Test Scope.

### `4)` Bind at the first validated request

> One conditional update per account, once, behind its own switch.

1. `environment.ts`: `LABEL_KEY_PIN_BINDING_SCOPE` (`off` by default, `listed`, `all`), read with `LABEL_ENCRYPTION_USER_IDS`; cases in `environment.spec.ts`; documented in `.env.example`.
2. `aes-gcm.crypto-service.ts`: bind wherever a key has just been checked against the canary with the key row in hand: `verifyExistingKeyCheck`, which is the PIN entry and fills the cache (`:432-453`), the two branches of `ensureUserDEK` that read the row (`:266-291`), `getUserDEK` (`:303-326`) and the initial setup of `createRecoveryKey` (`:499-503`). A cache hit reads no row and binds nothing. For a row the switch covers that still holds a server-wrapped label key, in one synchronous block: copy the PIN-bound key, unwrap the label key with the server key, wrap it with the copy, unwrap the result and compare it with the label key, zero the copy.
3. `supabase-encryption-key.repository.ts`: one update sets the new wrap and clears the server-wrapped column, only where `key_check` and the server-wrapped value still equal the ones read and no wrap by the PIN-bound key exists. No row matched means another request or a PIN change went first: nothing to do.
4. A failed binding never fails the request: one warning with the error type, retried the next time a key is validated against the key row. A request whose client key is the public demo constant never binds, wherever it enters: the web demo sends `DEMO_CLIENT_KEY_BUFFER` on ordinary requests (`demo-initializer.service.ts:102, 171`), so `ensureDemoUserDEK` is not its only path.
5. `getLabelKeyFor`, for a row that is bound or that the switch covers, first validates the request's key as an amount read does, by a cached validation or a derivation compared with the canary, and answers the 400 of phase 1 on a stale key. The label key of a bound row is unwrapped in that same step, before any wait, and kept with the validated cache entry: no request unwraps it later with a buffer another request may have zeroed (`:277`, `:1404-1408`). The per-user cache of phase 4 serves only the other accounts: demo, rows with no vault, accounts outside the switch.
6. A stored wrap that a validated key does not open is a defect, not a stale key: an internal error with the operation name and no key material.
7. Every route that reads a label carries the client key. The routes without one (`@SkipClientKey`: the vault endpoints, the assistant connections and consent, feedback) read none: check that list again when the phase starts.
8. `replace-account-labels.use-case.ts`: refuse a bound account, forward and reverse, with a reason and no write. It takes the label key from the key row with the server key, never through a request; the function of task 2 refuses the same account again under its lock, which closes the gap between this check and the write.
9. Specs: the PIN entry, the first read with an empty cache, the two races with a PIN change, the two-device case, the cache cleared mid-binding, the cached key zeroed during a bound read, the name-only route with a stale key, the switch back to `off`, the demo account.

### `5)` Observe

> Know how many accounts are bound and whether a binding failed.

1. One structured log line per binding: outcome and duration, never key material.
2. `label-encryption-status.cron.ts`: add the number of accounts by label key state, server-wrapped or bound, and of bound accounts holding a label without the marker.
3. Alert on a binding warning, through the channel chosen in phase 5.

### `6)` Types and documentation

> Types and the reference doc match the new function.

1. `bun run generate-types:local`, then `bun run format`.
2. `docs/ENCRYPTION.md`: the rekey section names v6; the binding, its switch, why it cannot be undone, that no release older than this phase may serve traffic once an account is bound, and that labels written with the write switch off stay in clear for a bound account until edited.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | The seven specs and the four SQL tests pass on the untouched code |
| 2    | `rekey_label_key_rolling_deploy.sql` passes: v1 to v5 raise for a bound account, v6 stores the new wrap or nothing, an account that is not bound rekeys through v5 as today, and `replace_user_label_values` raises for a bound row |
| 3    | After a PIN change and after a recovery, every label of a bound account reads with the new key, no label row changed, and the existing rekey cases stay green |
| 4    | A covered account is bound by its PIN entry or by its first read that validates the key against the key row, the race and cache cases pass, a stale key answers 400 on every label route, a demo request binds nothing, and with the switch `off` no row changes |
| 5    | A forced binding failure produces its log line and its alert; the daily line shows the counts by state |
| 6    | `database.types.ts` exposes v6 and the new column; `docs/ENCRYPTION.md` describes the binding and its limits |
