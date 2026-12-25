import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ExportAllBudgetsUseCase } from './export-all-budgets.use-case';
import { createMockPinoLogger } from '@/test/test-mocks';

const user = { id: 'user-1', payDayOfMonth: null } as AuthenticatedUser;
const budget = { id: 'nov', month: 11, year: 2026, endingBalance: 0 };
const line = (id: string, kind: string, amount: number, accountId: string) => ({
  id,
  budgetId: 'nov',
  kind,
  amount,
  accountId,
});
const tx = (
  id: string,
  amount: number,
  accountId: string | null,
  budgetLineId: string | null = null,
) => ({
  id,
  budgetId: 'nov',
  kind: 'expense',
  amount,
  accountId,
  budgetLineId,
});
const account = (id: string, name: string, separatedFromBudget: boolean) => ({
  id,
  name,
  direction: 'own' as const,
  archivedAt: null,
  separatedFromBudget,
});

describe('ExportAllBudgetsUseCase', () => {
  // CA20, CA32: the export keeps the separated movements apart, out of the totals.
  it('computes remaining from the budget side and returns the separated accounts apart', async () => {
    const repo = {
      fetchBudgets: mock(async () => [budget]),
      fetchSideAccounts: mock(async () => [
        account('courant', 'Compte courant', false),
        account('chantier', 'Chantier Dupont', true),
      ]),
      fetchLinesAndTransactions: mock(async () => ({
        budgetLines: [
          line('salaire', 'income', 6000, 'courant'),
          line('carreleur', 'expense', 3000, 'chantier'),
        ],
        transactions: [
          tx('menuisier', 5000, 'chantier'),
          tx('reel', 1000, null, 'carreleur'),
        ],
      })),
    };
    const useCase = new ExportAllBudgetsUseCase(
      repo as unknown as SupabaseBudgetRepository,
      createMockPinoLogger(),
    );

    const [exported] = await useCase.execute(user);

    expect(exported.remaining).toBe(6000);
    expect(exported.budgetLines.map((l) => l.id)).toEqual(['salaire']);
    expect(exported.transactions).toEqual([]);
    expect(exported.separatedAccounts).toHaveLength(1);
    expect(exported.separatedAccounts[0]).toMatchObject({
      accountName: 'Chantier Dupont',
    });
    expect(exported.separatedAccounts[0].transactions.map((t) => t.id)).toEqual(
      ['menuisier', 'reel'],
    );
  });

  it('answers the months oldest first, each with its own movements, in one read', async () => {
    const december = { id: 'dec', month: 12, year: 2026, endingBalance: 5 };
    const fetchLinesAndTransactions = mock(async (_budgetIds: string[]) => ({
      budgetLines: [
        { ...line('prime', 'income', 100, 'courant'), budgetId: 'dec' },
        line('salaire', 'income', 6000, 'courant'),
      ],
      transactions: [{ ...tx('cadeau', 30, null), budgetId: 'dec' }],
    }));
    const useCase = new ExportAllBudgetsUseCase(
      {
        fetchBudgets: async () => [
          december,
          { ...budget, endingBalance: 6000 },
        ],
        fetchSideAccounts: async () => [],
        fetchLinesAndTransactions,
      } as unknown as SupabaseBudgetRepository,
      createMockPinoLogger(),
    );

    const exported = await useCase.execute(user);

    expect(
      exported.map((month) => ({
        id: month.budget.id,
        lines: month.budgetLines.map(({ id }) => id),
        transactions: month.transactions.map(({ id }) => id),
        rollover: month.rollover,
        previousBudgetId: month.previousBudgetId,
        remaining: month.remaining,
      })),
    ).toEqual([
      {
        id: 'nov',
        lines: ['salaire'],
        transactions: [],
        rollover: 0,
        previousBudgetId: null,
        remaining: 6000,
      },
      {
        id: 'dec',
        lines: ['prime'],
        transactions: ['cadeau'],
        rollover: 6000,
        previousBudgetId: 'nov',
        remaining: 6070,
      },
    ]);
    expect(fetchLinesAndTransactions.mock.calls).toEqual([[['dec', 'nov']]]);
  });
});
