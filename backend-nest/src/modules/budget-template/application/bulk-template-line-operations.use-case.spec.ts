import { describe, it, expect, mock, setSystemTime } from 'bun:test';
import { BulkTemplateLineOperationsUseCase } from './bulk-template-line-operations.use-case';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import type { CurrencyService } from '@modules/currency/currency.service';
import type { TemplateLinesBulkOperations } from 'pulpe-shared';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aTemplateLine } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const makeTemplateLine = (id: string) =>
  aTemplateLine({ id, name: 'Salaire', amount: 5000, kind: 'income' });

function build(futureBudgets = [{ id: 'budget-1', month: 6, year: 2026 }]) {
  const mockRepo = {
    validateAccess: mock().mockResolvedValue(undefined),
    fetchFutureBudgets: mock().mockResolvedValue(futureBudgets),
    findLinesByTemplateId: mock().mockResolvedValue([
      makeTemplateLine('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'),
    ]),
    bulkApplyTemplateLineOperations: mock().mockResolvedValue({
      affectedBudgetIds: ['budget-1'],
      updatedLines: [makeTemplateLine('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d')],
      createdLines: [makeTemplateLine('line-new-1')],
    }),
  };
  const mockUserRepo = {
    findSideAccounts: mock().mockResolvedValue([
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
  const mockCurrency = {
    overrideExchangeRate: mock().mockImplementation((dto) =>
      Promise.resolve(dto),
    ),
  };
  const mockBudgetRecalculation = {
    recalculate: mock().mockResolvedValue(undefined),
  };
  const mockSavingsGoalHorizon = {
    periodsOutsideInterval: mock().mockResolvedValue(new Map()),
  };
  const useCase = new BulkTemplateLineOperationsUseCase(
    mockRepo as unknown as SupabaseBudgetTemplateRepository,
    mockUserRepo as unknown as SupabaseUserRepository,
    mockCurrency as unknown as CurrencyService,
    mockBudgetRecalculation as unknown as RecalculateBudgetBalancesUseCase,
    mockSavingsGoalHorizon as unknown as Pick<
      SupabaseBudgetRepository,
      'periodsOutsideInterval'
    >,
    createMockPinoLogger(),
  );
  const bulk = (
    operations: Partial<TemplateLinesBulkOperations>,
    range?: Parameters<BulkTemplateLineOperationsUseCase['execute']>[3],
  ) =>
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
      range,
    );
  const sentLines = () =>
    mockRepo.bulkApplyTemplateLineOperations.mock.calls[0][0];
  const run = async (
    update: NonNullable<TemplateLinesBulkOperations['update']>[number],
  ) => {
    await bulk({ update: [update] });
    return sentLines().updatedLines[0];
  };
  return {
    mockRepo,
    mockUserRepo,
    mockCurrency,
    mockBudgetRecalculation,
    mockSavingsGoalHorizon,
    useCase,
    bulk,
    sentLines,
    run,
  };
}

describe('BulkTemplateLineOperationsUseCase — atomicity', () => {
  it('writes every update and creation in one RPC', async () => {
    const { mockRepo, mockCurrency, bulk } = build();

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

    await bulk(payload);

    expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledTimes(1);
    expect(mockCurrency.overrideExchangeRate).toHaveBeenCalledTimes(2);
  });

  it('propagates a failure of the bulk RPC to the caller', async () => {
    const { mockRepo, mockBudgetRecalculation, bulk } = build();

    const rpcError = new Error(
      'RPC apply_template_line_operations_with_tags failed',
    );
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

    await expect(bulk(payload)).rejects.toThrow(
      'RPC apply_template_line_operations_with_tags failed',
    );
    expect(mockBudgetRecalculation.recalculate).not.toHaveBeenCalled();
  });

  it('returns updated and created entities from the atomic bulk RPC result', async () => {
    const { bulk } = build();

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

    const result = await bulk(payload);

    expect(result.updatedLines).toHaveLength(1);
    expect(result.updatedLines[0].id).toBe(
      'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    );
    expect(result.createdLines).toHaveLength(1);
    expect(result.createdLines[0].id).toBe('line-new-1');
    expect(result.propagation.affectedBudgetIds).toEqual(['budget-1']);
  });

  it('writes nothing in a template the caller cannot access', async () => {
    const { mockRepo, useCase } = build();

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
    const { mockRepo, bulk } = build();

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

    await bulk(payload);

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
    const { mockRepo, mockSavingsGoalHorizon, bulk } = build();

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

    await bulk(payload);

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
        const { mockRepo, mockUserRepo, bulk } = build();

        await expect(
          bulk({ propagateToBudgets: true, ...operations }),
        ).rejects.toMatchObject({
          code: 'ERR_TEMPLATE_LINE_NOT_FOUND',
        });
        expect(mockUserRepo.findSideAccounts).not.toHaveBeenCalled();
        expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
      },
    );

    it('reads them once for several updates and deletes, and not at all for a creation', async () => {
      const { mockRepo, bulk } = build();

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

    it('keeps the asset of an update without assetId or kind', async () => {
      const { run } = build();

      const sent = await run({ id: lineId, name: 'Paie' });

      expect(sent.assetId).toBeUndefined();
    });

    it('keeps the asset when the line current kind is sent again', async () => {
      const { run } = build();

      const sent = await run({ id: lineId, kind: 'income' });

      expect(sent.assetId).toBeUndefined();
    });

    it('clears the asset on a kind change without a new asset', async () => {
      const { run } = build();

      const sent = await run({ id: lineId, kind: 'expense' });

      expect(sent.assetId).toBeNull();
    });

    it('writes the new asset on a kind change', async () => {
      const { run } = build();

      const sent = await run({ id: lineId, kind: 'expense', assetId });

      expect(sent.assetId).toBe(assetId);
    });

    it('unlinks on an explicit null', async () => {
      const { run } = build();

      const sent = await run({ id: lineId, assetId: null });

      expect(sent.assetId).toBeNull();
    });

    it('passes the asset of a created line through', async () => {
      const { bulk, sentLines } = build();

      await bulk({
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
      });

      expect(sentLines().createdLines[0].assetId).toBe(assetId);
    });
  });

  describe('account (PUL-378)', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const compteCourantId = '8a0f6c80-1234-4e5f-89ab-555555555555';

    it('CA22: hands a changed account to the propagating RPC, kept across a kind change', async () => {
      const { bulk, sentLines } = build();

      await bulk({ update: [{ id: lineId, accountId: compteCourantId }] });

      expect(sentLines().updatedLines[0].accountId).toBe(compteCourantId);
    });

    it('PUL-388: refuses an archived account, in an update or a creation, before any write', async () => {
      const { mockRepo, bulk } = build();

      const archivedId = '8a0f6c80-1234-4e5f-89ab-888888888888';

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
      const { mockRepo, bulk } = build();

      mockRepo.findLinesByTemplateId.mockResolvedValue([
        {
          ...makeTemplateLine(lineId),
          kind: 'expense',
          accountId: compteCourantId,
          assetId: compteCourantId,
        },
      ]);

      await expect(
        bulk({ update: [{ id: lineId, accountId: null }] }),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(mockRepo.bulkApplyTemplateLineOperations).not.toHaveBeenCalled();
    });

    it('PUL-388: keeps the archived account a line already holds', async () => {
      const { mockRepo, bulk, sentLines } = build();

      const archivedId = '8a0f6c80-1234-4e5f-89ab-888888888888';
      mockRepo.findLinesByTemplateId.mockResolvedValue([
        { ...makeTemplateLine(lineId), accountId: archivedId },
      ]);

      await bulk({ update: [{ id: lineId, accountId: archivedId }] });

      expect(sentLines().updatedLines[0].accountId).toBe(archivedId);
    });

    it('clears the account on an explicit null', async () => {
      const { bulk, sentLines } = build();

      await bulk({ update: [{ id: lineId, accountId: null }] });

      expect(sentLines().updatedLines[0].accountId).toBeNull();
    });

    it('PUL-388: accepts a separated account, in an update or a creation', async () => {
      const { bulk, sentLines } = build();

      const separatedId = '8a0f6c80-1234-4e5f-89ab-777777777777';

      await bulk({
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
      });

      expect(sentLines().updatedLines[0].accountId).toBe(separatedId);
      expect(sentLines().createdLines[0].accountId).toBe(separatedId);
    });

    it('CA26: an update without the account leaves the key out', async () => {
      const { bulk, sentLines } = build();

      await bulk({ update: [{ id: lineId, kind: 'expense' }] });

      expect(sentLines().updatedLines[0]).not.toHaveProperty('accountId');
    });

    it('passes the account of a created line through', async () => {
      const { bulk, sentLines } = build();

      await bulk({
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
      });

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

    const futureBudgets = [
      { id: 'budget-07-2026', month: 7, year: 2026 },
      { id: 'budget-10-2026', month: 10, year: 2026 },
      { id: 'budget-11-2026', month: 11, year: 2026 },
      { id: 'budget-01-2027', month: 1, year: 2027 },
    ];

    it('should propagate to every future budget', async () => {
      const { mockRepo, bulk } = build(futureBudgets);

      await bulk(createPayload);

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
        const { mockRepo, bulk } = build(futureBudgets);

        await bulk(createPayload, range);

        expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
          expect.objectContaining({
            budgetIds: ['budget-10-2026', 'budget-11-2026'],
          }),
        );
      });

      it('should resolve savings-goal exclusions against the ranged budgets only', async () => {
        const { mockSavingsGoalHorizon, bulk } = build(futureBudgets);

        const goalId = '8a0f6c80-1234-4e5f-89ab-111111111111';

        await bulk(
          {
            ...createPayload,
            create: [{ ...createPayload.create![0], savingsGoalId: goalId }],
          },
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
        const { mockRepo, bulk } = build(futureBudgets);

        await bulk({ ...createPayload, propagateToBudgets: false }, range);

        expect(mockRepo.bulkApplyTemplateLineOperations).toHaveBeenCalledWith(
          expect.objectContaining({ budgetIds: [] }),
        );
      });
    });

    it('starts propagation at the active pay-day period before payday', async () => {
      const { mockRepo, useCase } = build(futureBudgets);

      const realNow = new Date();
      setSystemTime(new Date(2026, 6, 4, 12));

      try {
        await useCase.execute('template-1', createPayload, {
          ...mockUser,
          payDayOfMonth: 5,
        });
      } finally {
        setSystemTime(realNow);
      }

      expect(mockRepo.fetchFutureBudgets).toHaveBeenCalledWith(
        'template-1',
        mockUser.id,
        { month: 6, year: 2026 },
      );
    });

    it('resolves distinct horizons once and attaches exclusions per linked line', async () => {
      const { mockRepo, mockSavingsGoalHorizon, bulk } = build(futureBudgets);

      const goalA = '8a0f6c80-1234-4e5f-89ab-111111111111';
      const goalB = '8a0f6c80-1234-4e5f-89ab-222222222222';
      mockSavingsGoalHorizon.periodsOutsideInterval.mockResolvedValue(
        new Map([
          [goalA, ['budget-11-2026', 'budget-01-2027']],
          [goalB, ['budget-01-2027']],
        ]),
      );

      await bulk({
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
        propagateToBudgets: true,
      });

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
        const { mockSavingsGoalHorizon, bulk } = build(futureBudgets);

        await bulk({ create: [line], propagateToBudgets });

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
      const { mockBudgetRecalculation, bulk } = build();

      mockBudgetRecalculation.recalculate.mockRejectedValueOnce(
        new Error('DB unreachable'),
      );

      await expect(bulk(buildPropagationPayload())).rejects.toMatchObject({
        code: 'ERR_TEMPLATE_UPDATE_FAILED',
      });
    });
  });

  describe('counterpart (PUL-392)', () => {
    const lineId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
    const livretId = '8a0f6c80-1234-4e5f-89ab-555555555555';

    it('refuses a creation or an update the list does not offer, before any write, even without any account', async () => {
      const { mockRepo, bulk } = build();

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
      const { mockRepo, bulk } = build();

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
      const { mockRepo, bulk } = build();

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
      const { mockRepo, mockUserRepo, bulk } = build();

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
