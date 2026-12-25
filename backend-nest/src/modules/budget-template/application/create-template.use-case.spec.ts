import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { describe, it, expect, mock } from 'bun:test';
import { CreateTemplateUseCase } from './create-template.use-case';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { BudgetTemplateCreate } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aTemplate } from '@/test/builders';

const mockTemplate = aTemplate({ name: 'Mois Standard', description: 'Test' });

const mockUser = createMockAuthenticatedUser({ id: 'user-1' });

const baseDto: BudgetTemplateCreate = {
  name: 'Mois Standard',
  description: 'Test',
  isDefault: false,
  lines: [],
};

function build() {
  const mockRepo = {
    countForUser: mock().mockResolvedValue(0),
    resetDefaultTemplates: mock().mockResolvedValue(undefined),
    createTemplateWithLines: mock().mockResolvedValue({
      template: mockTemplate,
      lines: [],
    }),
  };
  const mockUserRepo = {
    findSideAccounts: mock().mockResolvedValue([
      {
        id: '33333333-3333-4333-8333-333333333333',
        direction: 'owe',
        archivedAt: null,
        separatedFromBudget: false,
      },
      {
        id: '8a0f6c80-1234-4e5f-89ab-777777777777',
        direction: 'own',
        archivedAt: null,
        separatedFromBudget: true,
      },
      {
        id: '8a0f6c80-1234-4e5f-89ab-888888888888',
        direction: 'own',
        archivedAt: '2026-10-01T00:00:00.000Z',
        separatedFromBudget: false,
      },
    ]),
  };
  const mockCurrency = {
    overrideExchangeRate: mock().mockImplementation((dto) => dto),
  };
  const useCase = new CreateTemplateUseCase(
    mockRepo as unknown as SupabaseBudgetTemplateRepository,
    mockUserRepo as unknown as SupabaseUserRepository,
    mockCurrency as unknown as CurrencyService,
    createMockPinoLogger(),
  );
  return { mockRepo, mockCurrency, useCase };
}

describe('CreateTemplateUseCase', () => {
  describe('account of an inline line (PUL-388)', () => {
    const inlineLine = (accountId: string) => ({
      name: 'Carreleur',
      amount: 3000,
      kind: 'expense' as const,
      recurrence: 'fixed' as const,
      description: '',
      accountId,
    });

    it('accepts a separated account', async () => {
      const { mockRepo, useCase } = build();

      const accountId = '8a0f6c80-1234-4e5f-89ab-777777777777';

      await useCase.execute(
        { ...baseDto, lines: [inlineLine(accountId)] },
        mockUser,
      );

      expect(mockRepo.createTemplateWithLines).toHaveBeenCalledWith(
        expect.objectContaining({
          lines: [expect.objectContaining({ accountId })],
        }),
      );
    });

    it('refuses an archived account and writes nothing', async () => {
      const { mockRepo, useCase } = build();

      await expect(
        useCase.execute(
          {
            ...baseDto,
            lines: [inlineLine('8a0f6c80-1234-4e5f-89ab-888888888888')],
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.createTemplateWithLines).not.toHaveBeenCalled();
    });
  });

  it('should create a template', async () => {
    const { mockRepo, useCase } = build();

    const result = await useCase.execute(baseDto, mockUser);

    expect(result.template.id).toBe('template-1');
    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledTimes(1);
  });

  it('should forward tags together with a savings goal on inline lines', async () => {
    const { mockRepo, useCase } = build();

    const savingsGoalId = '11111111-1111-4111-8111-111111111111';
    const tagId = '22222222-2222-4222-8222-222222222222';

    await useCase.execute(
      {
        ...baseDto,
        lines: [
          {
            name: 'Projet maison',
            amount: 250,
            kind: 'saving',
            recurrence: 'fixed',
            description: '',
            savingsGoalId,
            tagIds: [tagId],
          },
        ],
      },
      mockUser,
    );

    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [
          expect.objectContaining({
            savingsGoalId,
            tagIds: [tagId],
          }),
        ],
      }),
    );
  });

  it('should forward the asset link on inline lines', async () => {
    const { mockRepo, useCase } = build();

    const assetId = '33333333-3333-4333-8333-333333333333';

    await useCase.execute(
      {
        ...baseDto,
        lines: [
          {
            name: 'Prêt auto',
            amount: 300,
            kind: 'expense',
            recurrence: 'fixed',
            description: '',
            assetId,
          },
        ],
      },
      mockUser,
    );

    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [expect.objectContaining({ assetId })],
      }),
    );
  });

  it('keeps the current default when the user already has every template allowed', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.countForUser.mockResolvedValueOnce(5);

    await expect(
      useCase.execute({ ...baseDto, isDefault: true }, mockUser),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED.code,
    });
    expect(mockRepo.resetDefaultTemplates).not.toHaveBeenCalled();
    expect(mockRepo.createTemplateWithLines).not.toHaveBeenCalled();
  });

  it('should reset default templates when isDefault is true', async () => {
    const { mockRepo, useCase } = build();
    mockRepo.countForUser.mockResolvedValueOnce(0);

    await useCase.execute({ ...baseDto, isDefault: true }, mockUser);

    expect(mockRepo.resetDefaultTemplates).toHaveBeenCalledWith('user-1', null);
    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledTimes(1);
  });

  it('keeps the current default when a line of the new default is refused', async () => {
    const { mockRepo, useCase } = build();

    await expect(
      useCase.execute(
        {
          ...baseDto,
          isDefault: true,
          lines: [
            {
              name: 'Carreleur',
              amount: 3000,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              accountId: '8a0f6c80-1234-4e5f-89ab-888888888888',
            },
          ],
        },
        mockUser,
      ),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(mockRepo.resetDefaultTemplates).not.toHaveBeenCalled();
  });

  it('keeps the current default when a rate cannot be fetched', async () => {
    const { mockRepo, mockCurrency, useCase } = build();
    mockCurrency.overrideExchangeRate.mockRejectedValueOnce(new Error('rate'));

    await expect(
      useCase.execute(
        {
          ...baseDto,
          isDefault: true,
          lines: [
            {
              name: 'Loyer',
              amount: 1,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
            },
          ],
        },
        mockUser,
      ),
    ).rejects.toThrow('rate');
    expect(mockRepo.resetDefaultTemplates).not.toHaveBeenCalled();
  });

  describe('counterpart of an inline line (PUL-392)', () => {
    const inlineLine = (assetId: string) => ({
      name: 'Courses',
      amount: 100,
      kind: 'expense' as const,
      recurrence: 'fixed' as const,
      description: '',
      assetId,
    });

    it('refuses a Dépense « Versée sur » an account of the budget and writes nothing', async () => {
      const { mockRepo, useCase } = build();

      await expect(
        useCase.execute(
          {
            ...baseDto,
            lines: [inlineLine('8a0f6c80-1234-4e5f-89ab-555555555555')],
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.createTemplateWithLines).not.toHaveBeenCalled();
    });

    it('accepts a Dépense « Versée sur » a separated account', async () => {
      const { mockRepo, useCase } = build();

      await useCase.execute(
        {
          ...baseDto,
          lines: [inlineLine('8a0f6c80-1234-4e5f-89ab-777777777777')],
        },
        mockUser,
      );

      expect(mockRepo.createTemplateWithLines).toHaveBeenCalled();
    });
  });
});
