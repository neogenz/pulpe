---
description: Split-key encryption for financial amounts — AES-256-GCM, HKDF, DEK derivation
paths:
  - "backend-nest/**/encrypt*.ts"
  - "backend-nest/**/budget*.ts"
  - "backend-nest/**/transaction*.ts"
  - "backend-nest/**/budget-line*.ts"
  - "backend-nest/**/template*.ts"
  - "backend-nest/**/savings-goal*.ts"
  - "backend-nest/**/tag*.ts"
  - "backend-nest/**/demo*.ts"
  - "backend-nest/supabase/migrations/**/*.sql"
---

# Encryption (Backend)

Read `docs/ENCRYPTION.md` for the complete architecture. This rule summarizes the patterns for daily development.

## Architecture: Split-Key

```
DEK = HKDF-SHA256(clientKey + masterKey, salt, "pulpe-dek-{userId}")
```

| Factor | Origin | Storage |
|--------|--------|---------|
| `clientKey` | Frontend PBKDF2 from PIN code | `X-Client-Key` header, sessionStorage |
| `masterKey` | `ENCRYPTION_MASTER_KEY` env var | Server only |
| `salt` | Random per user | `user_encryption_key` table (service_role only) |

DEK is never stored — recalculated per request (with 5-min memory cache).

## Encrypted Columns

| Table | Columns (type `text`) |
|-------|----------------------|
| `budget_line` | `amount`, `original_amount` |
| `transaction` | `amount`, `original_amount` |
| `template_line` | `amount`, `original_amount` |
| `savings_goal` | `target_amount`, `initial_amount`, `original_target_amount` |
| `monthly_budget` | `ending_balance` |
| `savings_goal_plan_withdrawal` | `amount` |
| `asset_snapshot` | `value` |
| `asset_transfer` | `amount` |

`original_amount` / `original_target_amount` hold the multi-currency source amount; `exchange_rate`
sits next to them as plaintext `NUMERIC(18,8)`, so the two ciphertexts are mathematically linked.

Each column stores AES-256-GCM ciphertext encoded in base64, or `null`.

## Write Rule

All financial amounts MUST be encrypted via `ENCRYPTION_PORT` before writing to the database. Repositories inject `EncryptionPort` and write through `src/common/utils/row-encoders.ts`: `encryptMoneyColumns(encryption, input, dek)` for a line or a movement (both amounts and the currency columns), `encryptAmounts(encryption, { column: amount }, dek)` for other columns. `null` clears a column, `undefined` leaves it out. Call `ensureDekFor(user)` once per write, a list included, then encrypt every amount without awaiting in between.

Demo mode uses `DEMO_CLIENT_KEY_BUFFER` — same encryption pipeline as real users.

## AES-256-GCM Format

```
base64(IV[12 bytes] || authTag[16 bytes] || ciphertext)
```

## Key Files

| File | Role |
|------|------|
| `encryption/infrastructure/crypto/aes-gcm.crypto-service.ts` | DEK derivation, AES-GCM encrypt/decrypt, wrap/unwrap, rekey RPC, cache. Implements `ENCRYPTION_PORT` (read-only primitives) + exposes wrap/unwrap/recovery for in-module use cases |
| `encryption/infrastructure/persistence/supabase-encryption-key.repository.ts` | Reads and writes the `user_encryption_key` table, on the service role |
| `encryption/infrastructure/http/encryption.controller.ts` | `/salt`, `/validate-key`, `/vault-status`, `/setup-recovery`, `/regenerate-recovery`, `/verify-recovery-key`, `/recover`, `/change-pin`. Reads the vault status from the key repository, the salt and the recovery key check from the crypto service |
| `encryption/application/*.use-case.ts` | The flows that have a rule or a log line (validate-user-key, setup-recovery-key, regenerate-recovery-key, recover-with-recovery-key, change-pin) |
| `client-key-cleanup.interceptor.ts` | Wipes clientKey from memory after request (`buffer.fill(0)`) |

See [ADR-0008](../../../docs/adr/0008-encryption-service-decomposition.md) for the decomposition rationale.

## Patterns

Repositories own the encryption boundary. Use cases work with plain numbers and never inject `ENCRYPTION_PORT` for read paths. See [ADR-0004](../../../docs/adr/0004-repos-return-decrypted-entities.md).

### Reading encrypted data (inside the repository)

```typescript
@Injectable()
export class SupabaseBudgetLineRepository {
  constructor(
    private readonly supabaseProvider: AuthenticatedSupabaseProvider,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  async findBySavingsWithdrawalGroupId(groupId: string): Promise<BudgetLine[]> {
    const { data } = await this.supabaseProvider.client
      .from('budget_line').select('*').eq('savings_withdrawal_group_id', groupId);
    const dek = await this.encryption.getDekFor(this.supabaseProvider.user);
    return data.map(row => this.toEntity(row, dek));  // returns plain-number entities
  }
}
```

### Writing encrypted data (inside the repository)

```typescript
async insert(input: BudgetLineCreateInput): Promise<BudgetLine> {
  const user = this.supabaseProvider.user;
  const encryptionKey = await this.encryption.ensureDekFor(user);
  const { data } = await this.supabaseProvider.client.from('budget_line')
    .insert({
      budget_id: input.budgetId,
      name: input.name,
      // …the other columns, listed by hand
      ...encryptMoneyColumns(this.encryption, input, encryptionKey),
    })
    .select().single();
  const dek = await this.encryption.getDekFor(user);
  return this.toEntity(data, dek);
}
```

### Use case (no encryption awareness)

```typescript
async execute(input: BudgetLineCreate, user: AuthenticatedUser): Promise<BudgetLine> {
  assertNameNotBlank(input.name);
  const entity = await this.repo.insert(input);  // plain numbers in, decrypted entity out
  await this.budgetRecalculation.recalculate([entity.budgetId]);
  return entity;
}
```

## Security Rules

- **Never** log financial amounts (encrypted or decrypted)
- **Never** store DEK — always derive from clientKey + masterKey + salt
- **Always** use `{ cause: error }` when catching encryption errors
- **Always** wipe clientKey from memory after use (`buffer.fill(0)`)
- `user_encryption_key` table: `authenticated` and `anon` are fully revoked. All table access and rekey entry points use the explicit `service_role` repository path. Never restore grants to unblock a flow; see `docs/ENCRYPTION.md`
- Rate limiting: 5 different wrong client keys per user per minute, on every route together (`AesGcmCryptoService`); `/validate-key` (5 calls/min), `/recover` and `/change-pin` (5 calls/hour)
