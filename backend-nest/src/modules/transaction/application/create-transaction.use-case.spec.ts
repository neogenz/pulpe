import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { CreateTransactionUseCase } from './create-transaction.use-case';
import { TRANSACTION_REPOSITORY } from '../domain/ports/transaction-repository.port';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import { BUDGET_RECALCULATION_PORT } from '@modules/budget/domain/ports/budget-recalculation.port';
import { SAVINGS_GOAL_WITHDRAWAL_POLICY } from '@modules/savings-goal/domain/ports/savings-goal-withdrawal-policy.port';
import { USER_REPOSITORY } from '@modules/user/domain/ports/user-repository.port';
import { BusinessException } from '@common/exceptions/business.exception';
import type { TransactionCreate } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { Transaction } from '../domain/transaction.entity';

const mockTransactionEntity: Transaction = {
  id: '123e4567-e89b-12d3-a456-426614174000',
  budgetId: '123e4567-e89b-12d3-a456-426614174001',
  budgetLineId: null,
  accountId: null,
  assetId: null,
  amount: 50,
  name: 'Restaurant',
  kind: 'expense',
  transactionDate: '2024-01-15T12:00:00Z',
  tagIds: [],
  checkedAt: null,
  createdAt: '2024-01-15T12:00:00Z',
  updatedAt: '2024-01-15T12:00:00Z',
  originalAmount: null,
  originalCurrency: null,
  targetCurrency: null,
  exchangeRate: null,
  sourceSavingsGoalId: null,
  sourceSavingsGoalName: null,
};

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const CHANTIER_ID = '123e4567-e89b-42d3-a456-000000000007';
const ARCHIVED_ID = '123e4567-e89b-42d3-a456-000000000008';

describe('CreateTransactionUseCase', () => {
  let useCase: CreateTransactionUseCase;
  let mockRepo: {
    insert: ReturnType<typeof jest.fn>;
    insertWithdrawal: ReturnType<typeof jest.fn>;
    fetchBudgetLineForAllocation: ReturnType<typeof jest.fn>;
  };
  let mockWithdrawalPolicy: { runAgainstBalance: ReturnType<typeof jest.fn> };
  let mockCache: { invalidateForUser: ReturnType<typeof jest.fn> };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };
  let mockBudget: { recalculate: ReturnType<typeof jest.fn> };
  let mockUserRepo: {
    findDefaultAccountId: ReturnType<typeof jest.fn>;
    findSideAccounts: ReturnType<typeof jest.fn>;
  };

  beforeEach(async () => {
    mockRepo = {
      insert: jest.fn().mockResolvedValue(mockTransactionEntity),
      insertWithdrawal: jest.fn().mockResolvedValue(mockTransactionEntity),
      fetchBudgetLineForAllocation: jest.fn().mockResolvedValue(null),
    };
    mockWithdrawalPolicy = {
      runAgainstBalance: jest
        .fn()
        .mockImplementation((input) => input.write(5)),
    };
    mockCache = { invalidateForUser: jest.fn().mockResolvedValue(undefined) };
    mockCurrency = {
      overrideExchangeRate: jest.fn().mockImplementation((dto) => dto),
    };
    mockBudget = {
      recalculate: jest.fn().mockResolvedValue(undefined),
    };
    mockUserRepo = {
      findDefaultAccountId: jest.fn().mockResolvedValue(null),
      findSideAccounts: jest.fn().mockResolvedValue(
        [
          {
            id: '123e4567-e89b-42d3-a456-000000000001',
            separatedFromBudget: false,
          },
          {
            id: '123e4567-e89b-42d3-a456-000000000002',
            separatedFromBudget: false,
          },
          { id: CHANTIER_ID, separatedFromBudget: true },
          {
            id: ARCHIVED_ID,
            separatedFromBudget: false,
            archivedAt: '2026-10-01T00:00:00.000Z',
          },
        ].map((account) => ({
          direction: 'own',
          archivedAt: null,
          ...account,
        })),
      ),
    };

    const module = await Test.createTestingModule({
      providers: [
        CreateTransactionUseCase,
        { provide: TRANSACTION_REPOSITORY, useValue: mockRepo },
        { provide: CacheService, useValue: mockCache },
        { provide: CurrencyService, useValue: mockCurrency },
        { provide: BUDGET_RECALCULATION_PORT, useValue: mockBudget },
        {
          provide: SAVINGS_GOAL_WITHDRAWAL_POLICY,
          useValue: mockWithdrawalPolicy,
        },
        { provide: USER_REPOSITORY, useValue: mockUserRepo },
        {
          provide: getLoggerToken(CreateTransactionUseCase.name),
          useValue: {
            error: () => {},
            warn: () => {},
            info: () => {},
            debug: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(CreateTransactionUseCase);
  });

  it('should create a transaction successfully', async () => {
    const dto: TransactionCreate = {
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      name: 'Restaurant',
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-15T12:00:00Z',
    };

    const result = await useCase.execute(dto, mockUser);

    expect(result.name).toBe('Restaurant');
    expect(mockRepo.insert).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    expect(mockCache.invalidateForUser).toHaveBeenCalledWith(mockUser.id);
  });

  it('should throw when budgetId is missing', async () => {
    const dto = {
      name: 'Restaurant',
      amount: 50,
      kind: 'expense',
    } as TransactionCreate;

    await expect(useCase.execute(dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
    expect(mockRepo.insert).not.toHaveBeenCalled();
  });

  it('should throw when amount is zero', async () => {
    const dto: TransactionCreate = {
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      name: 'Restaurant',
      amount: 0,
      kind: 'expense',
      transactionDate: '2024-01-15T12:00:00Z',
    };

    await expect(useCase.execute(dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
    expect(mockRepo.insert).not.toHaveBeenCalled();
  });

  it('should validate budget line allocation when budgetLineId is provided', async () => {
    const dto: TransactionCreate = {
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      budgetLineId: 'line-1',
      name: 'Restaurant',
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-15T12:00:00Z',
    };
    mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce({
      id: 'line-1',
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      kind: 'expense',
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: null,
    });

    const result = await useCase.execute(dto, mockUser);

    expect(result.id).toBe('123e4567-e89b-12d3-a456-426614174000');
    expect(mockRepo.fetchBudgetLineForAllocation).toHaveBeenCalledWith(
      'line-1',
    );
  });

  it('should throw when budget line budget does not match', async () => {
    const dto: TransactionCreate = {
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      budgetLineId: 'line-1',
      name: 'Restaurant',
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-15T12:00:00Z',
    };
    mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce({
      id: 'line-1',
      budgetId: 'different-budget',
      kind: 'expense',
      sourceSavingsGoalId: null,
      sourceSavingsGoalName: null,
    });

    await expect(useCase.execute(dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
  });

  it('should throw TRANSACTION_ALREADY_EXISTS on duplicate id', async () => {
    const dto: TransactionCreate = {
      budgetId: '123e4567-e89b-12d3-a456-426614174001',
      name: 'Restaurant',
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-15T12:00:00Z',
    };
    mockRepo.insert.mockRejectedValueOnce(
      new BusinessException(
        {
          code: 'ERR_TRANSACTION_ALREADY_EXISTS',
          message: () => 'exists',
          httpStatus: 409,
        },
        {},
      ),
    );

    await expect(useCase.execute(dto, mockUser)).rejects.toThrow(
      BusinessException,
    );
  });

  describe('savings-goal withdrawal (PUL-329)', () => {
    const goalId = '123e4567-e89b-12d3-a456-426614174009';

    it('should write an ordinary transaction without consulting the balance', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Salaire',
        amount: 5000,
        kind: 'income',
        transactionDate: '2024-01-15T12:00:00Z',
      };

      await useCase.execute(dto, mockUser);

      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.insertWithdrawal).not.toHaveBeenCalled();
    });

    it('should write a linked income under the policy, carrying its revision', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Apport travaux',
        amount: 4500,
        kind: 'income',
        transactionDate: '2024-01-15T12:00:00Z',
        sourceSavingsGoalId: goalId,
      };

      await useCase.execute(dto, mockUser);

      expect(mockWithdrawalPolicy.runAgainstBalance).toHaveBeenCalledTimes(1);
      expect(mockRepo.insert).not.toHaveBeenCalled();
      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.goalId).toBe(goalId);
      expect(input.debit).toBe(4500);
      expect(mockRepo.insertWithdrawal).toHaveBeenCalledWith(
        expect.objectContaining({ sourceSavingsGoalId: goalId }),
        5,
      );
    });

    it('should debit the converted amount, not the original one (RG-009)', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Apport travaux',
        amount: 4200,
        originalAmount: 4500,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.9333,
        kind: 'income',
        transactionDate: '2024-01-15T12:00:00Z',
        sourceSavingsGoalId: goalId,
      };

      await useCase.execute(dto, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.debit).toBe(4200);
    });

    it('should not touch the budget when the balance refuses the withdrawal', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Apport travaux',
        amount: 99_999,
        kind: 'income',
        transactionDate: '2024-01-15T12:00:00Z',
        sourceSavingsGoalId: goalId,
      };
      mockWithdrawalPolicy.runAgainstBalance.mockRejectedValueOnce(
        new BusinessException(
          {
            code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE',
            message: () => 'not enough',
            httpStatus: 422,
          },
          {},
        ),
      );

      await expect(useCase.execute(dto, mockUser)).rejects.toThrow(
        BusinessException,
      );
      expect(mockRepo.insertWithdrawal).not.toHaveBeenCalled();
      expect(mockBudget.recalculate).not.toHaveBeenCalled();
    });
  });

  // Réaliser un retrait planifié : le client n'envoie jamais l'objectif — son
  // contrat le lui interdit dès qu'il alloue — et le serveur le lit sur la
  // prévision. C'est ce qui empêche d'inventer une origine sur une prévision
  // qui n'en porte pas, et de compter le prévu et le réel deux fois.
  describe('realizing a planned withdrawal (PUL-329 v2)', () => {
    const goalId = '123e4567-e89b-12d3-a456-426614174009';
    const budgetId = '123e4567-e89b-12d3-a456-426614174001';

    const realization: TransactionCreate = {
      budgetId,
      budgetLineId: 'line-1',
      name: 'Retrait vacances',
      amount: 500,
      kind: 'income',
      transactionDate: '2024-01-15T12:00:00Z',
    };

    const sourceLine = (overrides: Record<string, unknown> = {}) => ({
      id: 'line-1',
      budgetId,
      kind: 'income',
      sourceSavingsGoalId: goalId,
      sourceSavingsGoalName: 'Vacances',
      ...overrides,
    });

    it('should inherit the goal from the forecast and debit it atomically', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce(sourceLine());

      await useCase.execute(realization, mockUser);

      const [input] = mockWithdrawalPolicy.runAgainstBalance.mock.calls[0];
      expect(input.goalId).toBe(goalId);
      expect(input.debit).toBe(500);
      expect(mockRepo.insert).not.toHaveBeenCalled();
      expect(mockRepo.insertWithdrawal).toHaveBeenCalledWith(
        expect.objectContaining({
          budgetLineId: 'line-1',
          sourceSavingsGoalId: goalId,
          checkedAt: expect.any(String),
        }),
        5,
      );
      expect(mockRepo.insertWithdrawal).toHaveBeenCalledTimes(1);
    });

    it('should keep a free linked income unchecked', async () => {
      const freeWithdrawal: TransactionCreate = {
        ...realization,
        budgetLineId: undefined,
        sourceSavingsGoalId: goalId,
      };

      await useCase.execute(freeWithdrawal, mockUser);

      expect(mockRepo.insertWithdrawal).toHaveBeenCalledWith(
        expect.objectContaining({ checkedAt: null }),
        5,
      );
    });

    it('should leave an ordinary allocated income out of the balance path', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce(
        sourceLine({ sourceSavingsGoalId: null, sourceSavingsGoalName: null }),
      );

      await useCase.execute(realization, mockUser);

      expect(mockWithdrawalPolicy.runAgainstBalance).not.toHaveBeenCalled();
      expect(mockRepo.insert).toHaveBeenCalledTimes(1);
    });

    // Le nom survit à la suppression de l'objectif, l'identifiant non : sans
    // cette garde, réaliser une prévision orpheline la transformerait en revenu
    // ordinaire — l'argent apparaîtrait sans sortir d'aucun pot.
    it('should refuse to realize a forecast whose goal was deleted', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce(
        sourceLine({ sourceSavingsGoalId: null }),
      );

      await expect(useCase.execute(realization, mockUser)).rejects.toThrow(
        /no longer exists/,
      );
      expect(mockRepo.insert).not.toHaveBeenCalled();
      expect(mockRepo.insertWithdrawal).not.toHaveBeenCalled();
      expect(mockBudget.recalculate).not.toHaveBeenCalled();
    });

    it('should write nothing when the confirmed balance is insufficient', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce(sourceLine());
      mockWithdrawalPolicy.runAgainstBalance.mockRejectedValueOnce(
        new BusinessException(
          {
            code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE',
            message: () => 'not enough',
            httpStatus: 422,
          },
          {},
        ),
      );

      await expect(useCase.execute(realization, mockUser)).rejects.toThrow(
        BusinessException,
      );
      expect(mockRepo.insertWithdrawal).not.toHaveBeenCalled();
      expect(mockBudget.recalculate).not.toHaveBeenCalled();
    });
  });

  describe('account of the movement (PUL-378)', () => {
    const compteCourantId = '123e4567-e89b-42d3-a456-000000000001';
    const budgetId = '123e4567-e89b-12d3-a456-426614174001';

    it('PUL-388: accepts a separated account, refuses an archived one before writing', async () => {
      await useCase.execute(
        {
          budgetId,
          name: 'Menuisier',
          amount: 5000,
          kind: 'expense',
          accountId: CHANTIER_ID,
        },
        mockUser,
      );
      expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(CHANTIER_ID);

      await expect(
        useCase.execute(
          {
            budgetId,
            name: 'Menuisier',
            amount: 5000,
            kind: 'expense',
            accountId: ARCHIVED_ID,
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.insert).toHaveBeenCalledTimes(1);
    });

    it('CA5: writes the chosen account on a free movement (Restaurant 80 on Compte courant)', async () => {
      await useCase.execute(
        {
          budgetId,
          name: 'Restaurant',
          amount: 80,
          kind: 'expense',
          checkedAt: '2026-11-05T10:00:00Z',
          accountId: compteCourantId,
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(compteCourantId);
    });

    it('CA4: an allocated movement stores no account, it follows its prévision', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce({
        id: 'line-courses',
        budgetId,
        kind: 'expense',
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        {
          budgetId,
          budgetLineId: 'line-courses',
          name: 'Courses',
          amount: 120,
          kind: 'expense',
          accountId: compteCourantId,
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBeNull();
    });

    it('an old client that sends no account creates a movement without one', async () => {
      await useCase.execute(
        { budgetId, name: 'Restaurant', amount: 80, kind: 'expense' },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBeNull();
    });

    it('writes the account of a savings-goal withdrawal through its RPC', async () => {
      await useCase.execute(
        {
          budgetId,
          name: 'Retrait',
          amount: 1000,
          kind: 'income',
          sourceSavingsGoalId: '123e4567-e89b-42d3-a456-000000000009',
          accountId: compteCourantId,
        },
        mockUser,
      );

      expect(mockRepo.insertWithdrawal.mock.calls[0][0].accountId).toBe(
        compteCourantId,
      );
    });
  });

  describe('default account (PUL-378)', () => {
    const compteCourantId = '123e4567-e89b-42d3-a456-000000000001';
    const revolutId = '123e4567-e89b-42d3-a456-000000000002';
    const budgetId = '123e4567-e89b-12d3-a456-426614174001';
    const restaurant = {
      budgetId,
      name: 'Restaurant',
      amount: 80,
      kind: 'expense' as const,
    };

    it('CA32, CA36: a movement created without account takes the default (Restaurant 80 on Compte courant)', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);

      await useCase.execute(restaurant, mockUser);

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(compteCourantId);
    });

    it('CA32, PUL-391 CA10: an explicit « Aucun » stays without account, the default is not read', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);

      await useCase.execute(
        { ...restaurant, name: 'Écart avec mes comptes', accountId: null },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBeNull();
      expect(mockUserRepo.findDefaultAccountId).not.toHaveBeenCalled();
    });

    it.each([
      'Écart avec mes comptes',
      'Gap with my accounts',
      'Abweichung zu meinen Konten',
      'Scarto con i miei conti',
      'Ajustement',
      'Anpassung',
      'Ausgleich',
      'Allineamento',
    ])(
      'PUL-391 CA10: the gap « %s » sent without account takes the default',
      async (name) => {
        mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);

        // A gap of −60 noted by the comparison: free, checked now, no `accountId`.
        await useCase.execute(
          { ...restaurant, name, checkedAt: '2026-11-24T10:00:00.000Z' },
          mockUser,
        );

        expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(
          compteCourantId,
        );
        expect(mockUserRepo.findDefaultAccountId).toHaveBeenCalledTimes(1);
      },
    );

    it('CA29: a chosen account wins over the default', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);

      await useCase.execute({ ...restaurant, accountId: revolutId }, mockUser);

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(revolutId);
    });

    it('CA4, CA32: an allocated movement never takes the default', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce({
        id: 'line-courses',
        budgetId,
        kind: 'expense',
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        { ...restaurant, name: 'Courses', budgetLineId: 'line-courses' },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBeNull();
      expect(mockUserRepo.findDefaultAccountId).not.toHaveBeenCalled();
    });

    it('CA33: once the default is Revolut, the next movement takes Revolut', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(revolutId);

      await useCase.execute(restaurant, mockUser);

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBe(revolutId);
    });

    it('CA34: without a default, the next movement has no account', async () => {
      await useCase.execute(restaurant, mockUser);

      expect(mockRepo.insert.mock.calls[0][0].accountId).toBeNull();
    });
  });

  describe('counterpart assetId (PUL-396)', () => {
    const budgetAccountId = '123e4567-e89b-42d3-a456-000000000001';

    it('persists assetId on a free saving or income cross-side movement', async () => {
      await useCase.execute(
        {
          budgetId: '123e4567-e89b-12d3-a456-426614174001',
          name: 'Virement vers 3ème pilier',
          amount: 4500,
          kind: 'saving',
          accountId: budgetAccountId,
          assetId: CHANTIER_ID,
          checkedAt: '2026-12-08T10:00:00.000Z',
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0]).toMatchObject({
        accountId: budgetAccountId,
        assetId: CHANTIER_ID,
      });

      await useCase.execute(
        {
          budgetId: '123e4567-e89b-12d3-a456-426614174001',
          name: 'Virement de 3ème pilier',
          amount: 2000,
          kind: 'income',
          accountId: budgetAccountId,
          assetId: CHANTIER_ID,
          checkedAt: '2026-12-08T10:00:00.000Z',
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[1][0]).toMatchObject({
        accountId: budgetAccountId,
        assetId: CHANTIER_ID,
      });
    });

    it('leaves accountId null when defaultAccountId equals assetId', async () => {
      mockUserRepo.findDefaultAccountId.mockResolvedValue(budgetAccountId);

      await useCase.execute(
        {
          budgetId: '123e4567-e89b-12d3-a456-426614174001',
          name: 'Épargne',
          amount: 500,
          kind: 'saving',
          assetId: budgetAccountId,
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0]).toMatchObject({
        accountId: null,
        assetId: budgetAccountId,
      });
    });

    it('forces assetId to null on an allocated transaction', async () => {
      mockRepo.fetchBudgetLineForAllocation.mockResolvedValueOnce({
        id: 'line-1',
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        kind: 'expense',
        sourceSavingsGoalId: null,
        sourceSavingsGoalName: null,
      });

      await useCase.execute(
        {
          budgetId: '123e4567-e89b-12d3-a456-426614174001',
          budgetLineId: 'line-1',
          name: 'Courses',
          amount: 80,
          kind: 'expense',
          assetId: CHANTIER_ID,
        },
        mockUser,
      );

      expect(mockRepo.insert.mock.calls[0][0]).toMatchObject({
        accountId: null,
        assetId: null,
      });
    });

    it('refuses sourceSavingsGoalId combined with assetId', async () => {
      await expect(
        useCase.execute(
          {
            budgetId: '123e4567-e89b-12d3-a456-426614174001',
            name: 'Retrait',
            amount: 500,
            kind: 'income',
            sourceSavingsGoalId: '123e4567-e89b-42d3-a456-000000000099',
            assetId: CHANTIER_ID,
          },
          mockUser,
        ),
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_TRANSACTION_INVALID',
      });
      expect(mockRepo.insert).not.toHaveBeenCalled();
    });

    it('refuses an unoffered counterpart (same account or budget own on expense)', async () => {
      await expect(
        useCase.execute(
          {
            budgetId: '123e4567-e89b-12d3-a456-426614174001',
            name: 'Self',
            amount: 100,
            kind: 'saving',
            accountId: budgetAccountId,
            assetId: budgetAccountId,
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });

      await expect(
        useCase.execute(
          {
            budgetId: '123e4567-e89b-12d3-a456-426614174001',
            name: 'Dépense vers budget',
            amount: 100,
            kind: 'expense',
            accountId: budgetAccountId,
            assetId: '123e4567-e89b-42d3-a456-000000000002',
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    });
  });

  describe('cache invalidation ordering (R1)', () => {
    it('should invalidate cache BEFORE recalc — proven by call order', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Restaurant',
        amount: 50,
        kind: 'expense',
        transactionDate: '2024-01-15T12:00:00Z',
      };
      const callOrder: string[] = [];
      mockCache.invalidateForUser.mockImplementationOnce(async () => {
        callOrder.push('invalidate');
      });
      mockBudget.recalculate.mockImplementationOnce(async () => {
        callOrder.push('recalculate');
      });

      await useCase.execute(dto, mockUser);

      expect(callOrder).toEqual(['invalidate', 'recalculate']);
    });

    it('should still invalidate cache when recalc throws (no stale 30s window)', async () => {
      const dto: TransactionCreate = {
        budgetId: '123e4567-e89b-12d3-a456-426614174001',
        name: 'Restaurant',
        amount: 50,
        kind: 'expense',
        transactionDate: '2024-01-15T12:00:00Z',
      };
      mockBudget.recalculate.mockRejectedValueOnce(new Error('DB unreachable'));

      try {
        await useCase.execute(dto, mockUser);
        throw new Error('expected to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(BusinessException);
        expect((error as BusinessException).code).toBe(
          'ERR_TRANSACTION_CREATE_FAILED',
        );
      }

      expect(mockCache.invalidateForUser).toHaveBeenCalledWith(mockUser.id);
    });
  });
});
