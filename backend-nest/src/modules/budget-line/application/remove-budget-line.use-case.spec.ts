import { describe, it, expect, mock } from 'bun:test';
import { RemoveBudgetLineUseCase } from './remove-budget-line.use-case';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';

const mockUser = createMockAuthenticatedUser();

function build() {
  const callOrder: string[] = [];
  const mockRepo = {
    fetchBudgetIdForLine: mock().mockImplementation(async () => {
      callOrder.push('fetchBudgetIdForLine');
      return 'budget-1';
    }),
    delete: mock().mockImplementation(async () => {
      callOrder.push('delete');
    }),
  };
  const mockBudget = {
    recalculate: mock().mockImplementation(async () => {
      callOrder.push('recalculate');
    }),
  };
  const useCase = new RemoveBudgetLineUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { callOrder, mockRepo, mockBudget, useCase };
}

describe('RemoveBudgetLineUseCase', () => {
  it('should delete, then recalculate in that order', async () => {
    const { callOrder, mockBudget, useCase } = build();

    await useCase.execute('line-1', mockUser);

    expect(callOrder).toEqual([
      'fetchBudgetIdForLine',
      'delete',
      'recalculate',
    ]);
    expect(mockBudget.recalculate).toHaveBeenCalledWith(['budget-1']);
  });

  it('should skip recalculate when budgetId is null (genuine not-found)', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.fetchBudgetIdForLine.mockResolvedValueOnce(null);

    await useCase.execute('missing', mockUser);

    expect(mockRepo.delete).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should propagate fetch error without deleting', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    const fetchError = new BusinessException(
      {
        code: 'ERR_BUDGET_LINE_FETCH_FAILED',
        message: () => 'fetch failed',
        httpStatus: 500,
      },
      {},
    );
    mockRepo.fetchBudgetIdForLine.mockRejectedValueOnce(fetchError);

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_FETCH_FAILED',
    });
    expect(mockRepo.delete).not.toHaveBeenCalled();
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should propagate delete error without recalculating', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.delete.mockRejectedValueOnce(
      new BusinessException(
        {
          code: 'ERR_BUDGET_LINE_NOT_FOUND',
          message: () => 'not found',
          httpStatus: 404,
        },
        {},
      ),
    );

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_NOT_FOUND',
    });
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should wrap recalculate failure in BUDGET_LINE_DELETE_FAILED with cause + critical severity', async () => {
    const { mockRepo, mockBudget, useCase } = build();

    const recalcError = new Error('recalc DB error');
    mockBudget.recalculate.mockRejectedValueOnce(recalcError);

    await expect(useCase.execute('line-1', mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_DELETE_FAILED',
      cause: recalcError,
      loggingContext: {
        severity: 'critical',
        partialFailure: true,
        budgetId: 'budget-1',
        operation: 'budgetLine.remove.recalcAfterDelete',
      },
    });

    expect(mockRepo.delete).toHaveBeenCalledTimes(1);
  });
});
