import { getLoggerToken } from 'nestjs-pino';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { CreateTemplateUseCase } from './create-template.use-case';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { CurrencyService } from '@modules/currency/currency.service';
import { BusinessException } from '@common/exceptions/business.exception';
import { type BudgetTemplateCreate } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetTemplate } from '../domain/budget-template.entity';

const mockTemplate: BudgetTemplate = {
  id: 'template-1',
  userId: 'user-1',
  name: 'Mois Standard',
  description: 'Test',
  isDefault: false,
  createdAt: '2026-05-09T00:00:00Z',
  updatedAt: '2026-05-09T00:00:00Z',
};

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const baseDto: BudgetTemplateCreate = {
  name: 'Mois Standard',
  description: 'Test',
  isDefault: false,
  lines: [],
};

describe('CreateTemplateUseCase', () => {
  let useCase: CreateTemplateUseCase;
  let mockRepo: {
    countForUser: ReturnType<typeof jest.fn>;
    resetDefaultTemplates: ReturnType<typeof jest.fn>;
    createTemplateWithLines: ReturnType<typeof jest.fn>;
    findLinesByTemplateId: ReturnType<typeof jest.fn>;
    findSideAccounts: ReturnType<typeof jest.fn>;
  };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      countForUser: jest.fn().mockResolvedValue(0),
      resetDefaultTemplates: jest.fn().mockResolvedValue(undefined),
      createTemplateWithLines: jest.fn().mockResolvedValue(mockTemplate),
      findLinesByTemplateId: jest.fn().mockResolvedValue([]),
      findSideAccounts: jest.fn().mockResolvedValue([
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
    mockCurrency = {
      overrideExchangeRate: jest.fn().mockImplementation((dto) => dto),
    };

    const module = await Test.createTestingModule({
      providers: [
        CreateTemplateUseCase,
        { provide: SupabaseBudgetTemplateRepository, useValue: mockRepo },
        { provide: CurrencyService, useValue: mockCurrency },
        {
          provide: getLoggerToken(CreateTemplateUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(CreateTemplateUseCase);
  });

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

  it('should create a template when below the limit', async () => {
    mockRepo.countForUser.mockResolvedValueOnce(2);

    const result = await useCase.execute(baseDto, mockUser);

    expect(result.template.id).toBe('template-1');
    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledTimes(1);
  });

  it('should forward tags together with a savings goal on inline lines', async () => {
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

  it('should throw TEMPLATE_LIMIT_EXCEEDED when fast-path count is at the limit', async () => {
    mockRepo.countForUser.mockResolvedValueOnce(5);

    let caught: unknown;
    try {
      await useCase.execute(baseDto, mockUser);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED.code,
    );
    expect(mockRepo.createTemplateWithLines).not.toHaveBeenCalled();
  });

  it('should propagate TEMPLATE_LIMIT_EXCEEDED from the repository (DB trigger path)', async () => {
    // Simulates the TOCTOU race: count says 4 (below limit), but by the time
    // we INSERT, another request already pushed to the cap. The DB trigger
    // raises P0001 with TEMPLATE_LIMIT_EXCEEDED prefix; the repo translates
    // it to a BusinessException with the canonical error code.
    mockRepo.countForUser.mockResolvedValueOnce(4);
    mockRepo.createTemplateWithLines.mockRejectedValueOnce(
      new BusinessException(
        {
          code: ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED.code,
          message: () => 'Template limit of 5 exceeded',
          httpStatus: 400,
        },
        { limit: 5 },
      ),
    );

    let caught: unknown;
    try {
      await useCase.execute(baseDto, mockUser);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BusinessException);
    expect((caught as BusinessException).code).toBe(
      ERROR_DEFINITIONS.TEMPLATE_LIMIT_EXCEEDED.code,
    );
  });

  it('should reset default templates when isDefault is true', async () => {
    mockRepo.countForUser.mockResolvedValueOnce(0);

    await useCase.execute({ ...baseDto, isDefault: true }, mockUser);

    expect(mockRepo.resetDefaultTemplates).toHaveBeenCalledWith('user-1', null);
    expect(mockRepo.createTemplateWithLines).toHaveBeenCalledTimes(1);
  });

  it('keeps the current default when a line of the new default is refused', async () => {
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
