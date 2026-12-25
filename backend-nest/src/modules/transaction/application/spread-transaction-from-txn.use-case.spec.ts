import { describe, expect, it, mock } from 'bun:test';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import type {
  BudgetLineCreateInput,
  SpreadDeleteSource,
} from '@modules/budget-line/domain/budget-line.entity';
import type { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { BudgetPeriod } from 'pulpe-shared';
import { aBudgetLine, aTransaction } from '@/test/builders';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import type { SpreadSourceTransaction } from '../domain/transaction.entity';
import type { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import { SpreadTransactionFromTxnUseCase } from './spread-transaction-from-txn.use-case';

const user = createMockAuthenticatedUser();
const january = { year: 2026, month: 1 };
const february = { year: 2026, month: 2 };

/** The real fan-out runs: its own spec covers the split, the balances and its failures. */
function build(overrides: Partial<SpreadSourceTransaction> = {}) {
  const createSpread = mock(
    async (
      spreadGroupId: string,
      inputs: BudgetLineCreateInput[],
      _source?: SpreadDeleteSource,
    ) =>
      inputs.map(({ budgetId }, i) =>
        aBudgetLine({ id: `line-${i}`, budgetId, spreadGroupId }),
      ),
  );
  const ensureBudgetsForPeriods = mock(async (periods: BudgetPeriod[]) => ({
    budgetIdByPeriod: new Map(
      periods.map((p) => [`${p.month}/${p.year}`, `budget-${p.month}`]),
    ),
    createdBudgets: [],
    skippedMonths: [] as BudgetPeriod[],
  }));
  const useCase = new SpreadTransactionFromTxnUseCase(
    {
      findSpreadSource: async () => ({
        ...aTransaction({ id: 'txn-source', name: 'Sofa', amount: 800 }),
        ...january,
        userId: user.id,
        ...overrides,
      }),
    } as unknown as SupabaseTransactionRepository,
    new CreateBudgetLineSpreadUseCase(
      { createSpread } as unknown as SupabaseBudgetLineRepository,
      {
        ensureBudgetsForPeriods,
      } as unknown as EnsureBudgetsForPeriodsUseCase,
      {
        findDefaultTemplateId: async () => 'template-1',
      } as unknown as SupabaseBudgetTemplateRepository,
      {
        recalculate: async () => {},
      } as unknown as RecalculateBudgetBalancesUseCase,
      {
        findDefaultAccountId: async () => 'default-account',
      } as unknown as SupabaseUserRepository,
      createMockPinoLogger(),
    ),
    createMockPinoLogger(),
  );
  const spread = () =>
    useCase.execute('txn-source', { periods: [january, february] }, user);
  return { createSpread, ensureBudgetsForPeriods, spread };
}

describe('SpreadTransactionFromTxnUseCase', () => {
  it('spreads the amount over the months and deletes the movement in the same write', async () => {
    const { createSpread, spread } = build();

    const result = await spread();

    const line = {
      name: 'Sofa',
      amount: 400,
      kind: 'expense' as const,
      recurrence: 'one_off' as const,
      savingsGoalId: null,
      assetId: null,
      // Never the default account: the movement had none.
      accountId: null,
      originalAmount: null,
      originalCurrency: null,
      targetCurrency: null,
      exchangeRate: null,
    };
    expect(createSpread.mock.calls).toEqual([
      [
        result.spreadGroupId,
        [
          { ...line, budgetId: 'budget-1' },
          { ...line, budgetId: 'budget-2' },
        ],
        { type: 'transaction', id: 'txn-source' },
      ],
    ]);
    expect(result.lines).toHaveLength(2);
  });

  it('gives every occurrence the asset, the account and the rate of the movement', async () => {
    const inherited = {
      assetId: 'asset-1',
      accountId: 'account-1',
      originalCurrency: 'EUR' as const,
      targetCurrency: 'CHF' as const,
      exchangeRate: 0.96,
    };
    const { createSpread, spread } = build({
      ...inherited,
      amount: 192,
      originalAmount: 200,
    });

    await spread();

    const occurrence = expect.objectContaining({
      ...inherited,
      amount: 96,
      originalAmount: 100,
    });
    expect(createSpread.mock.calls[0]?.[1]).toEqual([occurrence, occurrence]);
  });

  it.each<[string, Partial<SpreadSourceTransaction>, string]>([
    [
      'the movement of another user',
      { userId: 'attacker' },
      'ERR_TRANSACTION_NOT_FOUND',
    ],
    [
      'a movement of a forecast',
      { budgetLineId: 'line-1' },
      'ERR_TRANSACTION_NOT_SPREADABLE',
    ],
    ['an income', { kind: 'income' }, 'ERR_TRANSACTION_NOT_SPREADABLE'],
    ['an amount of zero', { amount: 0 }, 'ERR_TRANSACTION_NOT_SPREADABLE'],
  ])('refuses %s and writes nothing', async (_, overrides, code) => {
    const { createSpread, spread } = build(overrides);

    await expect(spread()).rejects.toMatchObject({ code });
    expect(createSpread).not.toHaveBeenCalled();
  });

  it('refuses the whole spread when a month cannot have a budget, the movement stays', async () => {
    const { createSpread, ensureBudgetsForPeriods, spread } = build();
    ensureBudgetsForPeriods.mockResolvedValue({
      budgetIdByPeriod: new Map([['1/2026', 'budget-1']]),
      createdBudgets: [],
      skippedMonths: [february],
    });

    await expect(spread()).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE',
    });
    expect(createSpread).not.toHaveBeenCalled();
  });
});
