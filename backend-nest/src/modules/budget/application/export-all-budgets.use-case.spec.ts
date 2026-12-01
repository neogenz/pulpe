import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ExportAllBudgetsUseCase } from './export-all-budgets.use-case';

const user = { id: 'user-1', payDayOfMonth: null } as AuthenticatedUser;
const budget = { id: 'nov', month: 11, year: 2026, endingBalance: 0 };
const line = (id: string, kind: string, amount: number, accountId: string) => ({
  id,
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
      fetchAllBudgetsForExport: mock(async () => [budget]),
      fetchSideAccounts: mock(async () => []),
      fetchBudgetData: mock(async () => ({
        budget,
        budgetLines: [
          line('salaire', 'income', 6000, 'courant'),
          line('carreleur', 'expense', 3000, 'chantier'),
        ],
        transactions: [
          tx('menuisier', 5000, 'chantier'),
          tx('reel', 1000, null, 'carreleur'),
        ],
        accounts: [
          account('courant', 'Compte courant', false),
          account('chantier', 'Chantier Dupont', true),
        ],
      })),
    };
    const useCase = new ExportAllBudgetsUseCase(
      repo as never,
      { info: mock(() => undefined) } as never,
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

  it('reads the accounts once for all the budgets', async () => {
    const accounts = [account('chantier', 'Chantier Dupont', true)];
    const repo = {
      fetchAllBudgetsForExport: mock(async () => [budget, budget, budget]),
      fetchSideAccounts: mock(async () => accounts),
      fetchBudgetData: mock(async () => ({
        budget,
        budgetLines: [],
        transactions: [],
        accounts,
      })),
    };
    const useCase = new ExportAllBudgetsUseCase(
      repo as never,
      { info: mock(() => undefined) } as never,
    );

    await useCase.execute(user);

    expect(repo.fetchSideAccounts).toHaveBeenCalledTimes(1);
    expect(repo.fetchBudgetData).toHaveBeenCalledTimes(3);
    for (const [, passed] of repo.fetchBudgetData.mock.calls as unknown[][]) {
      expect(passed).toBe(accounts);
    }
  });
});
