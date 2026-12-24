import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { Buffer } from 'node:buffer';
import { UpdateBudgetLineUseCase } from './update-budget-line.use-case';
import { BUDGET_LINE_REPOSITORY } from '../domain/ports/budget-line-repository.port';
import { USER_REPOSITORY } from '@modules/user/domain/ports/user-repository.port';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import { BUDGET_RECALCULATION_PORT } from '@modules/budget/domain/ports/budget-recalculation.port';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetLine } from '../domain/budget-line.entity';
import type { BudgetLineUpdate } from 'pulpe-shared';

const mockEntity: BudgetLine = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  budgetId: '123e4567-e89b-12d3-a456-426614174001',
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  tagIds: [],
  spreadGroupId: null,
  savingsWithdrawalGroupId: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
  name: 'Loyer',
  amount: 1200,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
  checkedAt: null,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const ACCOUNTS: {
  id: string;
  direction: 'own' | 'owe';
  archivedAt: string | null;
  separatedFromBudget: boolean;
}[] = [
  '8a0f6c80-1234-4e5f-89ab-555555555555',
  '8a0f6c80-1234-4e5f-89ab-777777777777',
].map((id) => ({
  id,
  direction: 'own' as const,
  archivedAt: null,
  separatedFromBudget: id.endsWith('7'),
}));
const ARCHIVED_ID = '8a0f6c80-1234-4e5f-89ab-888888888888';
ACCOUNTS.push({
  id: '8a0f6c80-1234-4e5f-89ab-444444444444',
  direction: 'owe',
  archivedAt: null,
  separatedFromBudget: false,
});
ACCOUNTS.push({
  id: ARCHIVED_ID,
  direction: 'own',
  archivedAt: '2026-10-01T00:00:00.000Z',
  separatedFromBudget: false,
});

describe('UpdateBudgetLineUseCase', () => {
  let useCase: UpdateBudgetLineUseCase;
  let mockRepo: {
    findById: ReturnType<typeof jest.fn>;
    update: ReturnType<typeof jest.fn>;
  };
  let mockCache: { invalidateForUser: ReturnType<typeof jest.fn> };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };
  let mockBudget: { recalculate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      findById: jest.fn().mockResolvedValue(mockEntity),
      update: jest.fn().mockResolvedValue(mockEntity),
    };
    mockCache = { invalidateForUser: jest.fn().mockResolvedValue(undefined) };
    mockCurrency = {
      overrideExchangeRate: jest.fn().mockImplementation((dto) => dto),
    };
    mockBudget = { recalculate: jest.fn().mockResolvedValue(undefined) };

    const module = await Test.createTestingModule({
      providers: [
        UpdateBudgetLineUseCase,
        { provide: BUDGET_LINE_REPOSITORY, useValue: mockRepo },
        { provide: CacheService, useValue: mockCache },
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: BUDGET_RECALCULATION_PORT, useValue: mockBudget },
        {
          provide: USER_REPOSITORY,
          useValue: { findSideAccounts: async () => ACCOUNTS },
        },
        {
          provide: getLoggerToken(UpdateBudgetLineUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(UpdateBudgetLineUseCase);
  });

  it('should update a budget line and trigger recalculation', async () => {
    const dto: BudgetLineUpdate = { id: mockEntity.id, amount: 1500 };

    const result = await useCase.execute(mockEntity.id, dto, mockUser);

    expect(result).toEqual(mockEntity);
    expect(mockRepo.update).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).toHaveBeenCalledWith(mockEntity.budgetId);
    expect(mockCache.invalidateForUser).toHaveBeenCalledWith(mockUser.id);
  });

  it('should override exchange rate before calling repo.update', async () => {
    const dto: BudgetLineUpdate = { id: mockEntity.id, amount: 1500 };
    const callOrder: string[] = [];
    mockCurrency.overrideExchangeRate.mockImplementationOnce(async (d) => {
      callOrder.push('currency');
      return d;
    });
    mockRepo.update.mockImplementationOnce(async () => {
      callOrder.push('repo');
      return mockEntity;
    });

    await useCase.execute(mockEntity.id, dto, mockUser);

    expect(callOrder).toEqual(['currency', 'repo']);
  });

  it('should build a partial patch — only updated fields reach the repo', async () => {
    const dto: BudgetLineUpdate = {
      id: mockEntity.id,
      name: 'Loyer Q1',
      amount: 1400,
    };

    await useCase.execute(mockEntity.id, dto, mockUser);

    const patch = mockRepo.update.mock.calls[0][1];
    expect(patch).toEqual({ name: 'Loyer Q1', amount: 1400 });
    expect(patch).not.toHaveProperty('kind');
    expect(patch).not.toHaveProperty('recurrence');
  });

  it('should clear a link-only savings goal patch when the current line is not saving', async () => {
    const dto: BudgetLineUpdate = {
      id: mockEntity.id,
      savingsGoalId: '8a0f6c80-1234-4e5f-89ab-333333333333',
    };

    await useCase.execute(mockEntity.id, dto, mockUser);

    expect(mockRepo.findById).toHaveBeenCalledWith(mockEntity.id);
    expect(mockRepo.update).toHaveBeenCalledWith(
      mockEntity.id,
      expect.objectContaining({ savingsGoalId: null }),
    );
  });

  it('should untag (savingsGoalId null) after validating the current line', async () => {
    const dto: BudgetLineUpdate = { id: mockEntity.id, savingsGoalId: null };

    await useCase.execute(mockEntity.id, dto, mockUser);

    expect(mockRepo.findById).toHaveBeenCalledWith(mockEntity.id);
    expect(mockRepo.update).toHaveBeenCalledWith(
      mockEntity.id,
      expect.objectContaining({ savingsGoalId: null }),
    );
  });

  it('should reject a negative amount via invariants (no repo call)', async () => {
    const dto: BudgetLineUpdate = { id: mockEntity.id, amount: -50 };

    await expect(useCase.execute(mockEntity.id, dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
    expect(mockRepo.update).not.toHaveBeenCalled();
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('should reject an empty name via invariants (no repo call)', async () => {
    const dto: BudgetLineUpdate = { id: mockEntity.id, name: '   ' };

    await expect(useCase.execute(mockEntity.id, dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it.each([
    ['kind', { kind: 'expense' }],
    ['recurrence', { recurrence: 'fixed' }],
  ])(
    'should reject a planned withdrawal structural %s change',
    async (_label, changes) => {
      mockRepo.findById.mockResolvedValueOnce({
        ...mockEntity,
        kind: 'income',
        recurrence: 'one_off',
        sourceSavingsGoalId: 'goal-1',
      });

      await expect(
        useCase.execute(
          mockEntity.id,
          { id: mockEntity.id, ...changes } as BudgetLineUpdate,
          mockUser,
        ),
      ).rejects.toThrow(BusinessException);

      expect(mockRepo.update).not.toHaveBeenCalled();
    },
  );

  it('should allow planned withdrawal metadata changes', async () => {
    const plannedWithdrawal = {
      ...mockEntity,
      kind: 'income' as const,
      recurrence: 'one_off' as const,
      sourceSavingsGoalId: 'goal-1',
    };
    mockRepo.findById.mockResolvedValueOnce(plannedWithdrawal);
    mockRepo.update.mockResolvedValueOnce({
      ...plannedWithdrawal,
      name: 'Retrait vacances',
    });

    await useCase.execute(
      mockEntity.id,
      { id: mockEntity.id, name: 'Retrait vacances' },
      mockUser,
    );

    expect(mockRepo.update).toHaveBeenCalledWith(mockEntity.id, {
      name: 'Retrait vacances',
    });
  });

  describe('asset link', () => {
    const ownId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const patchSentToRepo = () => mockRepo.update.mock.calls[0][1];

    it('keeps the link when the patch has no assetId and no new kind', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, name: 'Loyer Q1' },
        mockUser,
      );

      expect(patchSentToRepo()).not.toHaveProperty('assetId');
    });

    it('keeps the link when the line current kind is sent again', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, kind: 'expense' },
        mockUser,
      );

      expect(patchSentToRepo()).not.toHaveProperty('assetId');
    });

    it('clears the link on a kind change without a new asset', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, kind: 'income' },
        mockUser,
      );

      expect(patchSentToRepo().assetId).toBeNull();
    });

    it('writes the new asset, with or without a kind change', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, kind: 'income', assetId: ownId },
        mockUser,
      );

      expect(patchSentToRepo().assetId).toBe(ownId);
    });

    it('unlinks on an explicit null', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, assetId: null },
        mockUser,
      );

      expect(patchSentToRepo().assetId).toBeNull();
    });
  });

  describe('account (PUL-378)', () => {
    const compteCourantId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const patchSentToRepo = () => mockRepo.update.mock.calls[0][1];

    it('CA26: an update without the account keeps it, without tags', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, amount: 1500 },
        mockUser,
      );

      expect(patchSentToRepo()).not.toHaveProperty('accountId');
    });

    it('CA26: an update without the account keeps it, with tags', async () => {
      await useCase.execute(
        mockEntity.id,
        {
          id: mockEntity.id,
          amount: 1500,
          tagIds: ['8a0f6c80-1234-4e5f-89ab-666666666666'],
        },
        mockUser,
      );

      expect(patchSentToRepo()).not.toHaveProperty('accountId');
    });

    it('writes the account and keeps it across a kind change', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, kind: 'income', accountId: compteCourantId },
        mockUser,
      );

      expect(patchSentToRepo().accountId).toBe(compteCourantId);
    });

    // PUL-388: only a choice being set or changed is checked against the list.
    it('accepts a separated account', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, accountId: ACCOUNTS[1].id },
        mockUser,
      );

      expect(patchSentToRepo().accountId).toBe(ACCOUNTS[1].id);
    });

    it('refuses an archived account being set', async () => {
      await expect(
        useCase.execute(
          mockEntity.id,
          { id: mockEntity.id, accountId: ARCHIVED_ID },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('keeps an archived account the line already holds', async () => {
      mockRepo.findById.mockResolvedValue({
        ...mockEntity,
        accountId: ARCHIVED_ID,
      });

      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, accountId: ARCHIVED_ID },
        mockUser,
      );

      expect(patchSentToRepo().accountId).toBe(ARCHIVED_ID);
    });

    it('accepts null to clear the account of an archived one', async () => {
      mockRepo.findById.mockResolvedValue({
        ...mockEntity,
        accountId: ARCHIVED_ID,
      });

      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, accountId: null },
        mockUser,
      );

      expect(patchSentToRepo().accountId).toBeNull();
    });

    it('a kind change without the account leaves it untouched', async () => {
      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, kind: 'income' },
        mockUser,
      );

      expect(patchSentToRepo()).not.toHaveProperty('accountId');
    });
  });

  it('should propagate repo.update errors without recalculation', async () => {
    const repoError = new Error('row not found');
    mockRepo.update.mockRejectedValueOnce(repoError);

    await expect(
      useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, amount: 1500 },
        mockUser,
      ),
    ).rejects.toThrow(repoError);
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
    expect(mockCache.invalidateForUser).not.toHaveBeenCalled();
  });

  it('should call recalculate AFTER repo.update succeeds', async () => {
    const callOrder: string[] = [];
    mockRepo.update.mockImplementationOnce(async () => {
      callOrder.push('repo');
      return mockEntity;
    });
    mockBudget.recalculate.mockImplementationOnce(async () => {
      callOrder.push('recalculate');
    });

    await useCase.execute(
      mockEntity.id,
      { id: mockEntity.id, amount: 1500 },
      mockUser,
    );

    expect(callOrder).toEqual(['repo', 'recalculate']);
  });

  it('should invalidate cache even when recalculate rejects', async () => {
    mockBudget.recalculate.mockRejectedValueOnce(new Error('recalc failed'));

    await expect(
      useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, amount: 1500 },
        mockUser,
      ),
    ).rejects.toThrow('recalc failed');

    expect(mockCache.invalidateForUser).toHaveBeenCalledWith(mockUser.id);
  });

  describe('counterpart (PUL-392)', () => {
    const livretId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const chantierId = '8a0f6c80-1234-4e5f-89ab-777777777777';
    const stored = {
      ...mockEntity,
      kind: 'expense' as const,
      assetId: livretId,
    };

    it('refuses a counterpart the list does not offer and writes nothing', async () => {
      await expect(
        useCase.execute(
          mockEntity.id,
          { id: mockEntity.id, assetId: livretId },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });

    it('keeps a stored choice the list no longer offers, with the same triple', async () => {
      mockRepo.findById.mockResolvedValue(stored);

      await useCase.execute(
        mockEntity.id,
        { id: mockEntity.id, amount: 1500, assetId: livretId },
        mockUser,
      );

      expect(mockRepo.update).toHaveBeenCalled();
    });

    it('refuses the same counterpart once the « Compte » changes', async () => {
      mockRepo.findById.mockResolvedValue({
        ...stored,
        kind: 'saving',
        accountId: null,
      });

      await expect(
        useCase.execute(
          mockEntity.id,
          { id: mockEntity.id, accountId: chantierId },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.update).not.toHaveBeenCalled();
    });
  });
});
