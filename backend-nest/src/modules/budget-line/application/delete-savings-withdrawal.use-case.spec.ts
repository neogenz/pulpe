import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { DeleteSavingsWithdrawalUseCase } from './delete-savings-withdrawal.use-case';
import type { BudgetLine } from '../domain/budget-line.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const GROUP_ID = 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

const makeLine = (
  overrides: Partial<BudgetLine> & Pick<BudgetLine, 'id' | 'budgetId' | 'kind'>,
) =>
  aBudgetLine({
    savingsWithdrawalGroupId: GROUP_ID,
    name: 'Mon épargne',
    amount: 280,
    ...overrides,
  });

const incomeLine = makeLine({
  id: 'line-income',
  budgetId: 'budget-july',
  kind: 'income',
});
const savingLine = makeLine({
  id: 'line-saving',
  budgetId: 'budget-august',
  kind: 'saving',
});

function build() {
  const mockRepo = {
    findBySavingsWithdrawalGroupId: mock().mockResolvedValue([
      incomeLine,
      savingLine,
    ]),
    deleteSavingsWithdrawalGroup: mock().mockResolvedValue(undefined),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new DeleteSavingsWithdrawalUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockBudget, useCase };
}

describe('DeleteSavingsWithdrawalUseCase', () => {
  it('should delete both lines and recalculate both budgets for scope pair', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    await useCase.execute(GROUP_ID, 'pair', mockUser);

    expect(mockRepo.deleteSavingsWithdrawalGroup).toHaveBeenCalledWith(
      GROUP_ID,
      'pair',
    );
    expect(mockBudget.recalculate.mock.calls).toEqual([
      [['budget-july', 'budget-august']],
    ]);
  });

  it('should delete only the saving and recalculate only its budget for scope repayment', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    await useCase.execute(GROUP_ID, 'repayment', mockUser);

    expect(mockRepo.deleteSavingsWithdrawalGroup).toHaveBeenCalledWith(
      GROUP_ID,
      'repayment',
    );
    expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).toHaveBeenCalledWith(['budget-august']);
  });

  it('should throw 404 without deleting when the group is unknown or not owned', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.findBySavingsWithdrawalGroupId.mockResolvedValue([]);

    await expect(
      useCase.execute(GROUP_ID, 'pair', mockUser),
    ).rejects.toMatchObject({ code: 'ERR_SAVINGS_WITHDRAWAL_GROUP_NOT_FOUND' });
    expect(mockRepo.deleteSavingsWithdrawalGroup).not.toHaveBeenCalled();
  });

  it('should succeed idempotently for scope repayment when the saving is already gone', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.findBySavingsWithdrawalGroupId.mockResolvedValue([incomeLine]);

    await useCase.execute(GROUP_ID, 'repayment', mockUser);

    expect(mockRepo.deleteSavingsWithdrawalGroup).toHaveBeenCalledWith(
      GROUP_ID,
      'repayment',
    );
    expect(mockBudget.recalculate).toHaveBeenCalledWith([]);
  });

  it('should expose a partial failure when recalculation fails after the delete committed', async () => {
    const { mockBudget, useCase } = build();
    mockBudget.recalculate.mockRejectedValue(new Error('recalc boom'));

    await expect(
      useCase.execute(GROUP_ID, 'pair', mockUser),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_WITHDRAWAL_RECALCULATION_FAILED',
      loggingContext: { partialFailure: true },
    });
  });
});
