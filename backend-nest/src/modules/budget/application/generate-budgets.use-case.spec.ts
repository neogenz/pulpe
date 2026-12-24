import { getLoggerToken } from 'nestjs-pino';
import { beforeEach, describe, expect, it, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import type { Budget } from '../domain/budget.entity';
import { GenerateBudgetsUseCase } from './generate-budgets.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'user@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const budgets: Budget[] = [
  {
    id: 'budget-1',
    userId: user.id,
    templateId: 'template-1',
    month: 12,
    year: 2026,
    description: 'Budget 12/2026',
    endingBalance: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'budget-2',
    userId: user.id,
    templateId: 'template-1',
    month: 1,
    year: 2027,
    description: 'Budget 1/2027',
    endingBalance: null,
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  },
];

describe('GenerateBudgetsUseCase', () => {
  let useCase: GenerateBudgetsUseCase;
  let repo: {
    generateBudgetsFromTemplateAtomically: ReturnType<typeof jest.fn>;
    fetchBudgetById: ReturnType<typeof jest.fn>;
    deleteBudgetsByIds: ReturnType<typeof jest.fn>;
  };
  let recalculate: ReturnType<typeof jest.fn>;
  let warn: ReturnType<typeof jest.fn>;

  beforeEach(async () => {
    repo = {
      generateBudgetsFromTemplateAtomically: jest.fn().mockResolvedValue({
        createdBudgetIds: ['budget-1', 'budget-2'],
        skippedMonths: [{ month: 2, year: 2027 }],
      }),
      fetchBudgetById: jest
        .fn()
        .mockImplementation((id: string) =>
          Promise.resolve(budgets.find((budget) => budget.id === id)),
        ),
      deleteBudgetsByIds: jest.fn().mockResolvedValue(true),
    };
    recalculate = jest.fn().mockResolvedValue(undefined);
    warn = jest.fn();

    const module = await Test.createTestingModule({
      providers: [
        GenerateBudgetsUseCase,
        { provide: SupabaseBudgetRepository, useValue: repo },
        {
          provide: RecalculateBudgetBalancesUseCase,
          useValue: { recalculate },
        },
        {
          provide: getLoggerToken(GenerateBudgetsUseCase.name),
          useValue: { info: () => {}, warn },
        },
      ],
    }).compile();
    useCase = module.get(GenerateBudgetsUseCase);
  });

  it('generates once, recalculates every created budget and returns created and skipped periods', async () => {
    const result = await useCase.execute(
      {
        templateId: '11111111-1111-4111-8111-111111111111',
        startMonth: 12,
        startYear: 2026,
        count: 3,
      },
      user,
    );

    expect(repo.generateBudgetsFromTemplateAtomically).toHaveBeenCalledWith({
      userId: user.id,
      templateId: '11111111-1111-4111-8111-111111111111',
      startMonth: 12,
      startYear: 2026,
      count: 3,
    });
    expect(recalculate.mock.calls).toEqual([['budget-1'], ['budget-2']]);
    expect(result).toEqual({
      budgets,
      skippedMonths: [{ month: 2, year: 2027 }],
    });
  });

  it('deletes the whole created batch when an encrypted recalculation fails', async () => {
    const recalculationError = new Error('decrypt failed');
    recalculate
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(recalculationError);

    let caught: unknown;
    try {
      await useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      'ERR_BUDGET_GENERATE_FAILED',
    );
    expect((caught as BusinessException).cause).toBe(recalculationError);
    expect(repo.deleteBudgetsByIds).toHaveBeenCalledWith([
      'budget-1',
      'budget-2',
    ]);
    expect(repo.fetchBudgetById).not.toHaveBeenCalled();
  });

  it('deletes committed budgets when the RPC response fails validation', async () => {
    const validationError = new BusinessException(
      ERROR_DEFINITIONS.BUDGET_GENERATE_FAILED,
      undefined,
      { createdBudgetIds: ['budget-1', 'budget-2'] },
    );
    repo.generateBudgetsFromTemplateAtomically.mockRejectedValueOnce(
      validationError,
    );

    await expect(
      useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      ),
    ).rejects.toMatchObject({ cause: validationError });

    expect(repo.deleteBudgetsByIds).toHaveBeenCalledWith([
      'budget-1',
      'budget-2',
    ]);
  });

  it('rolls back only once every recalculation has settled', async () => {
    const calls: string[] = [];
    recalculate
      .mockRejectedValueOnce(new Error('decrypt failed'))
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        calls.push('slow recalculation');
      });
    repo.deleteBudgetsByIds.mockImplementationOnce(async () => {
      calls.push('rollback');
      return true;
    });

    await expect(
      useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      ),
    ).rejects.toBeInstanceOf(BusinessException);

    expect(calls).toEqual(['slow recalculation', 'rollback']);
  });

  it('reports every created budget as orphaned when rollback fails', async () => {
    const recalculationError = new Error('decrypt failed');
    const rollbackError = new Error('database unavailable');
    recalculate.mockRejectedValueOnce(recalculationError);
    repo.deleteBudgetsByIds.mockRejectedValueOnce(rollbackError);

    let caught: unknown;
    try {
      await useCase.execute(
        {
          templateId: '11111111-1111-4111-8111-111111111111',
          startMonth: 12,
          startYear: 2026,
          count: 2,
        },
        user,
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).cause).toBe(recalculationError);
    expect((caught as BusinessException).details).toBeUndefined();
    expect((caught as BusinessException).loggingContext).toMatchObject({
      orphanedBudgetIds: ['budget-1', 'budget-2'],
    });
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        err: rollbackError,
        originalErrMessage: 'decrypt failed',
      }),
      'Rollback of created budgets failed; budgets remain orphaned',
    );
  });
});
