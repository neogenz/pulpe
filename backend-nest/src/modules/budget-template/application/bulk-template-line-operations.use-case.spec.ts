import { getLoggerToken } from 'nestjs-pino';
import { describe, it, expect, beforeEach, jest } from 'bun:test';
import { Test } from '@nestjs/testing';
import { BulkTemplateLineOperationsUseCase } from './bulk-template-line-operations.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { CurrencyService } from '@modules/currency/currency.service';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TemplateLine } from '../domain/budget-template.entity';
import type { TemplateLinesBulkOperations } from 'pulpe-shared';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('key'),
};

const makeTemplateLine = (id: string): TemplateLine => ({
  id,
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
  description: '',
  tagIds: [],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('BulkTemplateLineOperationsUseCase — atomicity', () => {
  let useCase: BulkTemplateLineOperationsUseCase;
  let mockRepo: {
    validateAccess: ReturnType<typeof jest.fn>;
    findLinesByTemplateId: ReturnType<typeof jest.fn>;
    fetchFutureBudgets: ReturnType<typeof jest.fn>;
    bulkApplyTemplateLineOperations: ReturnType<typeof jest.fn>;
  };
  let mockUserRepo: { findSideAccounts: ReturnType<typeof jest.fn> };
  let mockCurrency: { overrideExchangeRate: ReturnType<typeof jest.fn> };
  let mockBudgetRecalculation: { recalculate: ReturnType<typeof jest.fn> };
  let mockSavingsGoalHorizon: {
    periodsOutsideInterval: ReturnType<typeof jest.fn>;
  };

  beforeEach(async () => {
    mockRepo = {
      validateAccess: jest.fn().mockResolvedValue(undefined),
      fetchFutureBudgets: jest
        .fn()
        .mockResolvedValue([{ id: 'budget-1', month: 6, year: 2026 }]),
      findLinesByTemplateId: jest
        .fn()
        .mockResolvedValue([
          makeTemplateLine('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'),
        ]),
      bulkApplyTemplateLineOperations: jest.fn().mockResolvedValue({
        affectedBudgetIds: ['budget-1'],
        updatedLines: [
          makeTemplateLine('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'),
        ],
        createdLines: [makeTemplateLine('line-new-1')],
      }),
    };
    mockUserRepo = {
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
      overrideExchangeRate: jest
        .fn()
        .mockImplementation((dto) => Promise.resolve(dto)),
    };
    mockBudgetRecalculation = {
      recalculate: jest.fn().mockResolvedValue(undefined),
    };
    mockSavingsGoalHorizon = {
      periodsOutsideInterval: jest.fn().mockResolvedValue(new Map()),
    };

    const module = await Test.createTestingModule({
      providers: [
        BulkTemplateLineOperationsUseCase,
        { provide: SupabaseBudgetTemplateRepository, useValue: mockRepo },
        { provide: SupabaseUserRepository, useValue: mockUserRepo },
        { provide: CurrencyService, useValue: mockCurrency },
        {
          provide: RecalculateBudgetBalancesUseCase,
          useValue: mockBudgetRecalculation,
        },
        {
          provide: SupabaseBudgetRepository,
          useValue: mockSavingsGoalHorizon,
        },
        {
          provide: getLoggerToken(BulkTemplateLineOperationsUseCase.name),
          useValue: {
            info: () => {},
            debug: () => {},
            warn: () => {},
            trace: () => {},
          },
        },
      ],
    }).compile();

    useCase = module.get(BulkTemplateLineOperationsUseCase);
  });

  it('writes every update and creation in one RPC', async () => {
    const payload: TemplateLinesBulkOperations = {
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          name: 'Updated Salaire',
          amount: 5500,
          kind: 'income',
          recurrence: 'fixed',
          description: '',
        },
      ],
      create: [
        {
          name: 'New Ligne',
          amount: 200,
          kind: 'expense',
          recurrence: 'one_off',
          description: '',
        },
      ],
      delete: [],
      propagateToBudgets: true,
    };

    await useCase.execute('template-1', payload, mockUser);

    expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledTimes(1);
    expect(mockCurrency.overrideExchangeRate).toHaveBeenCalledTimes(2);
  });

  it('propagates a failure of the bulk RPC to the caller', async () => {
    const rpcError = new Error('RPC apply_template_line_operations failed');
    mockRepo.bulkApplyTemplateLineOperations.mockRejectedValueOnce(rpcError);

    const payload: TemplateLinesBulkOperations = {
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          name: 'Updated Salaire',
          amount: 5500,
          kind: 'income',
          recurrence: 'fixed',
          description: '',
        },
      ],
      create: [
        {
          name: 'New Ligne',
          amount: 200,
          kind: 'expense',
          recurrence: 'one_off',
          description: '',
        },
      ],
      delete: [],
      propagateToBudgets: true,
    };

    await expect(
      useCase.execute('template-1', payload, mockUser),
    ).rejects.toThrow('RPC apply_template_line_operations failed');
  });

  it('returns updated and created entities from the atomic bulk RPC result', async () => {
    const payload: TemplateLinesBulkOperations = {
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          name: 'Updated Salaire',
          amount: 5500,
          kind: 'income',
          recurrence: 'fixed',
          description: '',
        },
      ],
      create: [
        {
          name: 'New Ligne',
          amount: 200,
          kind: 'expense',
          recurrence: 'one_off',
          description: '',
        },
      ],
      delete: [],
      propagateToBudgets: true,
    };

    const result = await useCase.execute('template-1', payload, mockUser);

    expect(result.updatedLines).toHaveLength(1);
    expect(result.updatedLines[0].id).toBe(
      'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    );
    expect(result.createdLines).toHaveLength(1);
    expect(result.createdLines[0].id).toBe('line-new-1');
    expect(result.propagation.affectedBudgetIds).toEqual(['budget-1']);
  });

  it('writes nothing in a template the caller cannot access', async () => {
    mockRepo.validateAccess.mockRejectedValueOnce(new Error('Access denied'));

    await expect(
      useCase.execute(
        'template-99',
        {
          update: [],
          create: [
            {
              name: 'Loyer',
              amount: 1200,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
            },
          ],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      ),
    ).rejects.toThrow('Access denied');
    expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
  });

  it('uses the current kind to reject link-only savings goal patches on non-saving lines', async () => {
    const payload: TemplateLinesBulkOperations = {
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          savingsGoalId: '8a0f6c80-1234-4e5f-89ab-333333333333',
        },
      ],
      create: [],
      delete: [],
      propagateToBudgets: false,
    };

    await useCase.execute('template-1', payload, mockUser);

    expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
      expect.objectContaining({
        updatedLines: [
          expect.objectContaining({
            id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
            savingsGoalId: null,
          }),
        ],
      }),
    );
  });

  it('untags without resolving a horizon', async () => {
    const payload: TemplateLinesBulkOperations = {
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          savingsGoalId: null,
        },
      ],
      create: [],
      delete: [],
      propagateToBudgets: true,
    };

    await useCase.execute('template-1', payload, mockUser);

    expect(
      mockSavingsGoalHorizon.periodsOutsideInterval,
    ).not.toHaveBeenCalled();
    expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
      expect.objectContaining({
        updatedLines: [
          expect.objectContaining({
            id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
            savingsGoalId: null,
          }),
        ],
      }),
    );
  });

  describe('lines of the template', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const unknownId = '8a0f6c80-1234-4e5f-89ab-999999999999';
    const bulk = (operations: Partial<TemplateLinesBulkOperations>) =>
      useCase.execute(
        'template-1',
        {
          update: [],
          create: [],
          delete: [],
          propagateToBudgets: true,
          ...operations,
        },
        mockUser,
      );

    it.each<[string, Partial<TemplateLinesBulkOperations>]>([
      ['an unknown line to update', { update: [{ id: unknownId }] }],
      ['an unknown line to delete', { delete: [lineId, unknownId] }],
      [
        'the same line to update twice',
        { update: [{ id: lineId }, { id: lineId }] },
      ],
      ['the same line to delete twice', { delete: [lineId, lineId] }],
    ])(
      'refuses %s before reading the accounts or writing',
      async (_, operations) => {
        await expect(bulk(operations)).rejects.toMatchObject({
          code: 'ERR_TEMPLATE_LINE_NOT_FOUND',
        });
        expect(mockUserRepo.findSideAccounts).not.toHaveBeenCalled();
        expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
      },
    );

    it('reads them once for several updates and deletes, and not at all for a creation', async () => {
      const others = ['line-2', 'line-3', 'line-4'];
      mockRepo.findLinesByTemplateId.mockResolvedValue(
        [lineId, ...others].map(makeTemplateLine),
      );

      await bulk({
        update: [lineId, 'line-2'].map((id) => ({ id, kind: 'expense' })),
        delete: ['line-3', 'line-4'],
      });
      expect(mockRepo.findLinesByTemplateId).toHaveBeenCalledTimes(1);

      await bulk({
        create: [
          {
            name: 'Loyer',
            amount: 1,
            kind: 'expense',
            recurrence: 'fixed',
            description: '',
          },
        ],
      });
      expect(mockRepo.findLinesByTemplateId).toHaveBeenCalledTimes(1);
    });
  });

  describe('asset link', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const assetId = '8a0f6c80-1234-4e5f-89ab-444444444444';

    const run = async (
      update: NonNullable<TemplateLinesBulkOperations['update']>[number],
    ) => {
      await useCase.execute(
        'template-1',
        { update: [update], create: [], delete: [], propagateToBudgets: false },
        mockUser,
      );
      return mockRepo.bulkApplyTemplateLineOperations.mock.calls[0][0]
        .updatedLines[0];
    };

    it('keeps the asset of an update without assetId or kind', async () => {
      const sent = await run({ id: lineId, name: 'Paie' });

      expect(sent.assetId).toBeUndefined();
    });

    it('keeps the asset when the line current kind is sent again', async () => {
      const sent = await run({ id: lineId, kind: 'income' });

      expect(sent.assetId).toBeUndefined();
    });

    it('clears the asset on a kind change without a new asset', async () => {
      const sent = await run({ id: lineId, kind: 'expense' });

      expect(sent.assetId).toBeNull();
    });

    it('writes the new asset on a kind change', async () => {
      const sent = await run({ id: lineId, kind: 'expense', assetId });

      expect(sent.assetId).toBe(assetId);
    });

    it('unlinks on an explicit null', async () => {
      const sent = await run({ id: lineId, assetId: null });

      expect(sent.assetId).toBeNull();
    });

    it('passes the asset of a created line through', async () => {
      await useCase.execute(
        'template-1',
        {
          update: [],
          create: [
            {
              name: 'Prêt auto',
              amount: 300,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              assetId,
            },
          ],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(
        mockRepo.bulkApplyTemplateLineOperations.mock.calls[0][0]
          .createdLines[0].assetId,
      ).toBe(assetId);
    });
  });

  describe('account (PUL-378)', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const compteCourantId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const sentLines = () =>
      mockRepo.bulkApplyTemplateLineOperations.mock.calls[0][0];

    it('CA22: hands a changed account to the propagating RPC, kept across a kind change', async () => {
      await useCase.execute(
        'template-1',
        {
          update: [{ id: lineId, accountId: compteCourantId }],
          create: [],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().updatedLines[0].accountId).toBe(compteCourantId);
    });

    it('PUL-388: refuses an archived account, in an update or a creation, before any write', async () => {
      const archivedId = '8a0f6c80-1234-4e5f-89ab-888888888888';
      const bulk = (operations: object) =>
        useCase.execute(
          'template-1',
          {
            update: [],
            create: [],
            delete: [],
            propagateToBudgets: false,
            ...operations,
          },
          mockUser,
        );

      await expect(
        bulk({ update: [{ id: lineId, accountId: archivedId }] }),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      await expect(
        bulk({
          create: [
            {
              name: 'Loyer',
              amount: 1,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              accountId: archivedId,
            },
          ],
        }),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
    });

    it('PUL-392: refuses to clear the account of a line whose « Versée sur » is no longer offered', async () => {
      mockRepo.findLinesByTemplateId.mockResolvedValue([
        {
          ...makeTemplateLine(lineId),
          kind: 'expense',
          accountId: compteCourantId,
          assetId: compteCourantId,
        },
      ]);

      await expect(
        useCase.execute(
          'template-1',
          {
            update: [{ id: lineId, accountId: null }],
            create: [],
            delete: [],
            propagateToBudgets: false,
          },
          mockUser,
        ),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
    });

    it('PUL-388: keeps the archived account a line already holds', async () => {
      const archivedId = '8a0f6c80-1234-4e5f-89ab-888888888888';
      mockRepo.findLinesByTemplateId.mockResolvedValue([
        { ...makeTemplateLine(lineId), accountId: archivedId },
      ]);

      await useCase.execute(
        'template-1',
        {
          update: [{ id: lineId, accountId: archivedId }],
          create: [],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().updatedLines[0].accountId).toBe(archivedId);
    });

    it('clears the account on an explicit null', async () => {
      await useCase.execute(
        'template-1',
        {
          update: [{ id: lineId, accountId: null }],
          create: [],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().updatedLines[0].accountId).toBeNull();
    });

    it('PUL-388: accepts a separated account, in an update or a creation', async () => {
      const separatedId = '8a0f6c80-1234-4e5f-89ab-777777777777';

      await useCase.execute(
        'template-1',
        {
          update: [{ id: lineId, accountId: separatedId }],
          create: [
            {
              name: 'Carreleur',
              amount: 3000,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              accountId: separatedId,
            },
          ],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().updatedLines[0].accountId).toBe(separatedId);
      expect(sentLines().createdLines[0].accountId).toBe(separatedId);
    });

    it('CA26: an update without the account leaves the key out', async () => {
      await useCase.execute(
        'template-1',
        {
          update: [{ id: lineId, kind: 'expense' }],
          create: [],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().updatedLines[0]).not.toHaveProperty('accountId');
    });

    it('passes the account of a created line through', async () => {
      await useCase.execute(
        'template-1',
        {
          update: [],
          create: [
            {
              name: 'Loyer',
              amount: 1500,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              accountId: compteCourantId,
            },
          ],
          delete: [],
          propagateToBudgets: false,
        },
        mockUser,
      );

      expect(sentLines().createdLines[0].accountId).toBe(compteCourantId);
    });
  });

  describe('propagation reach', () => {
    const createPayload: TemplateLinesBulkOperations = {
      update: [],
      create: [
        {
          name: 'Canapé',
          amount: 692.5,
          kind: 'saving',
          recurrence: 'fixed',
          description: '',
        },
      ],
      delete: [],
      propagateToBudgets: true,
    };

    beforeEach(() => {
      mockRepo.fetchFutureBudgets.mockResolvedValue([
        { id: 'budget-07-2026', month: 7, year: 2026 },
        { id: 'budget-10-2026', month: 10, year: 2026 },
        { id: 'budget-11-2026', month: 11, year: 2026 },
        { id: 'budget-01-2027', month: 1, year: 2027 },
      ]);
    });

    it('should propagate to every future budget', async () => {
      await useCase.execute('template-1', createPayload, mockUser);

      expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
        expect.objectContaining({
          budgetIds: [
            'budget-07-2026',
            'budget-10-2026',
            'budget-11-2026',
            'budget-01-2027',
          ],
        }),
      );
    });

    describe('with a month range', () => {
      const range = {
        from: { month: 10, year: 2026 },
        to: { month: 12, year: 2026 },
      };

      it('should propagate only to the budgets inside the range', async () => {
        await useCase.execute('template-1', createPayload, mockUser, range);

        expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
          expect.objectContaining({
            budgetIds: ['budget-10-2026', 'budget-11-2026'],
          }),
        );
      });

      it('should resolve savings-goal exclusions against the ranged budgets only', async () => {
        const goalId = '8a0f6c80-1234-4e5f-89ab-111111111111';

        await useCase.execute(
          'template-1',
          {
            ...createPayload,
            create: [{ ...createPayload.create![0], savingsGoalId: goalId }],
          },
          mockUser,
          range,
        );

        expect(
          mockSavingsGoalHorizon.periodsOutsideInterval,
        ).toHaveBeenCalledWith(
          [goalId],
          [
            { id: 'budget-10-2026', month: 10, year: 2026 },
            { id: 'budget-11-2026', month: 11, year: 2026 },
          ],
        );
      });

      it('should send no budget when propagation is disabled', async () => {
        await useCase.execute(
          'template-1',
          { ...createPayload, propagateToBudgets: false },
          mockUser,
          range,
        );

        expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
          expect.objectContaining({ budgetIds: [] }),
        );
      });
    });

    it('starts propagation at the active pay-day period before payday', async () => {
      const realNow = new Date();
      jest.setSystemTime(new Date(2026, 6, 4, 12));

      try {
        await useCase.execute('template-1', createPayload, {
          ...mockUser,
          payDayOfMonth: 5,
        });
      } finally {
        jest.setSystemTime(realNow);
      }

      expect(mockRepo.fetchFutureBudgets).toHaveBeenCalledWith(
        'template-1',
        mockUser.id,
        { month: 6, year: 2026 },
      );
    });

    it('resolves distinct horizons once and attaches exclusions per linked line', async () => {
      const goalA = '8a0f6c80-1234-4e5f-89ab-111111111111';
      const goalB = '8a0f6c80-1234-4e5f-89ab-222222222222';
      mockSavingsGoalHorizon.periodsOutsideInterval.mockResolvedValue(
        new Map([
          [goalA, ['budget-11-2026', 'budget-01-2027']],
          [goalB, ['budget-01-2027']],
        ]),
      );

      await useCase.execute(
        'template-1',
        {
          update: [],
          create: [
            {
              name: 'Objectif A',
              amount: 100,
              kind: 'saving',
              recurrence: 'fixed',
              description: '',
              savingsGoalId: goalA,
            },
            {
              name: 'Objectif B',
              amount: 200,
              kind: 'saving',
              recurrence: 'fixed',
              description: '',
              savingsGoalId: goalB,
            },
            {
              name: 'Objectif A bis',
              amount: 300,
              kind: 'saving',
              recurrence: 'fixed',
              description: '',
              savingsGoalId: goalA,
            },
          ],
          delete: [],
          propagateToBudgets: true,
        },
        mockUser,
      );

      expect(
        mockSavingsGoalHorizon.periodsOutsideInterval,
      ).toHaveBeenCalledWith(
        [goalA, goalB],
        [
          { id: 'budget-07-2026', month: 7, year: 2026 },
          { id: 'budget-10-2026', month: 10, year: 2026 },
          { id: 'budget-11-2026', month: 11, year: 2026 },
          { id: 'budget-01-2027', month: 1, year: 2027 },
        ],
      );
      expect(
        mockSavingsGoalHorizon.periodsOutsideInterval,
      ).toHaveBeenCalledTimes(1);
      expect(
        mockRepo.bulkApplyTemplateLineOperations.mock.calls[0]?.[0]
          .createdLines,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            savingsGoalId: goalA,
            excludedBudgetIds: ['budget-11-2026', 'budget-01-2027'],
          }),
          expect.objectContaining({
            savingsGoalId: goalB,
            excludedBudgetIds: ['budget-01-2027'],
          }),
        ]),
      );
    });

    it.each([
      {
        label: 'propagation is disabled',
        propagateToBudgets: false,
        line: {
          name: 'Goal',
          amount: 100,
          kind: 'saving' as const,
          recurrence: 'fixed' as const,
          description: '',
          savingsGoalId: '8a0f6c80-1234-4e5f-89ab-111111111111',
        },
      },
      {
        label: 'the line is not linked',
        propagateToBudgets: true,
        line: {
          name: 'Free saving',
          amount: 100,
          kind: 'saving' as const,
          recurrence: 'fixed' as const,
          description: '',
        },
      },
      {
        label: 'a non-saving line carries a forged link',
        propagateToBudgets: true,
        line: {
          name: 'Rent',
          amount: 100,
          kind: 'expense' as const,
          recurrence: 'fixed' as const,
          description: '',
          savingsGoalId: '8a0f6c80-1234-4e5f-89ab-111111111111',
        },
      },
    ])(
      'does not resolve horizons when $label',
      async ({ line, propagateToBudgets }) => {
        await useCase.execute(
          'template-1',
          {
            update: [],
            create: [line],
            delete: [],
            propagateToBudgets,
          },
          mockUser,
        );

        expect(
          mockSavingsGoalHorizon.periodsOutsideInterval,
        ).not.toHaveBeenCalled();
      },
    );
  });

  describe('failed recalculation', () => {
    const buildPropagationPayload = (): TemplateLinesBulkOperations => ({
      update: [
        {
          id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
          name: 'Updated Salaire',
          amount: 5500,
          kind: 'income',
          recurrence: 'fixed',
          description: '',
        },
      ],
      create: [],
      delete: [],
      propagateToBudgets: true,
    });

    it('reports a recalculation that fails after the write', async () => {
      mockBudgetRecalculation.recalculate.mockRejectedValueOnce(
        new Error('DB unreachable'),
      );

      try {
        await useCase.execute(
          'template-1',
          buildPropagationPayload(),
          mockUser,
        );
        throw new Error('expected to throw');
      } catch (error) {
        expect((error as { code?: string }).code).toBe(
          'ERR_TEMPLATE_UPDATE_FAILED',
        );
      }
    });
  });

  describe('counterpart (PUL-392)', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const livretId = '8a0f6c80-1234-4e5f-89ab-555555555555';
    const bulk = (operations: object) =>
      useCase.execute(
        'template-1',
        {
          update: [],
          create: [],
          delete: [],
          propagateToBudgets: false,
          ...operations,
        },
        mockUser,
      );

    it('refuses a creation or an update the list does not offer, before any write, even without any account', async () => {
      await expect(
        bulk({
          create: [
            {
              name: 'Courses',
              amount: 1,
              kind: 'expense',
              recurrence: 'fixed',
              description: '',
              assetId: livretId,
            },
          ],
        }),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      await expect(
        bulk({ update: [{ id: lineId, kind: 'expense', assetId: livretId }] }),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
    });

    it('accepts a creation « Versée sur » a separated account', async () => {
      const separatedId = '8a0f6c80-1234-4e5f-89ab-777777777777';

      await bulk({
        create: [
          {
            name: 'Courses',
            amount: 100,
            kind: 'expense',
            recurrence: 'fixed',
            description: '',
            assetId: separatedId,
          },
        ],
      });

      expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalled();
    });

    it('accepts « Aucun » with a counterpart that only « Aucun » offers', async () => {
      const chantierId = '8a0f6c80-1234-4e5f-89ab-777777777777';
      mockRepo.findLinesByTemplateId.mockResolvedValue([
        { ...makeTemplateLine(lineId), kind: 'expense', accountId: chantierId },
      ]);

      await bulk({
        update: [{ id: lineId, accountId: null, assetId: chantierId }],
      });

      expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalled();
    });

    it('keeps a stored choice the list no longer offers, without reading any account', async () => {
      mockRepo.findLinesByTemplateId.mockResolvedValue([
        { ...makeTemplateLine(lineId), kind: 'expense', assetId: livretId },
      ]);

      await bulk({
        update: [{ id: lineId, name: 'Courses', assetId: livretId }],
      });

      expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalled();
      expect(mockUserRepo.findSideAccounts).not.toHaveBeenCalled();
    });
  });
});
