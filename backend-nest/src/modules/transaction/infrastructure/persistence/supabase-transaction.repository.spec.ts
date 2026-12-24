import { describe, it, expect, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import { SupabaseTransactionRepository } from './supabase-transaction.repository';
import { BusinessException } from '@common/exceptions/business.exception';
import type { TransactionRow } from '../../domain/transaction.entity';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const mockRow: TransactionRow = {
  id: 'txn-1',
  import_fingerprint: null,
  budget_id: 'budget-1',
  budget_line_id: null,
  account_id: null,
  asset_id: null,
  amount: 'encrypted',
  name: 'Restaurant',
  kind: 'expense' as const,
  transaction_date: '2024-01-15T12:00:00Z',
  checked_at: null,
  created_at: '2024-01-15T12:00:00Z',
  updated_at: '2024-01-15T12:00:00Z',
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
  source_savings_goal_id: null,
  source_savings_goal_name: null,
};

function createMockEncryption(): EncryptionPort {
  const dek = Buffer.from('dek');
  return {
    ensureUserDEK: jest.fn().mockResolvedValue(dek),
    getUserDEK: jest.fn().mockResolvedValue(dek),
    getDekFor: jest.fn().mockResolvedValue(dek),
    decryptAmount: jest.fn().mockReturnValue(50),
    tryDecryptAmount: jest.fn().mockReturnValue(50),
    encryptAmount: jest.fn().mockReturnValue('encrypted'),
    decryptRowAmountFields: jest.fn().mockImplementation((row) => ({
      ...row,
      amount: 50,
      original_amount: null,
    })),
  } as unknown as EncryptionPort;
}

function createMockProvider(
  fromFn: (table: string) => unknown,
  rpcFn?: jest.Mock,
): AuthenticatedSupabaseProvider {
  const client = {
    from: fromFn,
    rpc: rpcFn ?? jest.fn(),
  } as unknown as AuthenticatedSupabaseClient;

  return {
    get client() {
      return client;
    },
    get user() {
      return mockUser;
    },
  } as unknown as AuthenticatedSupabaseProvider;
}

function createMockLogger(): InfoLogger {
  return {
    info: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    trace: jest.fn(),
  } as unknown as InfoLogger;
}

describe('SupabaseTransactionRepository', () => {
  let repo: SupabaseTransactionRepository;

  describe('hasAnyTransaction', () => {
    function repoAnswering(result: { data: unknown; error: unknown }) {
      const maybeSingle = jest.fn().mockResolvedValue(result);
      const provider = createMockProvider(() => ({
        select: () => ({ limit: () => ({ maybeSingle }) }),
      }));
      return new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );
    }

    it('should be true when the caller holds a transaction', async () => {
      repo = repoAnswering({ data: { id: 'txn-1' }, error: null });

      expect(await repo.hasAnyTransaction()).toBe(true);
    });

    it('should be false when the caller holds none', async () => {
      repo = repoAnswering({ data: null, error: null });

      expect(await repo.hasAnyTransaction()).toBe(false);
    });

    it('should throw BusinessException when the query fails', async () => {
      repo = repoAnswering({ data: null, error: { message: 'boom' } });

      await expect(repo.hasAnyTransaction()).rejects.toThrow(BusinessException);
    });
  });

  describe('findById', () => {
    it('should return a decrypted entity on success', async () => {
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.findById('txn-1');

      expect(result.id).toBe('txn-1');
      expect(result.budgetId).toBe('budget-1');
      expect(result.amount).toBe(50);
    });

    it('should throw BusinessException when not found', async () => {
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { message: 'Not found' },
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(repo.findById('missing')).rejects.toThrow(BusinessException);
    });
  });

  describe('insert', () => {
    it('should return inserted entity on success', async () => {
      const provider = createMockProvider(() => ({
        insert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.insert({
        budgetId: 'budget-1',
        name: 'Restaurant',
        amount: 50,
        kind: 'expense',
        transactionDate: '2024-01-15T12:00:00Z',
      });

      expect(result.id).toBe('txn-1');
      expect(result.amount).toBe(50);
    });

    it('should throw TRANSACTION_ALREADY_EXISTS on 23505 error', async () => {
      const provider = createMockProvider(() => ({
        insert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: '23505', message: 'Duplicate key' },
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(
        repo.insert({
          budgetId: 'budget-1',
          name: 'Restaurant',
          amount: 50,
          kind: 'expense',
          transactionDate: '2024-01-15T12:00:00Z',
        }),
      ).rejects.toThrow(BusinessException);
    });

    it('should throw TRANSACTION_CREATE_FAILED on generic error', async () => {
      const provider = createMockProvider(() => ({
        insert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: '42000', message: 'DB error' },
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(
        repo.insert({
          budgetId: 'budget-1',
          name: 'Restaurant',
          amount: 50,
          kind: 'expense',
          transactionDate: '2024-01-15T12:00:00Z',
        }),
      ).rejects.toThrow(BusinessException);
    });

    it('should link provided tagIds via atomic replace RPC and return them on the entity', async () => {
      const mockRpc = jest.fn().mockResolvedValue({ error: null });
      const provider = createMockProvider(
        () => ({
          insert: () => ({
            select: () => ({
              single: jest
                .fn()
                .mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
        }),
        mockRpc,
      );
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.insert({
        budgetId: 'budget-1',
        name: 'Restaurant',
        amount: 50,
        kind: 'expense',
        tagIds: ['tag-1', 'tag-2'],
        transactionDate: '2024-01-15T12:00:00Z',
      });

      expect(mockRpc).toHaveBeenCalledWith('replace_transaction_tags', {
        p_transaction_id: 'txn-1',
        p_tag_ids: ['tag-1', 'tag-2'],
      });
      expect(result.tagIds).toEqual(['tag-1', 'tag-2']);
    });

    it('should map FK violation on tag link to TAG_NOT_FOUND and delete the created transaction', async () => {
      const compensationDeletes: string[] = [];
      const mockRpc = jest.fn().mockResolvedValue({
        error: { code: '23503', message: 'FK violation' },
      });
      const provider = createMockProvider(() => {
        return {
          insert: () => ({
            select: () => ({
              single: jest
                .fn()
                .mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
          delete: () => ({
            eq: (column: string, value: string) => {
              compensationDeletes.push(`${column}=${value}`);
              return Promise.resolve({ error: null });
            },
          }),
        };
      }, mockRpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(
        repo.insert({
          budgetId: 'budget-1',
          name: 'Restaurant',
          amount: 50,
          kind: 'expense',
          tagIds: ['foreign-tag'],
          transactionDate: '2024-01-15T12:00:00Z',
        }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(compensationDeletes).toEqual(['id=txn-1']);
    });

    it('should warn when tag-link compensation delete fails and rethrow the tag error', async () => {
      const tagError = { code: '23503', message: 'FK violation' };
      const cleanupError = { code: '08006', message: 'connection lost' };
      const logger = createMockLogger();
      const provider = createMockProvider(
        () => ({
          insert: () => ({
            select: () => ({
              single: jest
                .fn()
                .mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
          delete: () => ({
            eq: jest.fn().mockResolvedValue({ error: cleanupError }),
          }),
        }),
        jest.fn().mockResolvedValue({ error: tagError }),
      );
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        logger,
      );

      await expect(
        repo.insert({
          budgetId: 'budget-1',
          name: 'Restaurant',
          amount: 50,
          kind: 'expense',
          transactionDate: '2024-01-15T12:00:00Z',
          tagIds: ['missing-tag'],
        }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(logger.warn).toHaveBeenCalledWith(
        {
          operation: 'createTransaction.compensateTagFailure',
          entityId: 'txn-1',
          err: cleanupError,
        },
        'Failed to delete transaction after tag linking failure',
      );
    });
  });

  describe('update', () => {
    it('should update scalar fields and tags in one atomic RPC', async () => {
      const from = jest.fn();
      const rpc = jest.fn().mockResolvedValue({ data: mockRow, error: null });
      const provider = createMockProvider(from, rpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.update('txn-1', {
        name: 'Updated',
        amount: 75,
        tagIds: ['tag-1'],
      });

      expect(rpc).toHaveBeenCalledWith('update_transaction_with_tags', {
        p_transaction_id: 'txn-1',
        p_patch: {
          amount: 'encrypted',
          name: 'Updated',
          updated_at: expect.any(String),
        },
        p_tag_ids: ['tag-1'],
      });
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(from).not.toHaveBeenCalled();
      expect(result.tagIds).toEqual(['tag-1']);
    });

    it('should use the same atomic RPC for a tags-only patch', async () => {
      const from = jest.fn();
      const rpc = jest.fn().mockResolvedValue({ data: mockRow, error: null });
      const provider = createMockProvider(from, rpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.update('txn-1', { tagIds: ['tag-1'] });

      expect(rpc).toHaveBeenCalledWith('update_transaction_with_tags', {
        p_transaction_id: 'txn-1',
        p_patch: {
          updated_at: expect.any(String),
        },
        p_tag_ids: ['tag-1'],
      });
      expect(from).not.toHaveBeenCalled();
      expect(result.tagIds).toEqual(['tag-1']);
    });

    it('should not fall back to a scalar update when the atomic RPC rejects a tag', async () => {
      const from = jest.fn();
      const rpc = jest.fn().mockResolvedValue({
        data: null,
        error: { code: '23503', message: 'FK violation' },
      });
      const provider = createMockProvider(from, rpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(
        repo.update('txn-1', { name: 'Updated', tagIds: ['missing-tag'] }),
      ).rejects.toMatchObject({ code: 'ERR_TAG_NOT_FOUND' });
      expect(from).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('should resolve without error on success', async () => {
      const provider = createMockProvider(() => ({
        delete: () => ({
          eq: jest.fn().mockResolvedValue({ error: null }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(repo.delete('txn-1')).resolves.toBeUndefined();
    });

    it('should report a deadlock as a replayable conflict, never as a missing row', async () => {
      // A transaction linked to a savings goal locks its own row, then the
      // goal's, through the revision trigger — the reverse of the goal RPCs.
      // The arbitrated victim wrote nothing: reporting "not found" would tell
      // the client its row vanished instead of "retry".
      const provider = createMockProvider(() => ({
        delete: () => ({
          eq: jest.fn().mockResolvedValue({
            error: { code: '40P01', message: 'deadlock detected' },
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(repo.delete('txn-1')).rejects.toMatchObject({
        code: 'ERR_CONCURRENT_MODIFICATION',
      });
    });

    it('should throw BusinessException when delete fails', async () => {
      const provider = createMockProvider(() => ({
        delete: () => ({
          eq: jest.fn().mockResolvedValue({
            error: { message: 'Row not found' },
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(repo.delete('missing')).rejects.toThrow(BusinessException);
    });
  });

  describe('toggleCheck (atomic RPC)', () => {
    it('should return decrypted entity with refetched tagIds from atomic RPC call', async () => {
      const mockRpc = jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
      });
      const provider = createMockProvider(
        () => ({
          select: () => ({
            eq: jest.fn().mockResolvedValue({
              data: [{ tag_id: 'tag-1' }],
              error: null,
            }),
          }),
        }),
        mockRpc,
      );
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.toggleCheck('txn-1');

      expect(result.id).toBe('txn-1');
      expect(result.amount).toBe(50);
      expect(result.tagIds).toEqual(['tag-1']);
      expect(mockRpc).toHaveBeenCalledWith('toggle_transaction_check', {
        p_transaction_id: 'txn-1',
      });
      // Atomicity guarantee: single RPC call, no separate read+write
      expect(mockRpc).toHaveBeenCalledTimes(1);
    });

    it('should throw TRANSACTION_NOT_FOUND (404) when RPC raises "not found or access denied"', async () => {
      const mockRpc = jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'Transaction not found or access denied' },
        }),
      });
      const provider = createMockProvider(() => ({}), mockRpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      try {
        await repo.toggleCheck('txn-1');
        throw new Error('expected to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(BusinessException);
        expect((error as BusinessException).code).toBe(
          'ERR_TRANSACTION_NOT_FOUND',
        );
        expect((error as BusinessException).getStatus()).toBe(404);
      }
    });

    it('should throw TRANSACTION_UPDATE_FAILED (500) on genuine RPC failure', async () => {
      const mockRpc = jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({
          data: null,
          error: { message: 'connection timeout' },
        }),
      });
      const provider = createMockProvider(() => ({}), mockRpc);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      try {
        await repo.toggleCheck('txn-1');
        throw new Error('expected to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(BusinessException);
        expect((error as BusinessException).code).toBe(
          'ERR_TRANSACTION_UPDATE_FAILED',
        );
        expect((error as BusinessException).getStatus()).toBe(500);
      }
    });
  });

  describe('updateWithdrawal (PUL-329)', () => {
    it('should reach the RPC when the patch carries the kind the client always sends', async () => {
      // Le formulaire d'édition émet `kind` sans condition. La row d'update le
      // porte donc, alors que le patch strict de la RPC n'a pas cette clé — un
      // retrait ne change jamais de nature, la RPC ne l'écrit pas.
      const withdrawalRow: TransactionRow = {
        ...mockRow,
        kind: 'income' as const,
        source_savings_goal_id: 'goal-1',
        source_savings_goal_name: 'Maison',
      };
      const mockRpc = jest.fn().mockReturnValue({
        single: jest
          .fn()
          .mockResolvedValue({ data: withdrawalRow, error: null }),
      });
      const provider = createMockProvider(
        () => ({
          select: () => ({
            eq: jest
              .fn()
              .mockResolvedValue({ data: [{ tag_id: 'tag-1' }], error: null }),
          }),
        }),
        mockRpc,
      );
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.updateWithdrawal(
        'txn-1',
        { name: 'Retrait Maison', kind: 'income' },
        7,
      );

      expect(result.id).toBe('txn-1');
      expect(mockRpc).toHaveBeenCalledWith('update_savings_goal_withdrawal', {
        p_transaction_id: 'txn-1',
        p_expected_revision: 7,
        p_patch: { name: 'Retrait Maison' },
      });
    });
  });

  describe('findMutationContext', () => {
    it('should return the mutation context on success', async () => {
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({
              data: {
                budget_id: 'budget-1',
                budget_line_id: null,
                kind: 'expense',
                amount: 'cipher',
                source_savings_goal_id: null,
                source_savings_goal_name: null,
              },
              error: null,
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.findMutationContext('txn-1');

      expect(result?.budgetId).toBe('budget-1');
    });

    it('should return null when row not found (PGRST116)', async () => {
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: 'PGRST116', message: 'No rows' },
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.findMutationContext('missing');

      expect(result).toBeNull();
    });

    it('should throw TRANSACTION_FETCH_FAILED on real error', async () => {
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: '42000', message: 'DB connection lost' },
            }),
          }),
        }),
      }));
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      try {
        await repo.findMutationContext('txn-1');
        throw new Error('expected to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(BusinessException);
        expect((error as BusinessException).code).toBe(
          'ERR_TRANSACTION_FETCH_FAILED',
        );
      }
    });

    it('should name the transaction when a withdrawal ciphertext is unreadable', async () => {
      // A withdrawal refuses the lenient fallback, so the crypto layer throws —
      // and it knows nothing about the row. Unwrapped, the incident reaches the
      // client as a bare 500 and the logs hold only a decryption stack.
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => ({
            single: jest.fn().mockResolvedValue({
              data: {
                budget_id: 'budget-1',
                budget_line_id: null,
                kind: 'income',
                amount: 'corrupted',
                source_savings_goal_id: 'goal-1',
                source_savings_goal_name: 'Maison',
              },
              error: null,
            }),
          }),
        }),
      }));
      const encryption = createMockEncryption();
      const cause = new Error('Decrypted amount is not a valid number');
      (encryption.decryptAmount as unknown as jest.Mock).mockImplementation(
        () => {
          throw cause;
        },
      );
      repo = new SupabaseTransactionRepository(
        provider,
        encryption,
        createMockLogger(),
      );

      try {
        await repo.findMutationContext('txn-1');
        throw new Error('expected to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(BusinessException);
        expect((error as BusinessException).code).toBe(
          'ERR_TRANSACTION_FETCH_FAILED',
        );
        expect((error as BusinessException).loggingContext.entityId).toBe(
          'txn-1',
        );
        expect((error as BusinessException).cause).toBe(cause);
      }
    });
  });

  describe('fetchBudgetLineForAllocation', () => {
    const repoReading = (result: { data: unknown; error: unknown }) =>
      new SupabaseTransactionRepository(
        createMockProvider(() => ({
          select: () => ({
            eq: () => ({ single: jest.fn().mockResolvedValue(result) }),
          }),
        })),
        createMockEncryption(),
        createMockLogger(),
      );

    it('should return null only when the forecast is missing (PGRST116)', async () => {
      const result = await repoReading({
        data: null,
        error: { code: 'PGRST116', message: 'No rows' },
      }).fetchBudgetLineForAllocation('missing');

      expect(result).toBeNull();
    });

    it('should throw BUDGET_LINE_FETCH_FAILED on a failed read, never null', async () => {
      const error = await repoReading({
        data: null,
        error: { code: '57014', message: 'statement timeout' },
      })
        .fetchBudgetLineForAllocation('line-1')
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).code).toBe(
        'ERR_BUDGET_LINE_FETCH_FAILED',
      );
    });
  });

  describe('searchTransactions', () => {
    const searchRow = (id: string, date: string) => ({
      id,
      name: `Transaction ${id}`,
      amount: 'encrypted',
      kind: 'expense',
      transaction_date: date,
      budget_id: 'budget-1',
      budget: { description: 'Juillet', month: 7, year: 2026 },
    });

    function transactionQuery(data: unknown[]) {
      const query = {
        select: jest.fn(),
        filter: jest.fn(),
        in: jest.fn(),
        order: jest.fn(),
        limit: jest.fn(),
        overrideTypes: jest.fn().mockResolvedValue({ data, error: null }),
      };
      query.select.mockReturnValue(query);
      query.filter.mockReturnValue(query);
      query.in.mockReturnValue(query);
      query.order.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      return query;
    }

    it('reads nothing without a text nor a tag', async () => {
      const from = jest.fn();
      repo = new SupabaseTransactionRepository(
        createMockProvider(from),
        createMockEncryption(),
        createMockLogger(),
      );
      const criteria = {
        userId: 'user-1',
        searchPattern: null,
        budgetIds: ['budget-1'],
        tagIds: [],
      };

      expect(await repo.searchTransactions(criteria)).toEqual([]);
      expect(await repo.searchBudgetLines(criteria)).toEqual([]);
      expect(from).not.toHaveBeenCalled();
    });

    it('keeps the 25 newest of both text matches, on the account of their forecast', async () => {
      const day = (i: number) => `2026-07-${String(i).padStart(2, '0')}`;
      const byName = transactionQuery(
        Array.from({ length: 25 }, (_, i) => ({
          ...searchRow(`name-${i}`, day(i + 1)),
          account_id: 'own-account',
          line: null,
        })),
      );
      const byTag = transactionQuery([
        {
          ...searchRow('tag', day(26)),
          account_id: 'own-account',
          line: { account_id: 'forecast-account' },
        },
      ]);
      const answers = [byName, byTag];
      const tagQuery = {
        eq: () => tagQuery,
        filter: async () => ({ data: [{ id: 'tag-groceries' }], error: null }),
      };
      repo = new SupabaseTransactionRepository(
        createMockProvider((table) =>
          table === 'tag' ? { select: () => tagQuery } : answers.shift(),
        ),
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchTransactions({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: null,
        tagIds: [],
      });

      expect(byName.limit).toHaveBeenCalledWith(25);
      expect(result).toHaveLength(25);
      expect(result.slice(0, 2)).toMatchObject([
        { id: 'tag', accountId: 'forecast-account' },
        { id: 'name-24', accountId: 'own-account' },
      ]);
      expect(result.map(({ id }) => id)).not.toContain('name-0');
    });

    it('returns transactions whose tag name matches even when their own name does not', async () => {
      const byName = transactionQuery([]);
      const byTag = transactionQuery([
        searchRow('txn-tagged', '2026-07-10T00:00:00.000Z'),
      ]);
      let transactionQueryIndex = 0;
      const provider = createMockProvider((table) => {
        if (table === 'tag') {
          const tagQuery = {
            eq: jest.fn(),
            filter: jest.fn().mockResolvedValue({
              data: [{ id: 'tag-groceries' }],
              error: null,
            }),
          };
          tagQuery.eq.mockReturnValue(tagQuery);
          return {
            select: () => tagQuery,
          };
        }
        return transactionQueryIndex++ === 0 ? byName : byTag;
      });
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchTransactions({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: null,
        tagIds: [],
      });

      expect(result.map(({ id }) => id)).toEqual(['txn-tagged']);
      expect(result[0]?.tagIds).toEqual([]);
      expect(byTag.in).toHaveBeenCalledWith('text_tags.tag_id', [
        'tag-groceries',
      ]);
    });

    it('deduplicates name and tag matches, keeps newest first, and scopes both paths to the selected years', async () => {
      const byName = transactionQuery([
        searchRow('txn-shared', '2026-07-10T00:00:00.000Z'),
        searchRow('txn-name', '2026-07-01T00:00:00.000Z'),
      ]);
      const byTag = transactionQuery([
        searchRow('txn-tag', '2026-07-15T00:00:00.000Z'),
        searchRow('txn-shared', '2026-07-10T00:00:00.000Z'),
      ]);
      let transactionQueryIndex = 0;
      const provider = createMockProvider((table) => {
        if (table === 'tag') {
          const tagQuery = {
            eq: jest.fn(),
            filter: jest.fn().mockResolvedValue({
              data: [{ id: 'tag-groceries' }],
              error: null,
            }),
          };
          tagQuery.eq.mockReturnValue(tagQuery);
          return {
            select: () => tagQuery,
          };
        }
        return transactionQueryIndex++ === 0 ? byName : byTag;
      });
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchTransactions({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: ['budget-1', 'budget-2'],
        tagIds: [],
      });

      expect(result.map(({ id }) => id)).toEqual([
        'txn-tag',
        'txn-shared',
        'txn-name',
      ]);
      expect(byName.in).toHaveBeenCalledWith('budget_id', [
        'budget-1',
        'budget-2',
      ]);
      expect(byTag.in).toHaveBeenCalledWith('budget_id', [
        'budget-1',
        'budget-2',
      ]);
    });

    it('combines text and exact tags in one query', async () => {
      const query = transactionQuery([
        {
          ...searchRow('txn-shared', '2026-07-10T00:00:00.000Z'),
          all_tags: [{ tag_id: 'tag-food' }, { tag_id: 'tag-home' }],
        },
      ]);
      const provider = createMockProvider((table) => {
        if (table === 'tag') {
          const tagQuery = {
            eq: jest.fn(),
            filter: jest.fn().mockResolvedValue({ data: [], error: null }),
          };
          tagQuery.eq.mockReturnValue(tagQuery);
          return { select: () => tagQuery };
        }
        return query;
      });
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchTransactions({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: null,
        tagIds: ['tag-food'],
      });

      expect(result.map(({ id }) => id)).toEqual(['txn-shared']);
      // Filtered by one tag, the result still carries every tag of the item.
      expect(result[0]?.tagIds).toEqual(['tag-food', 'tag-home']);
      expect(query.select).toHaveBeenCalledWith(
        expect.stringContaining('all_tags:transaction_tag(tag_id)'),
      );
      expect(query.in).toHaveBeenCalledWith('selected_tags.tag_id', [
        'tag-food',
      ]);
      expect(query.filter).toHaveBeenCalledWith(
        'name',
        'imatch',
        '***=courses',
      );
    });

    it('keeps tag-name text matches when an exact tag filter is selected', async () => {
      const byName = transactionQuery([]);
      const byTextTag = transactionQuery([
        searchRow('txn-shared', '2026-07-10T00:00:00.000Z'),
      ]);
      const tagQuery = {
        eq: jest.fn(),
        filter: jest.fn().mockResolvedValue({
          data: [{ id: 'tag-groceries' }],
          error: null,
        }),
      };
      tagQuery.eq.mockReturnValue(tagQuery);
      let transactionQueryIndex = 0;
      const provider = createMockProvider((table) => {
        if (table === 'tag') {
          return { select: () => tagQuery };
        }
        return transactionQueryIndex++ === 0 ? byName : byTextTag;
      });
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchTransactions({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: null,
        tagIds: ['tag-home'],
      });

      expect(result.map(({ id }) => id)).toEqual(['txn-shared']);
      expect(byTextTag.in).toHaveBeenCalledWith('selected_tags.tag_id', [
        'tag-home',
      ]);
      expect(byTextTag.in).toHaveBeenCalledWith('text_tags.tag_id', [
        'tag-groceries',
      ]);
    });
  });

  describe('searchBudgetLines', () => {
    const searchRow = (id: string) => ({
      id,
      name: `Budget line ${id}`,
      amount: 'encrypted',
      kind: 'expense',
      recurrence: 'fixed',
      budget_id: 'budget-1',
      budget: { description: 'Juillet', month: 7, year: 2026 },
    });

    function budgetLineQuery(data: unknown[]) {
      const query = {
        select: jest.fn(),
        filter: jest.fn(),
        in: jest.fn(),
        order: jest.fn(),
        limit: jest.fn(),
        overrideTypes: jest.fn().mockResolvedValue({ data, error: null }),
      };
      query.select.mockReturnValue(query);
      query.filter.mockReturnValue(query);
      query.in.mockReturnValue(query);
      query.order.mockReturnValue(query);
      query.limit.mockReturnValue(query);
      return query;
    }

    it('combines text, budget, and exact tag filters in one query', async () => {
      const bySelectedTag = budgetLineQuery([
        {
          ...searchRow('line-selected'),
          all_tags: [{ tag_id: 'tag-food' }, { tag_id: 'tag-home' }],
        },
      ]);
      const provider = createMockProvider(() => bySelectedTag);
      repo = new SupabaseTransactionRepository(
        provider,
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchBudgetLines({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: ['budget-1'],
        tagIds: ['tag-food', 'tag-home'],
      });

      expect(result.map(({ id }) => id)).toEqual(['line-selected']);
      expect(result[0]?.tagIds).toEqual(['tag-food', 'tag-home']);
      expect(bySelectedTag.select).toHaveBeenCalledWith(
        expect.stringContaining('all_tags:budget_line_tag(tag_id)'),
      );
      expect(bySelectedTag.in).toHaveBeenCalledWith('selected_tags.tag_id', [
        'tag-food',
        'tag-home',
      ]);
      expect(bySelectedTag.filter).toHaveBeenCalledWith(
        'name',
        'imatch',
        '***=courses',
      );
      expect(bySelectedTag.in).toHaveBeenCalledWith('budget_id', ['budget-1']);
    });

    it('maps a line without tag links to an empty tagIds', async () => {
      const byName = budgetLineQuery([searchRow('line-plain')]);
      repo = new SupabaseTransactionRepository(
        createMockProvider(() => byName),
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.searchBudgetLines({
        userId: 'user-1',
        searchPattern: '***=courses',
        budgetIds: null,
        tagIds: [],
      });

      expect(result.map(({ tagIds }) => tagIds)).toEqual([[]]);
      expect(byName.select).toHaveBeenCalledWith(
        expect.stringContaining('all_tags:budget_line_tag(tag_id)'),
      );
    });
  });

  // PUL-329 v2 — réaliser un retrait ANNONCÉ, c'est allouer le réel à sa
  // prévision. Perdre l'allocation en chemin ne casse rien de visible à
  // l'écriture : c'est la projection de l'objectif qui compte alors la sortie
  // deux fois, une fois dans le stock et une fois dans un reliquat que plus
  // rien n'éteint.
  describe('insertWithdrawal', () => {
    const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
    const LINE_ID = '22222222-2222-4222-8222-222222222222';
    const GOAL_ID = '33333333-3333-4333-8333-333333333333';

    const withdrawalInput = {
      budgetId: BUDGET_ID,
      budgetLineId: LINE_ID,
      name: 'Acompte notaire',
      amount: 400,
      kind: 'income' as const,
      transactionDate: '2026-08-05T12:00:00+00:00',
      sourceSavingsGoalId: GOAL_ID,
    };

    function createWithdrawalRpc() {
      return jest.fn().mockReturnValue({
        single: jest.fn().mockResolvedValue({
          data: {
            ...mockRow,
            budget_line_id: LINE_ID,
            kind: 'income',
            source_savings_goal_id: GOAL_ID,
            source_savings_goal_name: 'Apport logement',
          },
          error: null,
        }),
      });
    }

    it('allocates the realized withdrawal to the forecast it realizes', async () => {
      const rpc = createWithdrawalRpc();
      repo = new SupabaseTransactionRepository(
        createMockProvider(() => ({}), rpc),
        createMockEncryption(),
        createMockLogger(),
      );

      const result = await repo.insertWithdrawal(withdrawalInput, 7);

      expect(rpc).toHaveBeenCalledWith(
        'create_savings_goal_withdrawal',
        expect.objectContaining({
          p_goal_id: GOAL_ID,
          p_expected_revision: 7,
          p_transaction: expect.objectContaining({ budget_line_id: LINE_ID }),
        }),
      );
      expect(result.budgetLineId).toBe(LINE_ID);
    });

    it('keeps a free withdrawal unallocated', async () => {
      const rpc = createWithdrawalRpc();
      repo = new SupabaseTransactionRepository(
        createMockProvider(() => ({}), rpc),
        createMockEncryption(),
        createMockLogger(),
      );

      await repo.insertWithdrawal(
        { ...withdrawalInput, budgetLineId: null },
        7,
      );

      expect(rpc.mock.calls[0]?.[1]).toMatchObject({
        p_transaction: expect.objectContaining({ budget_line_id: null }),
      });
    });
  });

  describe('counterpart asset_id persistence (PUL-396)', () => {
    it('writes asset_id on insert and maps Asset access denied / direction refusals', async () => {
      const insert = jest.fn().mockReturnValue({
        select: () => ({
          single: jest.fn().mockResolvedValue({
            data: { ...mockRow, asset_id: 'pilier-3a' },
            error: null,
          }),
        }),
      });
      repo = new SupabaseTransactionRepository(
        createMockProvider(() => ({ insert })),
        createMockEncryption(),
        createMockLogger(),
      );

      const created = await repo.insert({
        budgetId: 'budget-1',
        name: 'Virement',
        amount: 4500,
        kind: 'saving',
        transactionDate: '2026-12-08T10:00:00Z',
        assetId: 'pilier-3a',
      });

      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({ asset_id: 'pilier-3a' }),
      );
      expect(created.assetId).toBe('pilier-3a');

      const failingRepo = new SupabaseTransactionRepository(
        createMockProvider(() => ({
          insert: () => ({
            select: () => ({
              single: jest.fn().mockResolvedValue({
                data: null,
                error: { code: 'P0001', message: 'Asset access denied' },
              }),
            }),
          }),
        })),
        createMockEncryption(),
        createMockLogger(),
      );

      await expect(
        failingRepo.insert({
          budgetId: 'budget-1',
          name: 'Virement',
          amount: 100,
          kind: 'saving',
          transactionDate: '2026-12-08T10:00:00Z',
          assetId: 'other-asset',
        }),
      ).rejects.toMatchObject({ code: 'ERR_ASSET_NOT_FOUND' });
    });

    it('writes asset_id on scalar update and returns assetId in findMutationContext', async () => {
      const update = jest.fn().mockReturnValue({
        eq: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({
              data: { ...mockRow, asset_id: null },
              error: null,
            }),
          }),
        }),
      });
      repo = new SupabaseTransactionRepository(
        createMockProvider(() => ({ update })),
        createMockEncryption(),
        createMockLogger(),
      );

      const updated = await repo.update('txn-1', { assetId: null });
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ asset_id: null }),
      );
      expect(updated.assetId).toBeNull();

      const ctxRepo = new SupabaseTransactionRepository(
        createMockProvider(() => ({
          select: () => ({
            eq: () => ({
              single: jest.fn().mockResolvedValue({
                data: {
                  budget_id: 'budget-1',
                  budget_line_id: null,
                  account_id: 'cc',
                  asset_id: 'pilier-3a',
                  kind: 'income',
                  amount: 'encrypted',
                  source_savings_goal_id: null,
                  source_savings_goal_name: null,
                },
                error: null,
              }),
            }),
          }),
        })),
        createMockEncryption(),
        createMockLogger(),
      );

      const ctx = await ctxRepo.findMutationContext('txn-1');
      expect(ctx?.assetId).toBe('pilier-3a');
    });
  });
});
