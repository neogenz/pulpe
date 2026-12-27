import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { toBudgetDetailsResponse } from '../infrastructure/mappers/budget.mapper';
import { FindBudgetWithDetailsUseCase } from './find-budget-with-details.use-case';
import type { Budget, MonthMovements } from '../domain/budget.entity';
import { aBudget, aBudgetLine } from '@/test/builders';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const USER = createMockAuthenticatedUser();

const makeBudget = (id: string, month: number, year: number) =>
  aBudget({
    id,
    templateId: 'tmpl',
    month,
    year,
    description: `${year}-${month}`,
    endingBalance: 0,
  });

const closedMonth = ({ month, year }: Budget): MonthMovements => ({
  budgetLines: [
    aBudgetLine({
      id: `l-${month}`,
      amount: 1000,
      checkedAt: '2026-01-31',
    }),
  ],
  transactions: [
    {
      kind: 'expense',
      amount: 100,
      budgetLineId: null,
      transactionDate: `${year}-${String(month).padStart(2, '0')}-10`,
    },
  ],
  hasUnreadableAmount: false,
});

describe('FindBudgetWithDetailsUseCase — drift history', () => {
  const current = makeBudget('cur', 8, 2026);
  const budgets = [
    makeBudget('next', 9, 2026),
    current,
    makeBudget('jul', 7, 2026),
    makeBudget('jun', 6, 2026),
  ];
  const closedMonths = [...budgets.slice(2), makeBudget('may', 5, 2026)];
  let repo: {
    fetchBudgetData: ReturnType<typeof mock>;
    fetchBudgets: ReturnType<typeof mock>;
    fetchMonthMovements: ReturnType<typeof mock>;
  };
  let logger: ReturnType<typeof createMockPinoLogger>;
  let useCase: FindBudgetWithDetailsUseCase;
  // Inside the "cur" (Aug 2026) budget's own period — the gate that skips
  // history off the current period must let it through here.
  const now = new Date('2026-08-15T00:00:00Z');

  beforeEach(() => {
    repo = {
      fetchBudgetData: mock(async () => ({
        budget: current,
        budgetLines: [],
        transactions: [],
        accounts: [],
      })),
      fetchBudgets: mock(async () => budgets),
      fetchMonthMovements: mock(
        async ({ ids }: { ids: string[] }) =>
          new Map(
            budgets
              .filter(({ id }) => ids.includes(id))
              .map((b) => [b.id, closedMonth(b)]),
          ),
      ),
    };
    logger = createMockPinoLogger();
    useCase = new FindBudgetWithDetailsUseCase(
      repo as unknown as SupabaseBudgetRepository,
      logger,
    );
    useCase.now = () => now;
  });

  it('attaches the history of the budgets strictly before this one, newest first', async () => {
    const result = await useCase.execute('cur', USER);

    expect(repo.fetchMonthMovements).toHaveBeenCalledWith(
      { ids: ['jul', 'jun'] },
      [],
    );
    expect(result.history).toEqual({
      usualOutflowDrift: -0.1,
      closedMonths: 2,
      priorStrength: expect.any(Number),
      driftMad: 0,
      driftProfile: [0, 1, 1, 1],
    });
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ historyMs: expect.any(Number) }),
      expect.any(String),
    );
  });

  it.each(['2026-08-15T12:00:00', '2026-08-31T23:00:00'])(
    'learns checking days throughout the period: %s',
    async (timestamp) => {
      useCase.now = () => new Date(timestamp);
      const rent = {
        id: 'rent',
        name: 'Loyer',
        kind: 'expense',
        recurrence: 'fixed',
        templateLineId: 'rent-template',
      };
      repo.fetchBudgetData = mock(async () => ({
        budget: current,
        budgetLines: [rent],
        transactions: [],
        accounts: [],
      }));
      repo.fetchBudgets = mock(async () => closedMonths);
      repo.fetchMonthMovements = mock(
        async () =>
          new Map(
            closedMonths.map(({ id, month }) => [
              id,
              {
                transactions: [],
                budgetLines: [
                  {
                    ...rent,
                    amount: 1000,
                    checkedAt: `2026-0${month}-05T12:00:00Z`,
                  },
                ],
              },
            ]),
          ),
      );

      const result = await useCase.execute('cur', USER);

      expect(result.checkingDays).toEqual({ rent: 5 });
      expect(toBudgetDetailsResponse(result).data.checkingDays).toEqual({
        rent: 5,
      });
      expect(repo.fetchMonthMovements).toHaveBeenCalledTimes(1);
    },
  );

  it('history is null when no closed month precedes the budget', async () => {
    repo.fetchBudgets = mock(async () => budgets.slice(0, 2));

    const result = await useCase.execute('cur', USER);

    expect(result.history).toBeNull();
  });

  it('gates the history on the pay day of the authenticated user', async () => {
    // Before the calendar month of August, inside its period for a pay day of 25.
    useCase.now = () => new Date('2026-07-28T00:00:00Z');

    const result = await useCase.execute('cur', {
      ...USER,
      payDayOfMonth: 25,
    });

    expect(result.history).not.toBeNull();
  });

  it('skips the history query off the current pay-day period', async () => {
    const past = makeBudget('past', 6, 2026);
    repo.fetchBudgetData = mock(async () => ({
      budget: past,
      budgetLines: [],
      transactions: [],
      accounts: [],
    }));

    const result = await useCase.execute('past', USER);

    expect(result.history).toBeNull();
    expect(repo.fetchMonthMovements).not.toHaveBeenCalled();
  });

  it('degrades to a null history and a warn log when the history query fails', async () => {
    repo.fetchMonthMovements = mock(async () => {
      throw new Error('boom');
    });

    const result = await useCase.execute('cur', USER);

    expect(result.history).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'budget.history.failed' }),
      expect.any(String),
    );
  });

  it('carries over the balances of the months before this one', async () => {
    repo.fetchBudgets = mock(async () => [
      { id: 'next', month: 9, year: 2026, endingBalance: 1000 },
      { id: 'cur', month: 8, year: 2026, endingBalance: 100 },
      { id: 'jul', month: 7, year: 2026, endingBalance: 30 },
      { id: 'jun', month: 6, year: 2026, endingBalance: -10 },
    ]);

    const result = await useCase.execute('cur', USER);

    expect(result.rollover).toBe(20);
    expect(result.previousBudgetId).toBe('jul');
    expect(repo.fetchBudgets).toHaveBeenCalledTimes(1);
  });

  it('reports the unknown budget first when the budget list fails too', async () => {
    repo.fetchBudgetData = mock(async () => {
      await Bun.sleep(1);
      throw new Error('not found');
    });
    repo.fetchBudgets = mock(async () => {
      throw new Error('list failed');
    });

    await expect(useCase.execute('cur', USER)).rejects.toThrow('not found');
  });

  it('fails when the budget list cannot be read, rather than showing no carry-over', async () => {
    repo.fetchBudgets = mock(async () => {
      throw new Error('list failed');
    });

    await expect(useCase.execute('cur', USER)).rejects.toThrow('list failed');
  });

  // CA11, CA14, CA18, CA32: a separated account's movements leave the lists
  // the installed apps add up, and come back in their own section.
  describe('separated accounts', () => {
    const account = (
      id: string,
      name: string,
      separatedFromBudget: boolean,
      archivedAt: string | null = null,
    ) => ({
      id,
      name,
      direction: 'own' as const,
      archivedAt,
      separatedFromBudget,
    });
    const line = (id: string, accountId: string | null) => ({
      id,
      accountId,
      name: id,
      kind: 'expense',
      recurrence: 'one_off',
      templateLineId: null,
    });
    const tx = (
      id: string,
      accountId: string | null,
      budgetLineId: string | null = null,
    ) => ({
      id,
      accountId,
      budgetLineId,
    });

    it('moves the separated movements into separatedAccounts, sorted by name', async () => {
      repo.fetchBudgetData = mock(async () => ({
        budget: current,
        budgetLines: [
          line('salaire', 'courant'),
          line('carreleur', 'chantier'),
          line('sans-compte', null),
        ],
        transactions: [
          tx('menuisier', 'chantier'),
          tx('reel-carreleur', null, 'carreleur'),
          tx('bois', 'ancien'),
          tx('courses', 'courant'),
        ],
        accounts: [
          account('courant', 'Compte courant', false),
          account('chantier', 'Chantier Dupont', true),
          account('ancien', 'Abri archivé', true, '2026-10-01T00:00:00Z'),
        ],
      }));

      const result = await useCase.execute('cur', USER);

      expect(result.budgetLines.map((l) => l.id)).toEqual([
        'salaire',
        'sans-compte',
      ]);
      expect(result.transactions.map((t) => t.id)).toEqual(['courses']);
      expect(result.separatedAccounts.map((s) => s.accountName)).toEqual([
        'Abri archivé',
        'Chantier Dupont',
      ]);
      expect(result.separatedAccounts[1].transactions.map((t) => t.id)).toEqual(
        ['menuisier', 'reel-carreleur'],
      );
      const response = toBudgetDetailsResponse(result);
      expect(response.data.separatedAccounts[1]).toMatchObject({
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
      });
    });

    it('answers with no section when no account is separated', async () => {
      repo.fetchBudgetData = mock(async () => ({
        budget: current,
        budgetLines: [line('salaire', 'courant')],
        transactions: [tx('courses', 'courant')],
        accounts: [account('courant', 'Compte courant', false)],
      }));

      const result = await useCase.execute('cur', USER);

      expect(result.budgetLines).toHaveLength(1);
      expect(result.transactions).toHaveLength(1);
      expect(result.separatedAccounts).toEqual([]);
    });

    it('learns the checking days from the budget side only', async () => {
      const monthly = (id: string, accountId: string | null) => ({
        ...line(id, accountId),
        recurrence: 'fixed',
      });
      const budgetLines = [
        monthly('loyer', null),
        monthly('carreleur', 'chantier'),
      ];
      repo.fetchBudgetData = mock(async () => ({
        budget: current,
        budgetLines,
        transactions: [],
        accounts: [account('chantier', 'Chantier Dupont', true)],
      }));
      repo.fetchBudgets = mock(async () => closedMonths);
      repo.fetchMonthMovements = mock(
        async () =>
          new Map(
            closedMonths.map(({ id, month }) => [
              id,
              {
                transactions: [],
                budgetLines: budgetLines.map((l) => ({
                  ...l,
                  amount: 1000,
                  checkedAt: `2026-0${month}-05T12:00:00Z`,
                })),
              },
            ]),
          ),
      );

      const result = await useCase.execute('cur', USER);

      expect(result.checkingDays).toEqual({ loyer: 5 });
    });
  });
});
