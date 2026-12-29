import { describe, it, expect, mock } from 'bun:test';
import { CreateBudgetUseCase } from './create-budget.use-case';
import type { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import type { BudgetCreate } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudget } from '@/test/builders';

const mockUser = createMockAuthenticatedUser({ id: 'user-1' });

const mockBudget = aBudget({ month: 6, description: 'Test' });

function build() {
  const mockRepo = {
    createBudgetsFromTemplate: mock().mockResolvedValue([mockBudget]),
  };
  const mockBudgetRecalc = {
    recalculate: mock().mockResolvedValue([
      { budgetId: 'budget-1', endingBalance: 400 },
    ]),
  };
  const useCase = new CreateBudgetUseCase(
    mockRepo as unknown as SupabaseBudgetRepository,
    mockBudgetRecalc as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockBudgetRecalc, useCase };
}

describe('CreateBudgetUseCase', () => {
  const dto: BudgetCreate = {
    templateId: '11111111-1111-1111-1111-111111111111',
    month: 6,
    year: 2026,
    description: 'Test',
  };

  it('creates the one month and answers it with the balance just stored', async () => {
    const { mockRepo, mockBudgetRecalc, useCase } = build();

    const budget = await useCase.execute(dto, mockUser);

    expect(budget).toEqual({ ...mockBudget, endingBalance: 400 });
    expect(mockRepo.createBudgetsFromTemplate.mock.calls).toEqual([
      [
        {
          userId: 'user-1',
          templateId: dto.templateId,
          periods: [{ month: 6, year: 2026, description: 'Test' }],
        },
      ],
    ]);
    expect(mockBudgetRecalc.recalculate.mock.calls).toEqual([[['budget-1']]]);
  });

  it('reports a recalculation that fails after the write', async () => {
    const { mockBudgetRecalc, useCase } = build();
    mockBudgetRecalc.recalculate.mockRejectedValueOnce(
      new Error('DB unreachable'),
    );

    await expect(useCase.execute(dto, mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_CREATE_FAILED',
    });
  });

  it.each([
    [
      '23505',
      'duplicate key',
      'ERR_BUDGET_ALREADY_EXISTS',
      { month: 6, year: 2026 },
    ],
    [
      'P0001',
      'Budget already exists for this period',
      'ERR_BUDGET_ALREADY_EXISTS',
      { month: 6, year: 2026 },
    ],
    [
      '23503',
      'foreign key',
      'ERR_TEMPLATE_NOT_FOUND',
      { id: '11111111-1111-1111-1111-111111111111' },
    ],
    [
      'P0001',
      'Template not found or access denied',
      'ERR_TEMPLATE_NOT_FOUND',
      { id: '11111111-1111-1111-1111-111111111111' },
    ],
    ['P0001', 'another refusal', 'ERR_BUDGET_CREATE_FAILED', undefined],
  ])(
    'translates the refusal %s "%s" to %s and keeps it as the cause',
    async (code, message, expected, details) => {
      const { mockRepo, useCase } = build();

      const refusal = { code, message };
      mockRepo.createBudgetsFromTemplate.mockRejectedValueOnce(refusal);

      await expect(useCase.execute(dto, mockUser)).rejects.toMatchObject({
        code: expected,
        loggingContext: {
          operation: 'budget.create',
          templateId: dto.templateId,
        },
        details,
        cause: refusal,
      });
    },
  );

  it('should refuse a month more than 2 years ahead before writing', async () => {
    const { mockRepo, useCase } = build();

    const now = new Date();
    const tooFar = new Date(now.getFullYear() + 2, now.getMonth() + 1);

    await expect(
      useCase.execute(
        { ...dto, month: tooFar.getMonth() + 1, year: tooFar.getFullYear() },
        mockUser,
      ),
    ).rejects.toMatchObject({
      code: 'ERR_VALIDATION_FAILED',
      details: {
        reason: 'Budget date cannot be more than 2 years in the future',
      },
    });
    expect(mockRepo.createBudgetsFromTemplate).not.toHaveBeenCalled();
  });
});
