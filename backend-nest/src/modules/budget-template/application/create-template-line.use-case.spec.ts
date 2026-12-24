import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { CreateTemplateLineUseCase } from './create-template-line.use-case';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { CurrencyService } from '@modules/currency/currency.service';
import type { TemplateLineCreateWithoutTemplateId } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TemplateLine } from '../domain/budget-template.entity';

const mockTemplateLine: TemplateLine = {
  id: 'line-1',
  templateId: 'template-1',
  savingsGoalId: null,
  assetId: null,
  accountId: null,
  name: 'Salaire',
  amount: 5000,
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  kind: 'income',
  recurrence: 'fixed',
  description: 'Salaire mensuel',
  tagIds: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const accountDto: TemplateLineCreateWithoutTemplateId = {
  name: 'Carreleur',
  amount: 3000,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
};

describe('CreateTemplateLineUseCase', () => {
  let useCase: CreateTemplateLineUseCase;
  let mockRepo: {
    validateAccess: ReturnType<typeof jest.fn>;
    insertLine: ReturnType<typeof jest.fn>;
    findSideAccounts: ReturnType<typeof jest.fn>;
  };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      validateAccess: jest.fn().mockResolvedValue(undefined),
      insertLine: jest.fn().mockResolvedValue(mockTemplateLine),
      findSideAccounts: jest.fn().mockResolvedValue([
        {
          id: '8a0f6c80-1234-4e5f-89ab-444444444444',
          direction: 'owe',
          archivedAt: null,
          separatedFromBudget: false,
        },
        {
          id: '8a0f6c80-1234-4e5f-89ab-555555555555',
          direction: 'own',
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
        CreateTemplateLineUseCase,
        { provide: SupabaseBudgetTemplateRepository, useValue: mockRepo },
        { provide: CurrencyService, useValue: mockCurrency },
        {
          provide: getLoggerToken(CreateTemplateLineUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(CreateTemplateLineUseCase);
  });

  it('should create a template line and return the decrypted entity', async () => {
    const dto: TemplateLineCreateWithoutTemplateId = {
      name: 'Salaire',
      amount: 5000,
      kind: 'income',
      recurrence: 'fixed',
      description: 'Salaire mensuel',
    };

    const result = await useCase.execute('template-1', dto, mockUser);

    expect(result.id).toBe('line-1');
    expect(result.name).toBe('Salaire');
    expect(result.amount).toBe(5000);
    expect(mockRepo.validateAccess).toHaveBeenCalledWith(
      'template-1',
      mockUser.id,
    );
    expect(mockRepo.insertLine).toHaveBeenCalledTimes(1);
  });

  it('passes the asset link to the repository', async () => {
    const assetId = '8a0f6c80-1234-4e5f-89ab-444444444444';

    await useCase.execute(
      'template-1',
      {
        name: 'Prêt auto',
        amount: 300,
        kind: 'expense',
        recurrence: 'fixed',
        description: '',
        assetId,
      },
      mockUser,
    );

    expect(mockRepo.insertLine).toHaveBeenCalledWith(
      expect.objectContaining({ assetId }),
    );
  });

  it('should validate template access before inserting', async () => {
    const dto: TemplateLineCreateWithoutTemplateId = {
      name: 'Loyer',
      amount: 1200,
      kind: 'expense',
      recurrence: 'fixed',
      description: '',
    };
    mockRepo.validateAccess.mockRejectedValueOnce(new Error('Access denied'));

    await expect(useCase.execute('template-99', dto, mockUser)).rejects.toThrow(
      'Access denied',
    );

    expect(mockRepo.insertLine).not.toHaveBeenCalled();
  });

  it('should pass plain amount to repo (repo encrypts internally)', async () => {
    const dto: TemplateLineCreateWithoutTemplateId = {
      name: 'Transport',
      amount: 150,
      kind: 'expense',
      recurrence: 'fixed',
      description: '',
    };

    await useCase.execute('template-1', dto, mockUser);

    expect(mockRepo.insertLine).toHaveBeenCalledWith(
      expect.objectContaining({
        templateId: 'template-1',
        name: 'Transport',
        amount: 150,
      }),
    );
  });

  it('should override exchange rate via CurrencyService', async () => {
    const dto: TemplateLineCreateWithoutTemplateId = {
      name: 'Netflix',
      amount: 15,
      kind: 'expense',
      recurrence: 'fixed',
      description: '',
    };

    await useCase.execute('template-1', dto, mockUser);

    expect(mockCurrency.overrideExchangeRate).toHaveBeenCalledTimes(1);
  });

  it('accepts a separated account', async () => {
    const accountId = '8a0f6c80-1234-4e5f-89ab-777777777777';

    await useCase.execute('template-1', { ...accountDto, accountId }, mockUser);

    expect(mockRepo.insertLine).toHaveBeenCalledWith(
      expect.objectContaining({ accountId }),
    );
  });

  it('refuses an archived account and inserts nothing', async () => {
    await expect(
      useCase.execute(
        'template-1',
        {
          ...accountDto,
          accountId: '8a0f6c80-1234-4e5f-89ab-888888888888',
        },
        mockUser,
      ),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(mockRepo.insertLine).not.toHaveBeenCalled();
  });

  describe('counterpart (PUL-392)', () => {
    const dto = {
      name: 'Courses',
      amount: 100,
      kind: 'expense' as const,
      recurrence: 'fixed' as const,
      description: '',
    };

    it('refuses a Dépense « Versée sur » an account of the budget and writes nothing', async () => {
      await expect(
        useCase.execute(
          'template-1',
          { ...dto, assetId: '8a0f6c80-1234-4e5f-89ab-555555555555' },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.insertLine).not.toHaveBeenCalled();
    });

    it('accepts a Dépense « Versée sur » a separated account', async () => {
      await useCase.execute(
        'template-1',
        { ...dto, assetId: '8a0f6c80-1234-4e5f-89ab-777777777777' },
        mockUser,
      );

      expect(mockRepo.insertLine).toHaveBeenCalled();
    });
  });
});
