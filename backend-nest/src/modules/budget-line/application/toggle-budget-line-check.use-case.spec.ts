import { describe, it, expect, mock } from 'bun:test';
import { ToggleBudgetLineCheckUseCase } from './toggle-budget-line-check.use-case';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { BudgetLineAccess } from '../domain/budget-line.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const mockEntity = aBudgetLine({
  name: 'Loyer',
  amount: 1200,
  recurrence: 'fixed',
  checkedAt: '2026-01-01T00:00:00.000Z',
});

const ORDINARY_LINE_ACCESS: BudgetLineAccess = {
  sourceSavingsGoalId: null,
  checkedAt: mockEntity.checkedAt,
};

const mockUser = createMockAuthenticatedUser();

function build() {
  const callOrder: string[] = [];
  const mockRepo = {
    validateAccess: mock().mockImplementation(async () => {
      callOrder.push('validateAccess');
      return ORDINARY_LINE_ACCESS;
    }),
    toggleCheckRpc: mock().mockImplementation(async () => {
      callOrder.push('toggleCheckRpc');
      return mockEntity;
    }),
  };
  const useCase = new ToggleBudgetLineCheckUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    createMockPinoLogger(),
  );
  return { callOrder, mockRepo, useCase };
}

describe('ToggleBudgetLineCheckUseCase', () => {
  it('should validate access before toggling the budget line via rpc', async () => {
    const { callOrder, mockRepo, useCase } = build();

    const result = await useCase.execute('line-1', mockUser);

    expect(result).toEqual(mockEntity);
    expect(mockRepo.validateAccess).toHaveBeenCalledWith('line-1', mockUser.id);
    expect(callOrder).toEqual(['validateAccess', 'toggleCheckRpc']);
  });

  it('should not call rpc when access validation fails', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.validateAccess.mockRejectedValueOnce(new Error('Access denied'));

    await expect(useCase.execute('line-1', mockUser)).rejects.toThrow(
      'Access denied',
    );

    expect(mockRepo.toggleCheckRpc).not.toHaveBeenCalled();
  });

  // Cocher un retrait planifié dirait « l'argent est sorti » sans qu'aucune
  // écriture ne l'ait retiré du pot : le solde confirmé resterait entier et le
  // revenu serait compté alors qu'aucun réel n'existe.
  it('should refuse to check a planned withdrawal, which is realized by its transaction', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.validateAccess.mockResolvedValueOnce({
      sourceSavingsGoalId: 'goal-1',
      checkedAt: null,
    });

    await expect(useCase.execute('line-1', mockUser)).rejects.toThrow(
      /not by checking it/,
    );

    expect(mockRepo.toggleCheckRpc).not.toHaveBeenCalled();
  });

  // Seul le passage à pointé est fermé : dépointer une donnée historique
  // incohérente est le geste qui la répare.
  it('should still allow unchecking a planned withdrawal left checked', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.validateAccess.mockResolvedValueOnce({
      sourceSavingsGoalId: 'goal-1',
      checkedAt: '2026-08-01T00:00:00.000Z',
    });

    await useCase.execute('line-1', mockUser);

    expect(mockRepo.toggleCheckRpc).toHaveBeenCalledWith('line-1');
  });
});
