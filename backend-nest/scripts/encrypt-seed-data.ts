/**
 * seed.sql inserts plaintext amounts. This encrypts them, so that the demo
 * account opens with PIN "1234".
 *
 * Usage: bun --env-file=.env.local scripts/encrypt-seed-data.ts
 */
import 'reflect-metadata';
import { pbkdf2Sync } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { fetchRowsByParentIds } from '@common/utils/postgrest-pagination';
import { AesGcmCryptoService } from '@modules/encryption/infrastructure/crypto/aes-gcm.crypto-service';
import {
  ENCRYPTED_TABLES,
  type EncryptedRow,
} from '@modules/encryption/infrastructure/persistence/schemas/rpc-payload.schemas';
import { SupabaseEncryptionKeyRepository } from '@modules/encryption/infrastructure/persistence/supabase-encryption-key.repository';
import { SupabaseService } from '@modules/supabase/supabase.service';

const TEST_USER_ID = '11111111-1111-1111-8111-111111111111';
const TEST_PIN = '1234';
// Fixed, so that every reset gives the same key and an unlocked app stays unlocked.
const SEED_SALT_HEX = 'deadbeefcafebabe1234567890abcdef';
const CLIENT_KEY_LENGTH = 32;

const config = new ConfigService();
const supabaseService = new SupabaseService(config);
const supabase = supabaseService.getServiceRoleClient();
const keys = new SupabaseEncryptionKeyRepository(supabaseService);
const crypto = new AesGcmCryptoService(console, config, keys);

async function openVault(): Promise<Buffer> {
  await supabase
    .from('user_encryption_key')
    .upsert({ user_id: TEST_USER_ID, salt: SEED_SALT_HEX, key_check: null })
    .throwOnError();

  // The same derivation as the apps: PBKDF2 over the PIN.
  const { salt, kdfIterations } = await crypto.getUserSalt(TEST_USER_ID);
  const clientKey = pbkdf2Sync(
    TEST_PIN,
    Buffer.from(salt, 'hex'),
    kdfIterations,
    CLIENT_KEY_LENGTH,
    'sha256',
  );
  const dek = await crypto.getDekFor({ id: TEST_USER_ID, clientKey });
  await keys.updateKeyCheckIfNull(TEST_USER_ID, crypto.generateKeyCheck(dek));
  return dek;
}

async function ownedIds(table: 'monthly_budget' | 'template') {
  const { data } = await supabase
    .from(table)
    .select('id')
    .eq('user_id', TEST_USER_ID)
    .throwOnError();
  return data.map(({ id }) => id);
}

const isPlaintext = (value: string | null): value is string =>
  value !== null && /^-?\d+(\.\d+)?$/.test(value);

const dek = await openVault();
const scopes = {
  user_id: [TEST_USER_ID],
  budget_id: await ownedIds('monthly_budget'),
  template_id: await ownedIds('template'),
};

for (const { table, scope, columns } of ENCRYPTED_TABLES) {
  const names = Object.keys(columns);
  const rows = await fetchRowsByParentIds(
    scopes[scope],
    (ids, from, to) =>
      // A table name read from a list loses the row type.
      supabase
        .from(table as 'budget_line')
        .select(['id', ...names].join(', '))
        .in(scope, ids)
        .order('id')
        .range(from, to) as unknown as PromiseLike<{
        data: EncryptedRow[] | null;
        error: unknown;
      }>,
  );

  let encryptedRows = 0;
  for (const { id, ...amounts } of rows) {
    const encrypted = Object.entries(amounts).flatMap(([name, value]) =>
      isPlaintext(value)
        ? [[name, crypto.encryptAmount(Number(value), dek)]]
        : [],
    );
    if (encrypted.length === 0) continue;
    await supabase
      .from(table as 'budget_line')
      .update(Object.fromEntries(encrypted))
      .eq('id', id)
      .throwOnError();
    encryptedRows++;
  }
  console.log(`${table}: ${encryptedRows} rows encrypted`);
}
console.log(`Login with PIN: ${TEST_PIN}`);
