import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import type { Transaction } from '@modules/transaction/domain/transaction.entity';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { ListEarlierSeparatedMovementsUseCase } from './list-earlier-separated-movements.use-case';

const user = { id: 'user-1' } as AuthenticatedUser;
const side = (
  id: string,
  name: string,
  separatedFromBudget: boolean,
): NamedSideAccount => ({
  id,
  name,
  direction: 'own',
  archivedAt: null,
  separatedFromBudget,
  currency: 'CHF',
});

function setup(accounts: NamedSideAccount[]) {
  const repo = {
    validateBudgetExists: mock(async () => ({
      id: 'nov',
      month: 11,
      year: 2026,
    })),
    fetchSideAccounts: mock(async () => accounts),
    fetchAllBudgetsForRollover: mock(async () => [
      { id: 'oct', month: 10, year: 2026, endingBalance: null },
      { id: 'nov', month: 11, year: 2026, endingBalance: null },
      { id: 'dec', month: 12, year: 2026, endingBalance: null },
    ]),
    fetchSeparatedMovements: mock(async () => ({
      budgetLines: [],
      transactions: [
        {
          id: 'carreleur',
          budgetId: 'oct',
          accountId: 'chantier',
          budgetLineId: null,
          checkedAt: null,
        } as Transaction,
      ],
    })),
  };
  const useCase = new ListEarlierSeparatedMovementsUseCase(
    repo as unknown as SupabaseBudgetRepository,
    { info: mock(() => undefined) } as never,
  );
  return { useCase, repo };
}

describe('ListEarlierSeparatedMovementsUseCase (PUL-391 decision D)', () => {
  it('reads the separated movements of the earlier budgets only', async () => {
    const { useCase, repo } = setup([
      side('courant', 'Compte courant', false),
      side('chantier', 'Chantier Dupont', true),
    ]);

    const months = await useCase.execute('nov', user);

    expect(repo.fetchSeparatedMovements).toHaveBeenCalledWith(
      ['oct'],
      ['chantier'],
    );
    expect(months).toMatchObject([
      {
        budgetId: 'oct',
        month: 10,
        year: 2026,
        separatedAccounts: [
          {
            accountName: 'Chantier Dupont',
            transactions: [{ id: 'carreleur' }],
          },
        ],
      },
    ]);
  });

  it('reads no movement for the first month, which has no earlier budget', async () => {
    const { useCase, repo } = setup([
      side('chantier', 'Chantier Dupont', true),
    ]);
    repo.validateBudgetExists.mockImplementation(async () => ({
      id: 'oct',
      month: 10,
      year: 2026,
    }));

    expect(await useCase.execute('oct', user)).toEqual([]);
    expect(repo.fetchSeparatedMovements).not.toHaveBeenCalled();
  });

  it('reads no movement without a separated account', async () => {
    const { useCase, repo } = setup([side('courant', 'Compte courant', false)]);

    expect(await useCase.execute('nov', user)).toEqual([]);
    expect(repo.fetchSeparatedMovements).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown or another user’s budget, reading nothing else', async () => {
    const { useCase, repo } = setup([side('chantier', 'Chantier', true)]);
    repo.validateBudgetExists.mockImplementation(async () => {
      throw new BusinessException(ERROR_DEFINITIONS.BUDGET_NOT_FOUND, {
        id: 'x',
      });
    });

    const error = await useCase.execute('x', user).catch((e: unknown) => e);

    expect((error as BusinessException).getStatus()).toBe(404);
    expect(repo.fetchSeparatedMovements).not.toHaveBeenCalled();
  });
});
