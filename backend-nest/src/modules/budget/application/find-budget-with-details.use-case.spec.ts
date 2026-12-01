import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { BudgetMapper } from '../infrastructure/mappers/budget.mapper';
import { FindBudgetWithDetailsUseCase } from './find-budget-with-details.use-case';
import type { Budget } from '../domain/budget.entity';
import type { HistoryMonth } from '../domain/drift-history';

const USER = {
  id: 'user-1',
  email: 'u@test',
  clientKey: Buffer.from('k'),
} as never;

const makeBudget = (id: string, month: number, year: number): Budget => ({
  id,
  userId: 'user-1',
  templateId: 'tmpl',
  month,
  year,
  description: `${year}-${month}`,
  endingBalance: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

const closedMonth = (month: number, year: number): HistoryMonth => ({
  month,
  year,
  budgetLines: [
    {
      id: `l-${month}`,
      kind: 'expense',
      amount: 1000,
      checkedAt: '2026-01-31',
    },
  ],
  transactions: [
    {
      kind: 'expense',
      amount: 100,
      budgetLineId: null,
      transactionDate: `${year}-${String(month).padStart(2, '0')}-10`,
    },
  ],
});

describe('FindBudgetWithDetailsUseCase — drift history', () => {
  const current = makeBudget('cur', 8, 2026);
  const budgets = [
    makeBudget('next', 9, 2026),
    current,
    makeBudget('jul', 7, 2026),
    makeBudget('jun', 6, 2026),
  ];
  let repo: {
    fetchBudgetData: ReturnType<typeof mock>;
    fetchAllBudgetsForRollover: ReturnType<typeof mock>;
    fetchHistoryData: ReturnType<typeof mock>;
  };
  let logger: { info: ReturnType<typeof mock>; warn: ReturnType<typeof mock> };
  let getRollover: ReturnType<typeof mock>;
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
      fetchAllBudgetsForRollover: mock(async () => budgets),
      fetchHistoryData: mock(
        async (previous: { month: number; year: number }[]) =>
          previous.map((b) => closedMonth(b.month, b.year)),
      ),
    };
    logger = { info: mock(() => {}), warn: mock(() => {}) };
    getRollover = mock(async () => ({
      rollover: 0,
      previousBudgetId: 'jul',
    }));
    useCase = new FindBudgetWithDetailsUseCase(
      repo as never,
      {
        getOrSet: (_u: string, _k: string, _ttl: number, fn: () => unknown) =>
          fn(),
      } as never,
      { getRollover } as never,
      logger as never,
    );
    useCase.now = () => now;
  });

  it('computes the rollover on the pay day carried by the authenticated user', async () => {
    await useCase.execute('cur', {
      ...(USER as object),
      payDayOfMonth: 25,
    } as never);

    expect(getRollover).toHaveBeenCalledWith('cur', 25);
  });

  it('falls back to calendar months when the user has no pay day', async () => {
    await useCase.execute('cur', USER);

    expect(getRollover).toHaveBeenCalledWith('cur', 1);
  });

  it('attaches the history of the budgets strictly before this one, newest first', async () => {
    const result = await useCase.execute('cur', USER);

    expect(repo.fetchHistoryData).toHaveBeenCalledWith([
      budgets[2],
      budgets[3],
    ]);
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
      repo.fetchHistoryData = mock(async () =>
        [7, 6, 5].map((month) => ({
          month,
          year: 2026,
          transactions: [],
          budgetLines: [
            { ...rent, amount: 1000, checkedAt: `2026-0${month}-05T12:00:00Z` },
          ],
        })),
      );

      const result = await useCase.execute('cur', USER);

      expect(result.checkingDays).toEqual({ rent: 5 });
      expect(
        new BudgetMapper().toBudgetDetailsResponse(result).data.checkingDays,
      ).toEqual({ rent: 5 });
      expect(repo.fetchHistoryData).toHaveBeenCalledTimes(1);
    },
  );

  it('history is null when no closed month precedes the budget', async () => {
    repo.fetchHistoryData = mock(async () => []);

    const result = await useCase.execute('cur', USER);

    expect(result.history).toBeNull();
  });

  it('reads without history when fresh', async () => {
    const result = await useCase.execute('cur', USER, { fresh: true });

    expect(result.history).toBeUndefined();
    expect(repo.fetchAllBudgetsForRollover).not.toHaveBeenCalled();
    expect(result.previousBudgetId).toBe('jul');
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
    expect(repo.fetchAllBudgetsForRollover).not.toHaveBeenCalled();
    expect(repo.fetchHistoryData).not.toHaveBeenCalled();
  });

  it('degrades to a null history and a warn log when the history query fails', async () => {
    repo.fetchAllBudgetsForRollover = mock(async () => {
      throw new Error('boom');
    });

    const result = await useCase.execute('cur', USER);

    expect(result.history).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'budget.history.failed' }),
      expect.any(String),
    );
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
      const response = new BudgetMapper().toBudgetDetailsResponse(result);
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
      repo.fetchBudgetData = mock(async () => ({
        budget: current,
        budgetLines: [line('carreleur', 'chantier')],
        transactions: [],
        accounts: [account('chantier', 'Chantier Dupont', true)],
      }));

      const result = await useCase.execute('cur', USER);

      expect(result.checkingDays).toEqual({});
    });
  });
});
