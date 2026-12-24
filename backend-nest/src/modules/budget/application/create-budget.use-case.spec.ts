import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { CreateBudgetUseCase } from './create-budget.use-case';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { RecalculateBudgetBalancesUseCase } from './recalculate-budget-balances.use-case';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { Budget } from '../domain/budget.entity';
import type { BudgetCreate } from 'pulpe-shared';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const mockBudget: Budget = {
  id: 'budget-1',
  userId: 'user-1',
  templateId: 'template-1',
  month: 6,
  year: 2026,
  description: 'Test',
  endingBalance: null,
  createdAt: '2026-06-01T00:00:00Z',
  updatedAt: '2026-06-01T00:00:00Z',
};

describe('CreateBudgetUseCase', () => {
  let useCase: CreateBudgetUseCase;
  let mockRepo: {
    fetchBudgetIdByPeriod: ReturnType<typeof jest.fn>;
    createBudgetFromTemplateRpc: ReturnType<typeof jest.fn>;
    fetchBudgetById: ReturnType<typeof jest.fn>;
  };
  let mockBudgetRecalc: { recalculate: ReturnType<typeof jest.fn> };

  beforeEach(async () => {
    mockRepo = {
      fetchBudgetIdByPeriod: jest.fn().mockResolvedValue(null),
      createBudgetFromTemplateRpc: jest.fn().mockResolvedValue({
        budget: mockBudget,
        budget_lines_created: 5,
        template_name: 'Standard',
      }),
      fetchBudgetById: jest.fn().mockResolvedValue(mockBudget),
    };
    mockBudgetRecalc = { recalculate: jest.fn().mockResolvedValue(undefined) };

    const module = await Test.createTestingModule({
      providers: [
        CreateBudgetUseCase,
        { provide: SupabaseBudgetRepository, useValue: mockRepo },
        {
          provide: RecalculateBudgetBalancesUseCase,
          useValue: mockBudgetRecalc,
        },
        {
          provide: getLoggerToken(CreateBudgetUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(CreateBudgetUseCase);
  });

  const dto: BudgetCreate = {
    templateId: '11111111-1111-1111-1111-111111111111',
    month: 6,
    year: 2026,
    description: 'Test',
  };

  it('reports a recalculation that fails after the write', async () => {
    mockBudgetRecalc.recalculate.mockRejectedValueOnce(
      new Error('DB unreachable'),
    );

    try {
      await useCase.execute(dto, mockUser);
      throw new Error('expected to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessException);
      expect((error as BusinessException).code).toBe(
        'ERR_BUDGET_CREATE_FAILED',
      );
    }
  });

  it.each([
    ['23505', 'duplicate key', 'ERR_BUDGET_ALREADY_EXISTS', undefined],
    [
      'P0001',
      'Budget already exists for this period',
      'ERR_BUDGET_ALREADY_EXISTS',
      undefined,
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
      const refusal = { code, message };
      mockRepo.createBudgetFromTemplateRpc.mockRejectedValueOnce(refusal);

      const thrown = await useCase.execute(dto, mockUser).catch((e) => e);

      expect(thrown).toMatchObject({
        code: expected,
        loggingContext: {
          operation: 'budget.create',
          templateId: dto.templateId,
        },
      });
      expect(thrown.details).toEqual(details);
      expect(thrown.cause).toBe(refusal);
    },
  );

  it('should refuse a month more than 2 years ahead before writing', async () => {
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
    expect(mockRepo.createBudgetFromTemplateRpc).not.toHaveBeenCalled();
  });
});
