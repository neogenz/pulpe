import { describe, expect, it } from 'bun:test';
import type { BusinessException } from '@common/exceptions/business.exception';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { doubleOf } from '@/test/test-mocks';
import { SupabaseEncryptionKeyRepository } from './supabase-encryption-key.repository';

const USER_ID = 'user-1';

/** The calls of each query are checked whole: a dropped user filter would reach every account. */
function setup(respond: Parameters<typeof query>[0]) {
  const { builder, calls, argsOf } = query(respond);
  const key = { builder, calls, argsOf };
  const { client } = fakeSupabase({
    user_encryption_key: [key, key],
    'rpc:rekey_user_encrypted_data_with_asset_transfers': [key],
  });
  const repo = new SupabaseEncryptionKeyRepository(
    doubleOf<SupabaseService>({ getServiceRoleClient: () => client }),
  );
  return { repo, argsOf };
}

const NO_ROW = pgError('PGRST116');

describe('SupabaseEncryptionKeyRepository', () => {
  it.each([
    [
      'findSaltByUserId',
      (r: SupabaseEncryptionKeyRepository) => r.findSaltByUserId(USER_ID),
    ],
    [
      'findByUserId',
      (r: SupabaseEncryptionKeyRepository) => r.findByUserId(USER_ID),
    ],
    [
      'upsertSalt',
      (r: SupabaseEncryptionKeyRepository) =>
        r.upsertSalt(USER_ID, 'SECRET', 1),
    ],
    [
      'updateWrappedDEK',
      (r: SupabaseEncryptionKeyRepository) =>
        r.updateWrappedDEK(USER_ID, 'SECRET'),
    ],
    [
      'updateWrappedDEKIfNull',
      (r: SupabaseEncryptionKeyRepository) =>
        r.updateWrappedDEKIfNull(USER_ID, 'SECRET'),
    ],
    [
      'updateKeyCheckIfNull',
      (r: SupabaseEncryptionKeyRepository) =>
        r.updateKeyCheckIfNull(USER_ID, 'SECRET'),
    ],
    [
      'initializeVaultIfEmpty',
      (r: SupabaseEncryptionKeyRepository) =>
        r.initializeVaultIfEmpty(USER_ID, 'SECRET', 'SECRET'),
    ],
  ])(
    '%s answers a database error with one opaque failure',
    async (operation, call) => {
      for (const dbError of [
        { code: '40001', message: 'serialization failure' },
        {},
      ]) {
        const { repo } = setup(() => ({ data: null, error: dbError }));

        const failure = (await call(repo).then(
          () => null,
          (error: unknown) => error,
        )) as BusinessException;

        expect(failure.code).toBe('ERR_ENCRYPTION_REPOSITORY_FAILURE');
        expect(failure.message).toBe('Encryption key store unavailable');
        expect(failure.details).toBeUndefined();
        expect(failure.loggingContext).toEqual({ userId: USER_ID, operation });
        expect(failure.cause).toBe(dbError);
        expect(JSON.stringify(failure)).not.toContain('SECRET');
      }
    },
  );

  describe('reads', () => {
    it('reads the row of the user, the wrapped key only when it is needed', async () => {
      const key = { salt: 'abc', kdf_iterations: 600_000, key_check: null };
      const { repo, argsOf } = setup(row(key));

      expect(await repo.findSaltByUserId(USER_ID)).toEqual(key);
      expect(await repo.findByUserId(USER_ID)).toEqual(key as never);

      expect(argsOf('select')).toEqual([
        ['salt, kdf_iterations, key_check'],
        ['salt, kdf_iterations, wrapped_dek, key_check'],
      ]);
      expect(argsOf('eq')).toEqual([
        ['user_id', USER_ID],
        ['user_id', USER_ID],
      ]);
    });

    it('answers null when the user has no row', async () => {
      const { repo } = setup(NO_ROW);

      expect(await repo.findSaltByUserId(USER_ID)).toBeNull();
      expect(await repo.findByUserId(USER_ID)).toBeNull();
    });
  });

  describe('getVaultStatus', () => {
    it.each([
      ['check', 'wrapped', [true, true, true]],
      ['check', null, [true, false, false]],
      [null, 'wrapped', [false, true, false]],
      [null, null, [false, false, false]],
    ])(
      'reads key_check %p and wrapped_dek %p as %p',
      async (keyCheck, wrappedDek, flags) => {
        const { repo } = setup(
          row({ key_check: keyCheck, wrapped_dek: wrappedDek }),
        );

        expect(Object.values(await repo.getVaultStatus(USER_ID))).toEqual(
          flags,
        );
      },
    );

    it('is all false without a row', async () => {
      expect(await setup(NO_ROW).repo.getVaultStatus(USER_ID)).toEqual({
        pinCodeConfigured: false,
        recoveryKeyConfigured: false,
        vaultCodeConfigured: false,
      });
    });
  });

  describe('writes', () => {
    it('upserts the salt without replacing one already stored', async () => {
      const { repo, argsOf } = setup(row(null));

      await repo.upsertSalt(USER_ID, 'deadbeef', 600_000);

      expect(argsOf('upsert')).toEqual([
        [
          { user_id: USER_ID, salt: 'deadbeef', kdf_iterations: 600_000 },
          { onConflict: 'user_id', ignoreDuplicates: true },
        ],
      ]);
    });

    it('updates the wrapped key of the user only', async () => {
      const { repo, argsOf } = setup(row(null));

      await repo.updateWrappedDEK(USER_ID, 'wrapped');

      expect(argsOf('update')).toEqual([[{ wrapped_dek: 'wrapped' }]]);
      expect(argsOf('eq')).toEqual([['user_id', USER_ID]]);
      expect(argsOf('is')).toEqual([]);
    });

    it('writes the key check only over an empty one', async () => {
      const { repo, argsOf } = setup(row(null));

      await repo.updateKeyCheckIfNull(USER_ID, 'check');

      expect(argsOf('update')).toEqual([
        [{ key_check: 'check', updated_at: expect.any(String) }],
      ]);
      expect(argsOf('eq')).toEqual([['user_id', USER_ID]]);
      expect(argsOf('is')).toEqual([['key_check', null]]);
    });

    it('writes the wrapped key only over an empty one, and says whether it did', async () => {
      const { repo, argsOf } = setup(row({ user_id: USER_ID }));

      expect(await repo.updateWrappedDEKIfNull(USER_ID, 'wrapped')).toBe(true);

      expect(argsOf('update')).toEqual([
        [{ wrapped_dek: 'wrapped', updated_at: expect.any(String) }],
      ]);
      expect(argsOf('eq')).toEqual([['user_id', USER_ID]]);
      expect(argsOf('is')).toEqual([['wrapped_dek', null]]);
      expect(argsOf('select')).toEqual([['user_id']]);
      expect(
        await setup(row(null)).repo.updateWrappedDEKIfNull(USER_ID, 'wrapped'),
      ).toBe(false);
    });

    it('initializes a vault only when both columns are empty, and says whether it did', async () => {
      const { repo, argsOf } = setup(row({ user_id: USER_ID }));

      expect(
        await repo.initializeVaultIfEmpty(USER_ID, 'check', 'wrapped'),
      ).toBe(true);

      expect(argsOf('update')).toEqual([
        [
          {
            key_check: 'check',
            wrapped_dek: 'wrapped',
            updated_at: expect.any(String),
          },
        ],
      ]);
      expect(argsOf('eq')).toEqual([['user_id', USER_ID]]);
      expect(argsOf('is')).toEqual([
        ['key_check', null],
        ['wrapped_dek', null],
      ]);
      expect(argsOf('select')).toEqual([['user_id']]);
      expect(
        await setup(row(null)).repo.initializeVaultIfEmpty(USER_ID, 'c', 'w'),
      ).toBe(false);
    });
  });

  describe('rekeyUserData', () => {
    const ID = '8a0f6c80-1234-4e5f-89ab-111111111111';
    const payloads = {
      p_budget_lines: [],
      p_transactions: [],
      p_template_lines: [],
      p_savings_goals: [],
      p_monthly_budgets: [],
      p_plan_withdrawals: [{ id: ID, amount: 'plan' }],
      p_asset_snapshots: [{ id: ID, value: 'snapshot' }],
      p_asset_transfers: [{ id: ID, amount: 'transfer' }],
    };

    it('sends every table, the starting amount and the new key check in one call', async () => {
      const { repo, argsOf } = setup(row(null));

      await repo.rekeyUserData(USER_ID, payloads, 'starting', 'check-new');

      expect(argsOf('rpc')).toEqual([
        [
          {
            ...payloads,
            p_user_id: USER_ID,
            p_starting_amount: 'starting',
            p_key_check: 'check-new',
          },
        ],
      ]);
    });

    it('throws ENCRYPTION_REKEY_FAILED with the RPC error as cause', async () => {
      const message = 'rekey: asset_snapshot holds 1 rows, payload carries 0';
      const { repo } = setup(pgError('P0001', message));

      await expect(
        repo.rekeyUserData(USER_ID, payloads, null, 'check-new'),
      ).rejects.toMatchObject({
        code: 'ERR_ENCRYPTION_REKEY_FAILED',
        loggingContext: { userId: USER_ID, operation: 'rekey.rpc_failure' },
        cause: { code: 'P0001', message },
      });
    });
  });
});
