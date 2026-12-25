import { describe, it, expect, jest } from 'bun:test';
import { Buffer } from 'node:buffer';
import { SupabaseSavingsGoalRepository } from './supabase-savings-goal.repository';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SavingsGoalRow } from '../../domain/savings-goal.entity';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

const mockRow: SavingsGoalRow = {
  id: 'goal-1',
  user_id: 'user-1',
  name: 'Maison',
  start_date: null,
  target_amount: 'enc:5000',
  target_date: '2099-01-01',
  priority: null,
  status: 'ACTIVE',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  original_target_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
  initial_amount: null,
  balance_revision: 0,
};

function createMockProvider(
  fromFn: (table: string) => unknown,
): AuthenticatedSupabaseProvider {
  const client = { from: fromFn } as unknown as AuthenticatedSupabaseClient;
  return {
    get client() {
      return client;
    },
    get user() {
      return mockUser;
    },
  } as unknown as AuthenticatedSupabaseProvider;
}

function createFindByIdProvider(result: unknown) {
  const eq = jest.fn();
  const query = {
    eq,
    single: jest.fn().mockResolvedValue(result),
  };
  eq.mockReturnValue(query);
  return {
    provider: createMockProvider(() => ({ select: () => query })),
    eq,
  };
}

function createMockEncryption(): EncryptionPort {
  return {
    getUserDEK: jest.fn().mockResolvedValue(Buffer.from('dek')),
    ensureUserDEK: jest.fn().mockResolvedValue(Buffer.from('dek')),
    getDekFor: jest.fn().mockResolvedValue(Buffer.from('dek')),
    decryptAmount: jest.fn(),
    tryDecryptAmount: jest
      .fn()
      .mockImplementation((cipher: string | null, _dek: Buffer, fb: unknown) =>
        typeof cipher === 'string' && cipher.startsWith('enc:')
          ? Number(cipher.slice(4))
          : fb,
      ),
    encryptAmount: jest
      .fn()
      .mockImplementation((amount: number) => `enc:${amount}`),
    decryptRowAmountFields: jest
      .fn()
      .mockImplementation(
        (row: { amount: string | null; original_amount: string | null }) => ({
          ...row,
          amount:
            typeof row.amount === 'string' && row.amount.startsWith('enc:')
              ? Number(row.amount.slice(4))
              : 0,
          original_amount:
            typeof row.original_amount === 'string' &&
            row.original_amount.startsWith('enc:')
              ? Number(row.original_amount.slice(4))
              : null,
        }),
      ),
  } as unknown as EncryptionPort;
}

/** Records the filters of one read of `savings_goal` and answers `result`. */
function createReadProvider(result: { data: unknown; error: unknown }) {
  const calls: unknown[][] = [];
  const query = {
    eq: (...args: unknown[]) => {
      calls.push(['eq', ...args]);
      return query;
    },
    order: (...args: unknown[]) => {
      calls.push(['order', ...args]);
      return query;
    },
    single: async () => result,
    then: (resolve: (value: unknown) => void) => resolve(result),
  };
  const provider = createMockProvider((table) => {
    expect(table).toBe('savings_goal');
    return { select: () => query };
  });
  return { provider, calls };
}

const ledgerRow = {
  ...mockRow,
  balance_revision: 7,
  lines: [
    {
      id: 'line-1',
      amount: 'enc:500',
      kind: 'saving',
      checked_at: '2026-06-01T00:00:00Z',
      is_manually_adjusted: false,
      monthly_budget: { month: 6, year: 2026 },
      transactions: [
        {
          amount: 'enc:120',
          kind: 'saving',
          checked_at: '2026-06-10T00:00:00Z',
        },
      ],
    },
  ],
  withdrawals: [
    {
      id: 'tx-1',
      budget_id: 'budget-1',
      budget_line_id: 'line-9',
      name: 'Retrait acompte',
      amount: 'enc:800',
      transaction_date: '2026-06-15',
      checked_at: '2026-06-15T10:00:00Z',
      monthly_budget: { month: 6, year: 2026 },
    },
  ],
  planned_withdrawals: [
    {
      id: 'line-7',
      budget_id: 'budget-1',
      name: 'Retrait planifié',
      amount: 'enc:1200',
      is_savings_goal_plan_adjustment: false,
      monthly_budget: { month: 9, year: 2026 },
    },
    {
      id: 'line-8',
      budget_id: 'budget-1',
      name: 'Retrait du plan',
      amount: 'enc:300',
      is_savings_goal_plan_adjustment: true,
      monthly_budget: { month: 10, year: 2026 },
    },
  ],
  plan_withdrawals: [
    { id: 'withdrawal-1', amount: 'enc:4500', month: 11, year: 2026 },
  ],
};

describe('SupabaseSavingsGoalRepository', () => {
  it('findAll scopes the query to the authenticated user (optimizer hint)', async () => {
    let capturedEq: [string, string] | undefined;
    const provider = createMockProvider(() => ({
      select: () => ({
        eq: (column: string, value: string) => {
          capturedEq = [column, value];
          return {
            order: jest
              .fn()
              .mockResolvedValue({ data: [mockRow], error: null }),
          };
        },
      }),
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    const result = await repo.findAll();

    expect(capturedEq).toEqual(['user_id', 'user-1']);
    expect(result).toHaveLength(1);
  });

  it('findById decrypts target_amount (dedicated field, not generic)', async () => {
    const { provider } = createFindByIdProvider({
      data: mockRow,
      error: null,
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    const result = await repo.findById('goal-1');

    expect(result.targetAmount).toBe(5000); // decrypted from 'enc:5000'
    expect(result.status).toBe('ACTIVE');
    expect(result.initialAmount).toBeNull();
    // Without a conversion the four FX keys are absent from the answer.
    expect(result.originalTargetAmount).toBeUndefined();
    expect(result.originalCurrency).toBeUndefined();
    expect(result.targetCurrency).toBeUndefined();
    expect(result.exchangeRate).toBeUndefined();
  });

  it('findById reads the converted target from its own column', async () => {
    const { provider } = createFindByIdProvider({
      data: {
        ...mockRow,
        original_target_amount: 'enc:4800',
        original_currency: 'EUR',
        target_currency: 'CHF',
        exchange_rate: 0.96,
      },
      error: null,
    });

    const result = await new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    ).findById('goal-1');

    expect(result).toMatchObject({
      originalTargetAmount: 4800,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.96,
    });
  });

  it('findById preserves an absent target as null instead of a fictitious zero', async () => {
    const { provider } = createFindByIdProvider({
      data: {
        ...mockRow,
        start_date: '2026-08-01',
        target_amount: null,
        target_date: null,
      },
      error: null,
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    const result = await repo.findById('goal-1');

    expect(result.startDate).toBe('2026-08-01');
    expect(result.targetAmount).toBeNull();
    expect(result.targetDate).toBeNull();
  });

  it('findById decrypts initial_amount (PUL-293)', async () => {
    const { provider } = createFindByIdProvider({
      data: { ...mockRow, initial_amount: 'enc:2000' },
      error: null,
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    const result = await repo.findById('goal-1');

    expect(result.initialAmount).toBe(2000); // decrypted from 'enc:2000'
  });

  it('findById scopes the query to the authenticated user (optimizer hint)', async () => {
    const { provider, eq } = createFindByIdProvider({
      data: mockRow,
      error: null,
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.findById('goal-1');

    expect(eq.mock.calls).toEqual([
      ['id', 'goal-1'],
      ['user_id', 'user-1'],
    ]);
  });

  it('findById maps a zero-rows PGRST116 to SAVINGS_GOAL_NOT_FOUND (RLS-hidden)', async () => {
    const { provider } = createFindByIdProvider({
      data: null,
      error: { code: 'PGRST116', message: 'no rows' },
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    let caught: unknown;
    try {
      await repo.findById('missing');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
    );
  });

  it('findById maps an infra failure to SAVINGS_GOAL_FETCH_FAILED, never a lying 404', async () => {
    const dbError = { code: '57014', message: 'canceling statement' };
    const { provider } = createFindByIdProvider({
      data: null,
      error: dbError,
    });
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    let caught: unknown;
    try {
      await repo.findById('goal-1');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
    );
    expect((caught as BusinessException).cause).toBe(dbError);
  });

  it('insert encrypts target_amount and stamps the authenticated user_id', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      insert: (row: Record<string, unknown>) => {
        captured = row;
        return {
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.insert({
      name: 'Maison',
      targetAmount: 5000,
      targetDate: '2099-01-01',
      status: 'ACTIVE',
    });

    expect(captured?.target_amount).toBe('enc:5000'); // ciphertext, never plaintext
    expect(captured?.target_amount).not.toBe(5000);
    expect(captured?.user_id).toBe('user-1');
    expect(captured?.status).toBe('ACTIVE');
    expect('priority' in (captured ?? {})).toBe(false); // dropped from product
  });

  it('insert keeps an omitted interval as SQL null without encrypting zero', async () => {
    let captured: Record<string, unknown> | undefined;
    const encryption = createMockEncryption();
    const provider = createMockProvider(() => ({
      insert: (row: Record<string, unknown>) => {
        captured = row;
        return {
          select: () => ({
            single: jest.fn().mockResolvedValue({
              data: {
                ...mockRow,
                start_date: null,
                target_amount: null,
                target_date: null,
              },
              error: null,
            }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(provider, encryption);

    await repo.insert({
      name: 'Matelas',
      status: 'ACTIVE',
    });

    expect(captured).toMatchObject({
      start_date: null,
      target_amount: null,
      target_date: null,
    });
    expect(encryption.encryptAmount).not.toHaveBeenCalled();
  });

  it('insert encrypts initialAmount, the row never carries the plaintext (PUL-293)', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      insert: (row: Record<string, unknown>) => {
        captured = row;
        return {
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.insert({
      name: 'Maison',
      targetAmount: 5000,
      targetDate: '2099-01-01',
      status: 'ACTIVE',
      initialAmount: 2000,
    });

    expect(captured?.initial_amount).toBe('enc:2000');
    expect(captured?.initial_amount).not.toBe(2000);
  });

  it('insert with no initialAmount sends a null column', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      insert: (row: Record<string, unknown>) => {
        captured = row;
        return {
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: mockRow, error: null }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.insert({
      name: 'Maison',
      targetAmount: 5000,
      targetDate: '2099-01-01',
      status: 'ACTIVE',
    });

    expect(captured?.initial_amount).toBeNull();
  });

  it('update encrypts a defined initialAmount, including 0 (PATCH 0 erases the stock)', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      update: (row: Record<string, unknown>) => {
        captured = row;
        return {
          eq: () => ({
            select: () => ({
              single: jest
                .fn()
                .mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.update('goal-1', { initialAmount: 0 });

    expect(captured?.initial_amount).toBe('enc:0');
  });

  it('update with initialAmount omitted never touches the initial_amount column', async () => {
    let captured: Record<string, unknown> | undefined;
    const provider = createMockProvider(() => ({
      update: (row: Record<string, unknown>) => {
        captured = row;
        return {
          eq: () => ({
            select: () => ({
              single: jest
                .fn()
                .mockResolvedValue({ data: mockRow, error: null }),
            }),
          }),
        };
      },
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    await repo.update('goal-1', { name: 'Maison 2' });

    expect('initial_amount' in (captured ?? {})).toBe(false);
  });

  it('validates the vault before replacing or clearing the encrypted target', async () => {
    const captured: Record<string, unknown>[] = [];
    const provider = createMockProvider(() => ({
      update: (row: Record<string, unknown>) => {
        captured.push(row);
        return {
          eq: () => ({
            select: () => ({
              single: jest.fn().mockResolvedValue({
                data: { ...mockRow, target_amount: row.target_amount },
                error: null,
              }),
            }),
          }),
        };
      },
    }));
    const encryption = createMockEncryption();
    const repo = new SupabaseSavingsGoalRepository(provider, encryption);

    await repo.update('goal-1', { targetAmount: null });
    await repo.update('goal-1', { targetAmount: 6000 });

    expect(captured[0]).toMatchObject({
      target_amount: null,
      original_target_amount: null,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
    });
    expect(captured[1]?.target_amount).toBe('enc:6000');
    expect(encryption.ensureUserDEK).toHaveBeenCalledWith(
      mockUser.id,
      mockUser.clientKey,
    );
    expect(encryption.ensureUserDEK).toHaveBeenCalledTimes(2);
  });

  it('update maps real database errors to SAVINGS_GOAL_UPDATE_FAILED', async () => {
    const dbError = { message: 'violates check constraint' };
    const provider = createMockProvider(() => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: null, error: dbError }),
          }),
        }),
      }),
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    let caught: unknown;
    try {
      await repo.update('goal-1', { exchangeRate: 1.1 });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.SAVINGS_GOAL_UPDATE_FAILED.code,
    );
    expect((caught as BusinessException).cause).toBe(dbError);
  });

  it('update maps a hidden or missing row (PGRST116) to SAVINGS_GOAL_NOT_FOUND', async () => {
    const provider = createMockProvider(() => ({
      update: () => ({
        eq: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({
              data: null,
              error: { code: 'PGRST116', message: 'no rows' },
            }),
          }),
        }),
      }),
    }));
    const repo = new SupabaseSavingsGoalRepository(
      provider,
      createMockEncryption(),
    );

    let caught: unknown;
    try {
      await repo.update('missing', { name: 'Maison' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
    );
    expect((caught as BusinessException).cause).toBeUndefined();
  });

  describe('findLedger', () => {
    it('decrypts every part of the ledger and places it on its period', async () => {
      const { provider, calls } = createReadProvider({
        data: ledgerRow,
        error: null,
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      const ledger = await repo.findLedger('goal-1');

      expect(calls).toEqual([
        ['eq', 'user_id', 'user-1'],
        ['eq', 'lines.kind', 'saving'],
        ['eq', 'planned_withdrawals.kind', 'income'],
        ['eq', 'id', 'goal-1'],
      ]);
      expect(ledger.goal).toMatchObject({ id: 'goal-1', targetAmount: 5000 });
      expect(ledger).toMatchObject({
        balanceRevision: 7,
        lines: [
          {
            id: 'line-1',
            amount: 500,
            kind: 'saving',
            checkedAt: '2026-06-01T00:00:00Z',
            isManuallyAdjusted: false,
            month: 6,
            year: 2026,
          },
        ],
        transactions: [
          {
            budgetLineId: 'line-1',
            amount: 120,
            kind: 'saving',
            checkedAt: '2026-06-10T00:00:00Z',
          },
        ],
        withdrawals: [
          {
            transactionId: 'tx-1',
            budgetId: 'budget-1',
            budgetLineId: 'line-9',
            name: 'Retrait acompte',
            transactionDate: '2026-06-15',
            amount: 800,
            checkedAt: '2026-06-15T10:00:00Z',
            month: 6,
            year: 2026,
          },
        ],
        plannedWithdrawals: [
          {
            id: 'line-7',
            budgetId: 'budget-1',
            name: 'Retrait planifié',
            amount: 1200,
            month: 9,
            year: 2026,
            origin: undefined,
          },
          { id: 'line-8', amount: 300, month: 10, origin: 'plan_linked' },
        ],
        planWithdrawals: [
          {
            id: 'withdrawal-1',
            amount: 4500,
            month: 11,
            year: 2026,
            origin: 'plan',
          },
        ],
      });
    });

    it('reads an amount it cannot decrypt as zero', async () => {
      const { provider } = createReadProvider({
        data: {
          ...ledgerRow,
          withdrawals: [{ ...ledgerRow.withdrawals[0], amount: 'unreadable' }],
        },
        error: null,
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      const { withdrawals } = await repo.findLedger('goal-1');

      expect(withdrawals[0].amount).toBe(0);
    });

    it('answers a missing or foreign goal with SAVINGS_GOAL_NOT_FOUND', async () => {
      const { provider } = createReadProvider({
        data: null,
        error: { code: 'PGRST116', message: 'no rows' },
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(repo.findLedger('missing')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
      });
    });

    it('wraps a database error in SAVINGS_GOAL_FETCH_FAILED, original kept in the cause chain', async () => {
      const dbError = { message: 'statement timeout' };
      const { provider } = createReadProvider({ data: null, error: dbError });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(repo.findLedger('goal-1')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
        cause: dbError,
      });
    });

    it.each([
      ['lines', { lines: Array(1000).fill(ledgerRow.lines[0]) }],
      [
        'movements of one line',
        {
          lines: [
            {
              ...ledgerRow.lines[0],
              transactions: Array(1000).fill(
                ledgerRow.lines[0].transactions[0],
              ),
            },
          ],
        },
      ],
      [
        'withdrawals',
        { withdrawals: Array(1000).fill(ledgerRow.withdrawals[0]) },
      ],
    ])(
      'refuses to compute a balance on %s PostgREST has cut',
      async (_label, cut) => {
        const { provider } = createReadProvider({
          data: { ...ledgerRow, ...cut },
          error: null,
        });
        const repo = new SupabaseSavingsGoalRepository(
          provider,
          createMockEncryption(),
        );

        await expect(repo.findLedger('goal-1')).rejects.toMatchObject({
          code: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
        });
      },
    );
  });

  describe('findLedgers', () => {
    it('reads every goal of the user, newest first', async () => {
      const { provider, calls } = createReadProvider({
        data: [ledgerRow, { ...ledgerRow, id: 'goal-2', lines: [] }],
        error: null,
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      const ledgers = await repo.findLedgers();

      expect(calls).toEqual([
        ['eq', 'user_id', 'user-1'],
        ['eq', 'lines.kind', 'saving'],
        ['eq', 'planned_withdrawals.kind', 'income'],
        ['order', 'created_at', { ascending: false }],
      ]);
      expect(ledgers.map(({ goal }) => goal.id)).toEqual(['goal-1', 'goal-2']);
      expect(ledgers[1]).toMatchObject({ lines: [], transactions: [] });
    });

    it('wraps a database error in SAVINGS_GOAL_FETCH_FAILED', async () => {
      const dbError = { message: 'permission denied' };
      const { provider } = createReadProvider({ data: null, error: dbError });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(repo.findLedgers()).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
        cause: dbError,
      });
    });
  });

  describe('findContributions', () => {
    const transactionRow = (over: Record<string, unknown>) => ({
      id: 'tx',
      budget_id: 'budget-1',
      budget_line_id: 'line-2',
      name: 'Virement',
      amount: 'enc:0',
      original_amount: null,
      original_currency: null,
      target_currency: null,
      exchange_rate: null,
      kind: 'saving' as const,
      transaction_tag: [{ tag_id: 'tag-1' }],
      transaction_date: '2026-03-01',
      checked_at: null,
      created_at: '2026-03-01T00:00:00Z',
      updated_at: '2026-03-01T00:00:00Z',
      ...over,
    });

    it('answers each prévision with its movements, oldest month first and newest réels first', async () => {
      const { provider, calls } = createReadProvider({
        data: {
          lines: [
            {
              id: 'line-1',
              name: 'Épargne juin',
              amount: 'enc:500',
              checked_at: '2026-06-01T00:00:00Z',
              monthly_budget: { month: 6, year: 2026 },
              transactions: [],
            },
            {
              id: 'line-2',
              name: 'Épargne mars',
              amount: 'enc:300',
              checked_at: null,
              monthly_budget: { month: 3, year: 2026 },
              transactions: [
                transactionRow({ id: 'tx-late', amount: 'enc:200' }),
                transactionRow({ id: 'tx-early', amount: 'enc:100' }),
              ],
            },
          ],
        },
        error: null,
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      const result = await repo.findContributions('goal-1');

      expect(calls).toEqual([
        ['eq', 'id', 'goal-1'],
        ['eq', 'user_id', 'user-1'],
        ['eq', 'lines.kind', 'saving'],
        [
          'order',
          'transaction_date',
          { ascending: false, referencedTable: 'lines.transactions' },
        ],
      ]);
      const [march, june] = result;
      expect(march).toMatchObject({
        lineId: 'line-2',
        name: 'Épargne mars',
        amount: 300,
        checkedAt: null,
        budgetMonth: 3,
        budgetYear: 2026,
        transactions: [
          { id: 'tx-late', amount: 200, tagIds: ['tag-1'] },
          { id: 'tx-early', amount: 100, tagIds: ['tag-1'] },
        ],
      });
      // A checked prévision with no réel is still a contribution.
      expect(june).toEqual({
        lineId: 'line-1',
        name: 'Épargne juin',
        amount: 500,
        checkedAt: '2026-06-01T00:00:00Z',
        budgetMonth: 6,
        budgetYear: 2026,
        transactions: [],
      });
    });

    it('answers a missing or foreign goal with SAVINGS_GOAL_NOT_FOUND', async () => {
      const { provider } = createReadProvider({
        data: null,
        error: { code: 'PGRST116', message: 'no rows' },
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(repo.findContributions('missing')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
      });
    });
  });

  describe('findMaterializedPeriods', () => {
    it('returns every budget period scoped to the authenticated user', async () => {
      let capturedEq: [string, string] | undefined;
      const provider = createMockProvider((table) => {
        expect(table).toBe('monthly_budget');
        return {
          select: (columns: string) => {
            expect(columns).toBe('month, year');
            return {
              eq: (column: string, value: string) => {
                capturedEq = [column, value];
                return Promise.resolve({
                  data: [
                    { month: 7, year: 2026 },
                    { month: 8, year: 2026 },
                  ],
                  error: null,
                });
              },
            };
          },
        };
      });
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(repo.findMaterializedPeriods()).resolves.toEqual([
        { month: 7, year: 2026 },
        { month: 8, year: 2026 },
      ]);
      expect(capturedEq).toEqual(['user_id', mockUser.id]);
    });

    it('wraps fetch failures with the original cause', async () => {
      const dbError = { message: 'budget periods unavailable' };
      const provider = createMockProvider(() => ({
        select: () => ({
          eq: () => Promise.resolve({ data: null, error: dbError }),
        }),
      }));
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      let caught: unknown;
      try {
        await repo.findMaterializedPeriods();
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(BusinessException);
      expect((caught as BusinessException).cause).toBe(dbError);
      expect((caught as BusinessException).loggingContext).toEqual({
        operation: 'findSavingsGoalMaterializedPeriods',
      });
    });
  });

  describe('applyPlan', () => {
    it('sends an encrypted line update and direct-withdrawal removal atomically', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: {
          updated_lines: [],
          touched_budget_ids: ['123e4567-e89b-12d3-a456-426614174099'],
        },
        error: null,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const encryption = createMockEncryption();
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);
      const lineId = '123e4567-e89b-12d3-a456-426614174000';

      await expect(
        repo.applyPlan(
          '123e4567-e89b-12d3-a456-426614174001',
          [{ budgetLineId: lineId, amount: 123 }],
          24_319,
          [{ month: 9, year: 2026, amount: 0 }],
          11,
        ),
      ).resolves.toEqual({
        updatedLines: [],
        touchedBudgetIds: ['123e4567-e89b-12d3-a456-426614174099'],
      });
      expect(rpc).toHaveBeenCalledWith(
        'apply_savings_goal_plan_with_destinations',
        {
          p_goal_id: '123e4567-e89b-12d3-a456-426614174001',
          p_min_period_index: 24_319,
          p_line_updates: [{ budget_line_id: lineId, amount: 'enc:123' }],
          p_plan_withdrawals: [
            {
              month: 9,
              year: 2026,
              amount: null,
              destination: 'goal_only',
            },
          ],
          p_expected_revision: 11,
        },
      );
    });

    it('encrypts plan-only withdrawals as positive stock movements and sends zero as deletion', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: { updated_lines: [], touched_budget_ids: [] },
        error: null,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const encryption = createMockEncryption();
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);

      const result = await repo.applyPlan(
        '123e4567-e89b-12d3-a456-426614174001',
        [],
        24_319,
        [
          { month: 9, year: 2026, amount: -4_500 },
          { month: 10, year: 2026, amount: 0 },
        ],
        11,
      );

      expect(encryption.ensureUserDEK).toHaveBeenCalledWith(
        mockUser.id,
        mockUser.clientKey,
      );
      expect(encryption.encryptAmount).toHaveBeenCalledWith(
        4_500,
        Buffer.from('dek'),
      );
      expect(result).toEqual({
        updatedLines: [],
        touchedBudgetIds: [],
      });
      expect(rpc).toHaveBeenCalledWith(
        'apply_savings_goal_plan_with_destinations',
        {
          p_goal_id: '123e4567-e89b-12d3-a456-426614174001',
          p_min_period_index: 24_319,
          p_line_updates: [],
          p_plan_withdrawals: [
            {
              month: 9,
              year: 2026,
              amount: 'enc:4500',
              destination: 'goal_only',
            },
            {
              month: 10,
              year: 2026,
              amount: null,
              destination: 'goal_only',
            },
          ],
          p_expected_revision: 11,
        },
      );
    });

    it('sends a plan-managed linked income through the atomic destination RPC', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: {
          updated_lines: [],
          touched_budget_ids: ['123e4567-e89b-12d3-a456-426614174099'],
        },
        error: null,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const encryption = createMockEncryption();
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);

      const result = await repo.applyPlan(
        '123e4567-e89b-12d3-a456-426614174001',
        [],
        24_319,
        [
          {
            month: 9,
            year: 2026,
            amount: -4_500,
            destination: 'linked_income',
          },
        ],
        11,
      );

      expect(result).toEqual({
        updatedLines: [],
        touchedBudgetIds: ['123e4567-e89b-12d3-a456-426614174099'],
      });

      expect(rpc).toHaveBeenCalledWith(
        'apply_savings_goal_plan_with_destinations',
        expect.objectContaining({
          p_expected_revision: 11,
          p_plan_withdrawals: [
            {
              month: 9,
              year: 2026,
              amount: 'enc:4500',
              destination: 'linked_income',
            },
          ],
        }),
      );
    });
  });

  describe('reconcileTargetDate (PUL-313)', () => {
    const goalId = '123e4567-e89b-12d3-a456-426614174001';
    const lineId = '123e4567-e89b-12d3-a456-426614174002';
    const budgetId = '123e4567-e89b-12d3-a456-426614174003';

    it('encrypts the financial patch and sends one atomic RPC command', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: {
          goal: {
            ...mockRow,
            id: goalId,
            user_id: '123e4567-e89b-12d3-a456-426614174004',
            name: 'Maison proche',
            target_amount: 'enc:4000',
            target_date: '2030-03-15',
            initial_amount: 'enc:250',
          },
          touched_budget_ids: [budgetId],
        },
        error: null,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const encryption = createMockEncryption();
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);

      const result = await repo.reconcileTargetDate(goalId, {
        patch: {
          name: 'Maison proche',
          targetAmount: 4000,
          targetDate: '2030-03-15',
          initialAmount: 250,
        },
        reconciliation: { mode: 'freeze', budgetLineIds: [lineId] },
        expectedTargetDate: '2030-05-15',
      });

      expect(rpc).toHaveBeenCalledWith('reconcile_savings_goal_target_date', {
        p_goal_id: goalId,
        p_mode: 'freeze',
        p_budget_line_ids: [lineId],
        p_expected_target_date: '2030-05-15',
        p_patch: {
          name: 'Maison proche',
          target_amount: 'enc:4000',
          target_date: '2030-03-15',
          initial_amount: 'enc:250',
        },
      });
      expect(result).toMatchObject({
        goal: {
          id: goalId,
          name: 'Maison proche',
          targetAmount: 4000,
          targetDate: '2030-03-15',
          initialAmount: 250,
        },
        touchedBudgetIds: [budgetId],
      });
      expect(encryption.encryptAmount).toHaveBeenCalledWith(
        4000,
        expect.any(Buffer),
      );
    });

    it('maps candidate-set drift to reconciliation conflict', async () => {
      const dbError = {
        code: 'P0001',
        message: 'Savings goal reconciliation conflict',
      };
      const rpc = jest.fn().mockResolvedValue({ data: null, error: dbError });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(
        repo.reconcileTargetDate(goalId, {
          patch: { targetDate: '2030-03-15' },
          reconciliation: { mode: 'remove', budgetLineIds: [lineId] },
          expectedTargetDate: '2030-05-15',
        }),
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT',
      });
    });

    it('keeps an unexpected database error only in the cause chain', async () => {
      const dbError = { code: 'XX000', message: 'database unavailable' };
      const rpc = jest.fn().mockResolvedValue({ data: null, error: dbError });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      let caught: unknown;
      try {
        await repo.reconcileTargetDate(goalId, {
          patch: { targetDate: '2030-03-15' },
          reconciliation: { mode: 'remove', budgetLineIds: [lineId] },
          expectedTargetDate: '2030-05-15',
        });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(BusinessException);
      expect((caught as BusinessException).cause).toBe(dbError);
      expect((caught as BusinessException).loggingContext).toEqual({
        operation: 'reconcileSavingsGoalTargetDate',
        savingsGoalId: goalId,
      });
    });
  });

  describe('PUL-319 deletion impact', () => {
    const goalId = '123e4567-e89b-42d3-a456-426614174001';
    const budgetId = '123e4567-e89b-42d3-a456-426614174002';
    const lineId = '123e4567-e89b-42d3-a456-426614174003';
    const transactionId = '123e4567-e89b-42d3-a456-426614174004';
    const withdrawalId = '123e4567-e89b-42d3-a456-426614174005';
    const unreadableWithdrawalId = '123e4567-e89b-42d3-a456-426614174006';
    const now = '2026-07-27T10:00:00+00:00';
    const revision = {
      templateLines: [],
      budgetLines: [{ id: lineId, updatedAt: now }],
      transactions: [{ id: transactionId, updatedAt: now }],
    };

    const otherLineId = '123e4567-e89b-42d3-a456-426614174007';
    const line = (id: string, over: Record<string, unknown> = {}) => ({
      lineId: id,
      name: 'Épargne',
      amount: 'enc:500',
      recurrence: 'fixed',
      checkedAt: null,
      updatedAt: now,
      transactions: [],
      ...over,
    });
    const emptyReply = {
      goalId,
      templateLines: [],
      budgets: [],
      withdrawals: [],
      revision,
    };

    /** The RPC reply, and the two reads that tell the separated accounts. */
    const impactRepo = (
      reply: { data: unknown; error: unknown },
      encryption = createMockEncryption(),
    ) => {
      const answer = (data: unknown[]) => {
        const query = {
          select: () => query,
          eq: () => query,
          not: () => query,
          order: () => query,
          range: () => query,
          then: (resolve: (value: unknown) => void) =>
            resolve({ data, error: null }),
        };
        return query;
      };
      const client = {
        rpc: async () => reply,
        from: (table: string) =>
          answer(
            table === 'asset'
              ? [
                  { id: 'chantier', separated_from_budget: true },
                  { id: 'courant', separated_from_budget: false },
                ]
              : [
                  { id: lineId, account_id: 'chantier' },
                  { id: otherLineId, account_id: 'courant' },
                ],
          ),
      } as unknown as AuthenticatedSupabaseClient;
      const provider = {
        client,
        user: mockUser,
      } as unknown as AuthenticatedSupabaseProvider;
      return new SupabaseSavingsGoalRepository(provider, encryption);
    };

    it('decrypts the complete preview and computes its totals', async () => {
      const repo = impactRepo({
        data: {
          ...emptyReply,
          budgets: [
            {
              budgetId,
              month: 7,
              year: 2026,
              lines: [
                line(lineId, {
                  transactions: [
                    {
                      id: transactionId,
                      budgetId,
                      budgetLineId: lineId,
                      name: 'Virement',
                      amount: 'enc:200',
                      kind: 'saving',
                      transactionDate: now,
                      checkedAt: null,
                      createdAt: now,
                      updatedAt: now,
                      originalAmount: null,
                      originalCurrency: null,
                      targetCurrency: null,
                      exchangeRate: null,
                    },
                  ],
                }),
              ],
            },
          ],
          withdrawals: [
            {
              transactionId: withdrawalId,
              budgetId,
              name: 'Retrait Voyage',
              transactionDate: now,
              amount: 'enc:300',
            },
          ],
        },
        error: null,
      });

      const impact = await repo.getDeletionImpact(goalId);

      expect(impact.summary).toEqual({
        templateLineCount: 0,
        templateLineTotal: 0,
        budgetCount: 1,
        budgetLineCount: 1,
        budgetLineTotal: 500,
        transactionCount: 1,
        transactionTotal: 200,
        withdrawalCount: 1,
        withdrawalTotal: 300,
      });
      expect(impact.budgets[0].lines[0].transactions[0].amount).toBe(200);
      expect(impact.withdrawals).toEqual([
        {
          transactionId: withdrawalId,
          budgetId,
          name: 'Retrait Voyage',
          transactionDate: now,
          amount: 300,
        },
      ]);
      expect(impact.revision).toEqual(revision);
    });

    it('flags the lines on a separated account', async () => {
      const repo = impactRepo({
        data: {
          ...emptyReply,
          budgets: [
            {
              budgetId,
              month: 7,
              year: 2026,
              lines: [line(lineId), line(otherLineId)],
            },
          ],
        },
        error: null,
      });

      const { budgets } = await repo.getDeletionImpact(goalId);

      expect(budgets[0].lines.map((l) => l.separated)).toEqual([true, false]);
    });

    it('keeps the preview readable when one withdrawal amount cannot be decrypted', async () => {
      const withdrawal = {
        transactionId: withdrawalId,
        budgetId,
        name: 'Retrait Voyage',
        transactionDate: now,
        amount: 'enc:300',
      };
      const repo = impactRepo({
        data: {
          ...emptyReply,
          withdrawals: [
            withdrawal,
            {
              ...withdrawal,
              transactionId: unreadableWithdrawalId,
              amount: null,
            },
          ],
        },
        error: null,
      });

      const impact = await repo.getDeletionImpact(goalId);

      expect(impact.withdrawals).toHaveLength(2);
      expect(impact.withdrawals[1].amount).toBe(0);
      expect(impact.summary.withdrawalTotal).toBe(300);
    });

    it('maps a foreign preview to SAVINGS_GOAL_NOT_FOUND', async () => {
      const dbError = {
        code: 'P0001',
        message: 'Savings goal access denied',
      };
      const repo = impactRepo({ data: null, error: dbError });

      const caught = await repo
        .getDeletionImpact(goalId)
        .catch((error) => error);

      expect(caught).toBeInstanceOf(BusinessException);
      expect(caught.message).toContain(goalId);
      expect(caught).toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
        cause: dbError,
        loggingContext: {
          operation: 'getSavingsGoalDeletionImpact',
          entityId: goalId,
        },
      });
    });

    it('answers a refused read without details, as every read of a goal does', async () => {
      const repo = impactRepo({
        data: null,
        error: { code: '22P02', message: 'invalid input syntax for type uuid' },
      });

      const caught = await repo
        .getDeletionImpact('not-a-uuid')
        .catch((error) => error);

      expect(caught.code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
      );
      expect(caught.details).toBeUndefined();
    });

    it('answers a key the SQL function grew without it, and names the one it lost', async () => {
      const grown = impactRepo({
        data: { ...emptyReply, unexpectedKey: 'new' },
        error: null,
      });
      expect(await grown.getDeletionImpact(goalId)).not.toHaveProperty(
        'unexpectedKey',
      );

      const { revision: _revision, ...shrunk } = emptyReply;
      const caught = await impactRepo({ data: shrunk, error: null })
        .getDeletionImpact(goalId)
        .catch((error) => error);

      expect(caught).toBeInstanceOf(BusinessException);
      expect(caught.code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_FETCH_FAILED.code,
      );
      expect(JSON.stringify(caught.loggingContext.validationErrors)).toContain(
        'revision',
      );
    });

    it('lets a refused vault key reach the client under its own code', async () => {
      const encryption = createMockEncryption();
      (encryption.getDekFor as jest.Mock).mockRejectedValue(
        new BusinessException(ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED),
      );
      const repo = impactRepo({ data: emptyReply, error: null }, encryption);

      await expect(repo.getDeletionImpact(goalId)).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED.code,
      });
    });

    it('sends the exact mode and revision and deduplicates touched budgets', async () => {
      const rpc = jest.fn().mockResolvedValue({
        data: [{ budget_id: budgetId }, { budget_id: budgetId }],
        error: null,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      await expect(
        repo.applyDeletion(goalId, {
          mode: 'goal_and_forecasts',
          revision,
        }),
      ).resolves.toEqual({ touchedBudgetIds: [budgetId] });
      expect(rpc).toHaveBeenCalledWith('apply_savings_goal_deletion', {
        p_goal_id: goalId,
        p_mode: 'goal_and_forecasts',
        p_revision: revision,
      });
    });

    it('keeps a generic deletion RPC error only in the cause chain', async () => {
      const dbError = {
        code: 'XX000',
        message: 'Unexpected deletion failure',
      };
      const rpc = jest.fn().mockResolvedValue({
        data: null,
        error: dbError,
      });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const repo = new SupabaseSavingsGoalRepository(
        provider,
        createMockEncryption(),
      );

      const caught = await repo
        .applyDeletion(goalId, { mode: 'goal_only', revision })
        .catch((error) => error);

      expect(caught).toBeInstanceOf(BusinessException);
      expect(caught).toMatchObject({
        code: ERROR_DEFINITIONS.SAVINGS_GOAL_DELETE_FAILED.code,
        cause: dbError,
        loggingContext: {
          operation: 'applySavingsGoalDeletion',
        },
      });
    });
  });

  describe('failures of the write RPCs', () => {
    const goalId = '123e4567-e89b-42d3-a456-426614174001';
    const lineId = '123e4567-e89b-42d3-a456-426614174002';

    const buildRepo = (dbError: { code: string; message: string }) => {
      const rpc = jest.fn().mockResolvedValue({ data: null, error: dbError });
      const provider = {
        get client() {
          return { rpc } as unknown as AuthenticatedSupabaseClient;
        },
        get user() {
          return mockUser;
        },
      } as AuthenticatedSupabaseProvider;
      const encryption = createMockEncryption();
      return new SupabaseSavingsGoalRepository(provider, encryption);
    };

    const callers: [
      string,
      string,
      { conflict: string; fallback: string; raised: Record<string, string> },
      (repo: SupabaseSavingsGoalRepository) => Promise<unknown>,
    ][] = [
      [
        'applyDeletion',
        'applySavingsGoalDeletion',
        {
          // Clients reload the deletion preview on this code.
          conflict: 'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED 409',
          fallback: 'ERR_SAVINGS_GOAL_DELETE_FAILED 500',
          raised: {
            'Savings goal deletion impact changed':
              'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED 409',
          },
        },
        (repo) =>
          repo.applyDeletion(goalId, {
            mode: 'goal_only',
            revision: {
              templateLines: [],
              budgetLines: [],
              transactions: [],
            },
          }),
      ],
      [
        'applyPlan',
        'applySavingsGoalPlan',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_PLAN_APPLY_FAILED 500',
          raised: {
            'Plan line already checked': 'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan line in past period': 'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan withdrawal already realized':
              'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Savings goal balance changed':
              'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan withdrawal budget missing':
              'ERR_SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE 422',
            'Plan line not linked': 'ERR_SAVINGS_GOAL_PLAN_LINE_INVALID 422',
          },
        },
        (repo) =>
          repo.applyPlan(
            goalId,
            [{ budgetLineId: lineId, amount: 123 }],
            0,
            [],
            7,
          ),
      ],
      [
        'applyGenerationStop',
        'applySavingsGoalGenerationStop',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_GENERATION_STOP_FAILED 500',
          raised: {
            'Generation stop line already checked':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_CONFLICT 409',
            'Generation stop line manually adjusted':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_CONFLICT 409',
            'Generation stop line in past period':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_CONFLICT 409',
            'Generation stop line not linked':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID 422',
          },
        },
        (repo) => repo.applyGenerationStop(goalId, 'freeze', [lineId], 0),
      ],
      [
        'reconcileTargetDate',
        'reconcileSavingsGoalTargetDate',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_RECONCILIATION_FAILED 500',
          raised: {
            'Savings goal reconciliation conflict':
              'ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT 409',
          },
        },
        (repo) =>
          repo.reconcileTargetDate(goalId, {
            patch: { targetDate: '2030-03-15' },
            reconciliation: { mode: 'freeze', budgetLineIds: [lineId] },
            expectedTargetDate: '2030-05-15',
          }),
      ],
    ];

    it.each(callers)(
      '%s gives each refusal its own answer and keeps the database error',
      async (_name, operation, { conflict, fallback, raised }, call) => {
        const refusals: [string, string, string][] = [
          ['40P01', 'deadlock detected', conflict],
          ['40001', 'could not serialize access', conflict],
          [
            'P0001',
            'Savings goal access denied',
            'ERR_SAVINGS_GOAL_NOT_FOUND 404',
          ],
          ['P0001', 'Something else', fallback],
          ['08006', 'connection lost', fallback],
          ...Object.entries(raised).map(
            ([message, answer]): [string, string, string] => [
              'P0001',
              message,
              answer,
            ],
          ),
        ];
        for (const [code, message, answer] of refusals) {
          const dbError = { code, message };
          const error: BusinessException = await call(buildRepo(dbError)).then(
            () => Promise.reject(new Error(`${message} was accepted`)),
            (caught) => caught,
          );

          expect(`${error.code} ${error.getStatus()}`).toBe(answer);
          expect(error.cause).toBe(dbError);
          expect(error.loggingContext).toEqual({
            operation,
            savingsGoalId: goalId,
          });
        }
      },
    );
  });
});
