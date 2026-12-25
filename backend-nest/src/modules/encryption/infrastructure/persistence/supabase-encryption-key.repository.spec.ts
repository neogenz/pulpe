import { describe, it, expect, mock } from 'bun:test';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { BusinessException } from '@common/exceptions/business.exception';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseEncryptionKeyRepository } from './supabase-encryption-key.repository';

const USER_ID = 'user-1';

/** Each step of the query is its own spy: a dropped user filter would reach every account. */
function setup(result: { data: unknown; error: object | null }) {
  const query: Record<string, unknown> = {
    then: (...handlers: Parameters<Promise<unknown>['then']>) =>
      Promise.resolve(result).then(...handlers),
  };
  const step = () => mock((..._args: unknown[]) => query);
  const steps = {
    select: step(),
    eq: step(),
    is: step(),
    update: step(),
    upsert: step(),
    single: step(),
    maybeSingle: step(),
  };
  Object.assign(query, steps);
  const from = mock((_table: string) => query);
  const rpc = mock(async (..._args: unknown[]) => result);
  const repo = new SupabaseEncryptionKeyRepository({
    getServiceRoleClient: () => ({ from, rpc }),
  } as unknown as SupabaseService);
  return { repo, from, rpc, ...steps };
}

const found = (data: unknown) => setup({ data, error: null });
const NO_ROW = {
  data: null,
  error: { code: 'PGRST116', message: 'not found' },
};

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
        const { repo } = setup({ data: null, error: dbError });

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
      const row = { salt: 'abc', kdf_iterations: 600_000, key_check: null };
      const { repo, from, select, eq } = found(row);

      expect(await repo.findSaltByUserId(USER_ID)).toEqual(row);
      expect(await repo.findByUserId(USER_ID)).toEqual(row as never);

      expect(from).toHaveBeenCalledWith('user_encryption_key');
      expect(select.mock.calls).toEqual([
        ['salt, kdf_iterations, key_check'],
        ['salt, kdf_iterations, wrapped_dek, key_check'],
      ]);
      expect(eq.mock.calls).toEqual([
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
        const { repo } = found({
          key_check: keyCheck,
          wrapped_dek: wrappedDek,
        });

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
      const { repo, upsert } = found(null);

      await repo.upsertSalt(USER_ID, 'deadbeef', 600_000);

      expect(upsert.mock.calls).toEqual([
        [
          { user_id: USER_ID, salt: 'deadbeef', kdf_iterations: 600_000 },
          { onConflict: 'user_id', ignoreDuplicates: true },
        ],
      ]);
    });

    it('updates the wrapped key of the user only', async () => {
      const { repo, update, eq, is } = found(null);

      await repo.updateWrappedDEK(USER_ID, 'wrapped');

      expect(update.mock.calls).toEqual([[{ wrapped_dek: 'wrapped' }]]);
      expect(eq.mock.calls).toEqual([['user_id', USER_ID]]);
      expect(is).not.toHaveBeenCalled();
    });

    it('writes the key check only over an empty one', async () => {
      const { repo, update, eq, is } = found(null);

      await repo.updateKeyCheckIfNull(USER_ID, 'check');

      expect(update.mock.calls).toEqual([
        [{ key_check: 'check', updated_at: expect.any(String) }],
      ]);
      expect(eq.mock.calls).toEqual([['user_id', USER_ID]]);
      expect(is.mock.calls).toEqual([['key_check', null]]);
    });

    it('writes the wrapped key only over an empty one, and says whether it did', async () => {
      const { repo, update, eq, is, select } = found({ user_id: USER_ID });

      expect(await repo.updateWrappedDEKIfNull(USER_ID, 'wrapped')).toBe(true);

      expect(update.mock.calls).toEqual([
        [{ wrapped_dek: 'wrapped', updated_at: expect.any(String) }],
      ]);
      expect(eq.mock.calls).toEqual([['user_id', USER_ID]]);
      expect(is.mock.calls).toEqual([['wrapped_dek', null]]);
      expect(select.mock.calls).toEqual([['user_id']]);
      expect(
        await found(null).repo.updateWrappedDEKIfNull(USER_ID, 'wrapped'),
      ).toBe(false);
    });

    it('initializes a vault only when both columns are empty, and says whether it did', async () => {
      const { repo, update, eq, is, select } = found({ user_id: USER_ID });

      expect(
        await repo.initializeVaultIfEmpty(USER_ID, 'check', 'wrapped'),
      ).toBe(true);

      expect(update.mock.calls).toEqual([
        [
          {
            key_check: 'check',
            wrapped_dek: 'wrapped',
            updated_at: expect.any(String),
          },
        ],
      ]);
      expect(eq.mock.calls).toEqual([['user_id', USER_ID]]);
      expect(is.mock.calls).toEqual([
        ['key_check', null],
        ['wrapped_dek', null],
      ]);
      expect(select.mock.calls).toEqual([['user_id']]);
      expect(
        await found(null).repo.initializeVaultIfEmpty(USER_ID, 'c', 'w'),
      ).toBe(false);
    });
  });

  describe('rekeyUserData', () => {
    const payloads = {
      budgetLines: [],
      transactions: [],
      templateLines: [],
      savingsGoals: [],
      monthlyBudgets: [],
      planWithdrawals: [
        { id: '8a0f6c80-1234-4e5f-89ab-111111111111', amount: 'plan' },
      ],
      assetSnapshots: [
        { id: '8a0f6c80-1234-4e5f-89ab-222222222222', value: 'snapshot' },
      ],
      assetTransfers: [
        { id: '8a0f6c80-1234-4e5f-89ab-333333333333', amount: 'transfer' },
      ],
      startingAmount: 'starting',
    };

    it('rekeys through the v5 RPC with the transfers, the starting amount and the canary', async () => {
      const { repo, rpc } = setup({ data: null, error: null });

      await repo.rekeyUserData(USER_ID, payloads, 'check-new');

      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith(
        'rekey_user_encrypted_data_with_asset_transfers',
        {
          p_user_id: USER_ID,
          p_asset_transfers: payloads.assetTransfers,
          p_starting_amount: 'starting',
          p_asset_snapshots: payloads.assetSnapshots,
          p_plan_withdrawals: payloads.planWithdrawals,
          p_budget_lines: [],
          p_transactions: [],
          p_template_lines: [],
          p_savings_goals: [],
          p_monthly_budgets: [],
          p_key_check: 'check-new',
        },
      );
    });

    it('throws ENCRYPTION_REKEY_FAILED with the RPC error as cause', async () => {
      const dbError = {
        code: 'P0001',
        message: 'rekey: asset_snapshot holds 1 rows, payload carries 0',
      };
      const { repo } = setup({ data: null, error: dbError });

      await expect(
        repo.rekeyUserData(USER_ID, payloads, 'check-new'),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ENCRYPTION_REKEY_FAILED.code,
        loggingContext: { userId: USER_ID, operation: 'rekey.rpc_failure' },
        cause: dbError,
      });
    });
  });
});
