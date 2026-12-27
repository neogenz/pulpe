import { describe, it, expect, mock } from 'bun:test';
import { ResetBudgetLineFromTemplateUseCase } from './reset-budget-line-from-template.use-case';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { TemplateLine } from '@modules/budget-template/domain/budget-template.entity';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const mockEntity = aBudgetLine({
  id: '123e4567-e89b-12d3-a456-426614174000',
  budgetId: '123e4567-e89b-12d3-a456-426614174001',
  templateLineId: '123e4567-e89b-12d3-a456-426614174002',
  name: 'Loyer ajusté',
  amount: 1500,
  recurrence: 'fixed',
  isManuallyAdjusted: true,
});

const mockTemplateLine: TemplateLine = {
  id: '123e4567-e89b-12d3-a456-426614174002',
  templateId: '123e4567-e89b-12d3-a456-426614174003',
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  tagIds: [],
  name: 'Loyer',
  amount: 1200,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

const mockUser = createMockAuthenticatedUser();

function build() {
  const mockRepo = {
    findById: mock().mockResolvedValue(mockEntity),
    update: mock().mockResolvedValue(mockEntity),
  };
  const mockTemplateRepo = {
    findLineById: mock().mockResolvedValue(mockTemplateLine),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const useCase = new ResetBudgetLineFromTemplateUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockTemplateRepo as unknown as SupabaseBudgetTemplateRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    createMockPinoLogger(),
  );
  return { mockRepo, mockTemplateRepo, mockBudget, useCase };
}

describe('ResetBudgetLineFromTemplateUseCase', () => {
  it('should reset the line and trigger recalculation', async () => {
    const { mockRepo, mockTemplateRepo, mockBudget, useCase } = build();

    const result = await useCase.execute(mockEntity.id, mockUser);

    expect(result).toEqual(mockEntity);
    expect(mockTemplateRepo.findLineById).toHaveBeenCalledWith(
      mockTemplateLine.id,
    );
    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockRepo.update).toHaveBeenCalledWith(
      mockEntity.id,
      expect.objectContaining({ savingsGoalId: null }),
    );
    expect(mockBudget.recalculate).toHaveBeenCalledWith([mockEntity.budgetId]);
  });

  it('should restore the asset link of the template line', async () => {
    const { mockRepo, mockTemplateRepo, useCase } = build();

    const assetId = '8a0f6c80-1234-4e5f-89ab-444444444444';
    mockTemplateRepo.findLineById.mockResolvedValueOnce({
      ...mockTemplateLine,
      assetId,
    });

    await useCase.execute(mockEntity.id, mockUser);

    expect(mockRepo.update).toHaveBeenCalledWith(
      mockEntity.id,
      expect.objectContaining({ assetId }),
    );
  });

  it('takes back the account of its template line (CA31)', async () => {
    const { mockRepo, mockTemplateRepo, useCase } = build();

    const compteCourantId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    mockTemplateRepo.findLineById.mockResolvedValueOnce({
      ...mockTemplateLine,
      accountId: compteCourantId,
    });

    await useCase.execute(mockEntity.id, mockUser);

    expect(mockRepo.update).toHaveBeenCalledWith(
      mockEntity.id,
      expect.objectContaining({ accountId: compteCourantId }),
    );
  });

  it('should reject when the line has no associated template (no mutation)', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.findById.mockResolvedValueOnce({
      ...mockEntity,
      templateLineId: null,
    });

    await expect(
      useCase.execute(mockEntity.id, mockUser),
    ).rejects.toMatchObject({ code: 'ERR_BUDGET_LINE_VALIDATION_FAILED' });
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should fail when recalculate rejects', async () => {
    const { mockBudget, useCase } = build();
    mockBudget.recalculate.mockRejectedValueOnce(new Error('recalc failed'));

    await expect(useCase.execute(mockEntity.id, mockUser)).rejects.toThrow(
      'recalc failed',
    );
  });
});
