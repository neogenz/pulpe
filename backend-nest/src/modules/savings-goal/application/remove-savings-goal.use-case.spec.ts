import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { Buffer } from 'node:buffer';
import { RemoveSavingsGoalUseCase } from './remove-savings-goal.use-case';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

describe('RemoveSavingsGoalUseCase', () => {
  let useCase: RemoveSavingsGoalUseCase;
  let mockRepo: {
    delete: ReturnType<typeof jest.fn>;
    applyDeletion: ReturnType<typeof jest.fn>;
  };
  let budgetRecalculation: { recalculate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      delete: jest.fn().mockResolvedValue(undefined),
      applyDeletion: jest.fn().mockResolvedValue({
        touchedBudgetIds: ['budget-1', 'budget-2'],
      }),
    };
    budgetRecalculation = {
      recalculate: jest.fn().mockResolvedValue(undefined),
    };

    const module = await Test.createTestingModule({
      providers: [
        RemoveSavingsGoalUseCase,
        { provide: SupabaseSavingsGoalRepository, useValue: mockRepo },
        {
          provide: RecalculateBudgetBalancesUseCase,
          useValue: budgetRecalculation,
        },
        {
          provide: getLoggerToken(RemoveSavingsGoalUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(RemoveSavingsGoalUseCase);
  });

  it('deletes without a scope and recalculates nothing', async () => {
    await useCase.execute('goal-1', mockUser);

    expect(mockRepo.delete).toHaveBeenCalledWith('goal-1');
    expect(mockRepo.applyDeletion).not.toHaveBeenCalled();
    expect(budgetRecalculation.recalculate).not.toHaveBeenCalled();
  });

  it('recalculates nothing when the delete fails', async () => {
    const error = new Error('delete failed');
    mockRepo.delete.mockRejectedValueOnce(error);

    await expect(useCase.execute('goal-1', mockUser)).rejects.toThrow(error);

    expect(budgetRecalculation.recalculate).not.toHaveBeenCalled();
  });

  it('applies an explicit scope and recalculates the touched budgets', async () => {
    const command = {
      mode: 'goal_and_forecasts' as const,
      revision: { templateLines: [], budgetLines: [], transactions: [] },
    };

    await useCase.execute('goal-1', mockUser, command);

    expect(mockRepo.applyDeletion).toHaveBeenCalledWith('goal-1', command);
    expect(budgetRecalculation.recalculate.mock.calls).toEqual([
      ['budget-1'],
      ['budget-2'],
    ]);
  });

  it('maps a stale repository revision to the dedicated conflict', async () => {
    mockRepo.applyDeletion.mockRejectedValueOnce(
      new BusinessException(ERROR_DEFINITIONS.CONCURRENT_MODIFICATION),
    );

    await expect(
      useCase.execute('goal-1', mockUser, {
        mode: 'goal_only',
        revision: { templateLines: [], budgetLines: [], transactions: [] },
      }),
    ).rejects.toMatchObject({
      code: 'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED',
      status: 409,
      loggingContext: {
        operation: 'savingsGoal.remove',
        savingsGoalId: 'goal-1',
        userId: mockUser.id,
      },
    });
    expect(budgetRecalculation.recalculate).not.toHaveBeenCalled();
  });

  it('marks a recalculation failure as post-commit and non-retentable', async () => {
    const recalcError = new Error('recalc failed');
    budgetRecalculation.recalculate.mockRejectedValueOnce(recalcError);

    try {
      await useCase.execute('goal-1', mockUser, {
        mode: 'goal_forecasts_and_transactions',
        revision: { templateLines: [], budgetLines: [], transactions: [] },
      });
      throw new Error('expected to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      const businessError = error as BusinessException;
      expect(businessError.code).toBe(
        'ERR_SAVINGS_GOAL_DELETION_RECALCULATION_FAILED',
      );
      expect(businessError.cause).toBe(recalcError);
      expect(businessError.loggingContext.partialFailure).toBe(true);
      expect(businessError.loggingContext.affectedBudgetIds).toEqual([
        'budget-1',
        'budget-2',
      ]);
    }
  });
});
