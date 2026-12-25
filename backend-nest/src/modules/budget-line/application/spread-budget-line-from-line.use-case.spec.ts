import { describe, expect, it, mock } from 'bun:test';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { BudgetPeriod } from 'pulpe-shared';
import { aBudgetLine } from '@/test/builders';
import {
  createMockAuthenticatedUser,
  createMockPinoLogger,
} from '@/test/test-mocks';
import type {
  BudgetLineCreateInput,
  SpreadDeleteSource,
  SpreadSourceLine,
} from '../domain/budget-line.entity';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { CreateBudgetLineSpreadUseCase } from './create-budget-line-spread.use-case';
import { SpreadBudgetLineFromLineUseCase } from './spread-budget-line-from-line.use-case';

const user = createMockAuthenticatedUser();
const january = { year: 2026, month: 1 };
const february = { year: 2026, month: 2 };

/** The real fan-out runs: its own spec covers the split, the balances and its failures. */
function build(overrides: Partial<SpreadSourceLine> = {}) {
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
  const repo = {
    validateAccess: mock(async () => {}),
    findSpreadSource: mock(async () => ({
      ...aBudgetLine({ id: 'line-source', name: 'Insurance', amount: 800 }),
      ...january,
      ...overrides,
    })),
    createSpread,
  };
  const ensureBudgetsForPeriods = mock(async (periods: BudgetPeriod[]) => ({
    budgetIdByPeriod: new Map(
      periods.map((p) => [`${p.month}/${p.year}`, `budget-${p.month}`]),
    ),
    createdBudgets: [],
    skippedMonths: [] as BudgetPeriod[],
  }));
  const useCase = new SpreadBudgetLineFromLineUseCase(
    repo as unknown as SupabaseBudgetLineRepository,
    new CreateBudgetLineSpreadUseCase(
      repo as unknown as SupabaseBudgetLineRepository,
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
    useCase.execute('line-source', { periods: [january, february] }, user);
  return { repo, createSpread, ensureBudgetsForPeriods, spread };
}

describe('SpreadBudgetLineFromLineUseCase', () => {
  it('spreads the amount over the months and deletes the source in the same write', async () => {
    const { createSpread, spread } = build();

    const result = await spread();

    const line = {
      name: 'Insurance',
      amount: 400,
      kind: 'expense' as const,
      recurrence: 'one_off' as const,
      savingsGoalId: null,
      assetId: null,
      // Never the default account: the source had none.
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
        { type: 'budget_line', id: 'line-source' },
      ],
    ]);
    expect(result.lines).toHaveLength(2);
  });

  it('gives every occurrence the goal, the asset, the account and the rate of the source', async () => {
    const inherited = {
      kind: 'saving' as const,
      savingsGoalId: 'goal-1',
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

  it.each<[string, Partial<SpreadSourceLine>, string]>([
    ['a fixed line', { recurrence: 'fixed' }, 'ERR_BUDGET_LINE_NOT_SPREADABLE'],
    ['an income', { kind: 'income' }, 'ERR_BUDGET_LINE_NOT_SPREADABLE'],
    [
      'half of a savings withdrawal',
      { kind: 'saving', savingsWithdrawalGroupId: 'pair-1' },
      'ERR_BUDGET_LINE_NOT_SPREADABLE',
    ],
    [
      'a line already spread',
      { spreadGroupId: 'group-1' },
      'ERR_BUDGET_LINE_ALREADY_SPREAD',
    ],
    [
      'months that omit the month of the source',
      { month: 3 },
      'ERR_BUDGET_LINE_VALIDATION_FAILED',
    ],
  ])('refuses %s and writes nothing', async (_, overrides, code) => {
    const { createSpread, spread } = build(overrides);

    await expect(spread()).rejects.toMatchObject({ code });
    expect(createSpread).not.toHaveBeenCalled();
  });

  it('refuses the whole spread when a month cannot have a budget, the source stays', async () => {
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

  it('checks the ownership before it reads the source', async () => {
    const { repo, createSpread, spread } = build();
    const refused = new Error('not yours');
    repo.validateAccess.mockRejectedValue(refused);

    await expect(spread()).rejects.toBe(refused);
    expect(repo.validateAccess.mock.calls).toEqual([
      ['line-source', user.id],
    ] as never);
    expect(repo.findSpreadSource).not.toHaveBeenCalled();
    expect(createSpread).not.toHaveBeenCalled();
  });
});
