import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { periodIndex, type BudgetLineSpreadCreate } from 'pulpe-shared';
import { CreateBudgetLineSpreadUseCase } from './create-budget-line-spread.use-case';
import { ClientKeyAlreadyUsedError } from '../domain/client-key-already-used.error';
import type {
  BudgetLine,
  BudgetLineCreateInput,
} from '../domain/budget-line.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const makeLine = (
  input: BudgetLineCreateInput,
  spreadGroupId: string,
  idx: number,
) =>
  aBudgetLine({
    id: `line-${idx}`,
    budgetId: input.budgetId,
    savingsGoalId: input.savingsGoalId ?? null,
    assetId: input.assetId ?? null,
    spreadGroupId,
    name: input.name,
    amount: input.amount,
    originalAmount: input.originalAmount ?? null,
    originalCurrency: input.originalCurrency ?? null,
    targetCurrency: input.targetCurrency ?? null,
    exchangeRate: input.exchangeRate ?? null,
    kind: input.kind,
    recurrence: input.recurrence,
  });

const makeDto = (
  overrides: Partial<BudgetLineSpreadCreate> = {},
): BudgetLineSpreadCreate => ({
  name: 'Prime assurance',
  kind: 'expense',
  mode: 'perMonth',
  perMonthAmount: 100,
  months: [
    { year: 2026, month: 1 },
    { year: 2026, month: 2 },
    { year: 2026, month: 3 },
  ],
  ...overrides,
});

const ARCHIVED_ID = '8a0f6c80-1234-4e5f-89ab-888888888888';

const mapAllPeriods = (
  periods: { month: number; year: number }[],
): Map<number, string> =>
  new Map(periods.map((p) => [periodIndex(p), `b-${p.month}-${p.year}`]));

function build() {
  const captured: { spreadGroupId: string; inputs: BudgetLineCreateInput[] }[] =
    [];
  const spreadDb: Map<string, BudgetLine[]> = new Map();
  const mockRepo = {
    createSpread: mock(
      (spreadGroupId: string, inputs: BudgetLineCreateInput[]) => {
        captured.push({ spreadGroupId, inputs });
        if (spreadDb.has(spreadGroupId)) {
          return Promise.reject(new ClientKeyAlreadyUsedError(spreadGroupId));
        }
        const lines = inputs.map((input, idx) =>
          makeLine(input, spreadGroupId, idx),
        );
        spreadDb.set(spreadGroupId, lines);
        return Promise.resolve(lines);
      },
    ),
    findBudgetLinesBySpreadGroupId: mock((spreadGroupId: string) =>
      Promise.resolve(spreadDb.get(spreadGroupId) ?? []),
    ),
  };
  const mockProvisioning = {
    ensureBudgetsForPeriods: mock(
      (periods: { month: number; year: number }[]) =>
        Promise.resolve({
          budgetIdByPeriod: mapAllPeriods(periods),
          createdBudgets: [],
          skippedMonths: [] as { month: number; year: number }[],
        }),
    ),
  };
  const mockTemplateRepo = {
    findDefaultTemplateId: mock().mockResolvedValue('template-1'),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const logInfo = mock();
  const mockUserRepo = {
    findDefaultAccountId: mock().mockResolvedValue(null),
    findSideAccounts: mock().mockResolvedValue([
      {
        id: '8a0f6c80-1234-4e5f-89ab-444444444444',
        direction: 'owe',
        archivedAt: null,
        separatedFromBudget: false,
      },
      {
        id: '8a0f6c80-1234-4e5f-89ab-777777777777',
        direction: 'own',
        archivedAt: null,
        separatedFromBudget: false,
      },
      {
        id: '8a0f6c80-1234-4e5f-89ab-555555555555',
        direction: 'own',
        archivedAt: null,
        separatedFromBudget: true,
      },
      {
        id: ARCHIVED_ID,
        direction: 'own',
        archivedAt: '2026-10-01T00:00:00.000Z',
        separatedFromBudget: false,
      },
    ]),
  };
  const useCase = new CreateBudgetLineSpreadUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockProvisioning as unknown as EnsureBudgetsForPeriodsUseCase,
    mockTemplateRepo as unknown as SupabaseBudgetTemplateRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    mockUserRepo as unknown as SupabaseUserRepository,
    { ...createMockPinoLogger(), info: logInfo },
  );
  return {
    captured,
    spreadDb,
    mockRepo,
    mockProvisioning,
    mockTemplateRepo,
    mockBudget,
    logInfo,
    mockUserRepo,
    useCase,
  };
}

describe('CreateBudgetLineSpreadUseCase', () => {
  it('should fan out one one_off line per tranche sharing a single spread group', async () => {
    const { captured, mockRepo, useCase } = build();

    const result = await useCase.execute(makeDto(), mockUser);

    expect(result.lines).toHaveLength(3);
    expect(mockRepo.createSpread).toHaveBeenCalledTimes(1);
    const { spreadGroupId, inputs } = captured[0];
    expect(spreadGroupId).toMatch(/[0-9a-f-]{36}/);
    expect(inputs).toHaveLength(3);
    expect(inputs.every((i) => i.recurrence === 'one_off')).toBe(true);
    expect(inputs.every((i) => i.savingsGoalId === null)).toBe(true);
    expect(result.lines.every((l) => l.spreadGroupId === spreadGroupId)).toBe(
      true,
    );
  });

  it('should recalculate every touched budget once', async () => {
    const { mockBudget, useCase } = build();

    await useCase.execute(makeDto(), mockUser);

    expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    expect(mockBudget.recalculate.mock.calls[0][0]).toHaveLength(3);
  });

  it('should NOT redistribute amounts across deselected months', async () => {
    const { captured, useCase } = build();

    const dto = makeDto({
      months: [
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
        { year: 2026, month: 4 },
      ],
    });

    await useCase.execute(dto, mockUser);

    const { inputs } = captured[0];
    expect(inputs).toHaveLength(3);
    expect(inputs.every((i) => i.amount === 100)).toBe(true);
    expect(inputs.some((i) => i.budgetId === 'b-3-2026')).toBe(false);
    expect(inputs.map((i) => i.budgetId)).toEqual([
      'b-1-2026',
      'b-2-2026',
      'b-4-2026',
    ]);
  });

  it('should skip months with no budget and no default template', async () => {
    const { captured, mockProvisioning, mockTemplateRepo, useCase } = build();
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue(null);
    mockProvisioning.ensureBudgetsForPeriods.mockResolvedValue({
      budgetIdByPeriod: mapAllPeriods([{ month: 1, year: 2026 }]),
      createdBudgets: [],
      skippedMonths: [{ month: 2, year: 2026 }],
    });

    const dto = makeDto({
      months: [
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
      ],
    });

    const result = await useCase.execute(dto, mockUser);

    expect(captured[0].inputs).toHaveLength(1);
    expect(captured[0].inputs[0].budgetId).toBe('b-1-2026');
    expect(result.skippedMonths).toEqual([{ month: 2, year: 2026 }]);
  });

  it('should give overlapping spreads distinct spread group ids', async () => {
    const { captured, useCase } = build();

    await useCase.execute(makeDto(), mockUser);
    await useCase.execute(makeDto(), mockUser);

    expect(captured[0].spreadGroupId).not.toBe(captured[1].spreadGroupId);
  });

  it('should freeze a single exchange rate and replicate the original amount across all tranches', async () => {
    const { captured, useCase } = build();

    const dto = makeDto({
      perMonthAmount: 96,
      originalCurrency: 'EUR',
      targetCurrency: 'CHF',
      exchangeRate: 0.96,
      perMonthOriginalAmount: 100,
      months: [
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
      ],
    });

    await useCase.execute(dto, mockUser);

    const { inputs } = captured[0];
    // Every row carries the identical frozen FX quadruplet — this is what the
    // per-row DB `fx_metadata_coherent` CHECK requires across the spread group.
    expect(inputs.every((i) => i.originalAmount === 100)).toBe(true);
    expect(inputs.every((i) => i.exchangeRate === 0.96)).toBe(true);
    expect(inputs.every((i) => i.originalCurrency === 'EUR')).toBe(true);
    expect(inputs.every((i) => i.targetCurrency === 'CHF')).toBe(true);
  });

  it('should keep the savings-goal link on every per-month saving tranche', async () => {
    const { captured, useCase } = build();

    await useCase.execute(
      makeDto({ kind: 'saving', savingsGoalId: 'goal-1' }),
      mockUser,
    );

    const { inputs } = captured[0];
    expect(inputs.every((i) => i.kind === 'saving')).toBe(true);
    expect(inputs.every((i) => i.recurrence === 'one_off')).toBe(true);
    expect(inputs.every((i) => i.savingsGoalId === 'goal-1')).toBe(true);
  });

  it('should carry the asset link on every tranche', async () => {
    const { captured, useCase } = build();

    const assetId = '8a0f6c80-1234-4e5f-89ab-444444444444';

    await useCase.execute(makeDto({ assetId }), mockUser);

    expect(captured[0].inputs).toHaveLength(3);
    expect(captured[0].inputs.every((i) => i.assetId === assetId)).toBe(true);
  });

  it('CA23: gives every occurrence of a spread expense the same account (300 on Revolut over 3 months)', async () => {
    const { captured, useCase } = build();

    const revolutId = '8a0f6c80-1234-4e5f-89ab-555555555555';

    await useCase.execute(makeDto({ accountId: revolutId }), mockUser);
    await useCase.execute(makeDto(), mockUser);

    expect(captured[0].inputs.map((i) => i.accountId)).toEqual([
      revolutId,
      revolutId,
      revolutId,
    ]);
    expect(captured[1].inputs.every((i) => i.accountId === null)).toBe(true);
  });

  it('PUL-388: refuses an archived account before creating any occurrence', async () => {
    const { captured, useCase } = build();

    await expect(
      useCase.execute(makeDto({ accountId: ARCHIVED_ID }), mockUser),
    ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
    expect(captured).toHaveLength(0);
  });

  it('CA32: a spread created without account gives every occurrence the default, « Aucun » none', async () => {
    const { captured, mockUserRepo, useCase } = build();

    const compteCourantId = '8a0f6c80-1234-4e5f-89ab-666666666666';
    mockUserRepo.findDefaultAccountId.mockResolvedValue(compteCourantId);

    await useCase.execute(makeDto(), mockUser);
    await useCase.execute(makeDto({ accountId: null }), mockUser);

    expect(
      captured[0].inputs.every((i) => i.accountId === compteCourantId),
    ).toBe(true);
    expect(captured[1].inputs.every((i) => i.accountId === null)).toBe(true);
  });

  it('CA45: a spread Épargne « Versée sur » the default account stays without account', async () => {
    const { captured, mockUserRepo, useCase } = build();

    const livretId = '8a0f6c80-1234-4e5f-89ab-777777777777';
    mockUserRepo.findDefaultAccountId.mockResolvedValue(livretId);

    await useCase.execute(
      makeDto({ kind: 'saving', assetId: livretId }),
      mockUser,
    );

    expect(captured[0].inputs.every((i) => i.accountId === null)).toBe(true);
  });

  it('should discard a forged savings-goal link on expense tranches', async () => {
    const { captured, useCase } = build();

    await useCase.execute(makeDto({ savingsGoalId: 'goal-1' }), mockUser);

    expect(captured[0].inputs.every((i) => i.savingsGoalId === null)).toBe(
      true,
    );
  });

  it('answers a failed write with the creation error, the balances untouched', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockRepo.createSpread.mockRejectedValue(new Error('rpc boom'));

    await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_CREATE_FAILED',
      cause: { message: 'rpc boom' },
    });
    expect(mockBudget.recalculate).not.toHaveBeenCalled();
  });

  it('reports a recalculation that fails after the write as a partial failure', async () => {
    const { mockRepo, mockBudget, useCase } = build();
    mockBudget.recalculate.mockRejectedValue(new Error('recalculation failed'));

    await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
      code: 'ERR_BUDGET_LINE_SPREAD_RECALCULATION_FAILED',
      cause: { message: 'recalculation failed' },
      loggingContext: {
        operation: 'budgetLine.spread.recalcAfterCommit',
        severity: 'critical',
        partialFailure: true,
        affectedBudgetIds: ['b-1-2026', 'b-2-2026', 'b-3-2026'],
      },
    });
    expect(mockRepo.createSpread).toHaveBeenCalledTimes(1);
  });

  describe('total mode', () => {
    const makeTotalDto = (
      overrides: Partial<BudgetLineSpreadCreate> = {},
    ): BudgetLineSpreadCreate =>
      makeDto({ mode: 'total', perMonthAmount: undefined, ...overrides });

    it('should divide the typed total cents-preserving so the inserted amounts sum to it', async () => {
      const { captured, useCase } = build();

      const dto = makeTotalDto({
        totalAmount: 100,
        months: [
          { year: 2026, month: 1 },
          { year: 2026, month: 2 },
          { year: 2026, month: 3 },
        ],
      });

      await useCase.execute(dto, mockUser);

      const { inputs } = captured[0];
      expect(inputs.map((i) => i.amount)).toEqual([33.34, 33.33, 33.33]);
      const sum = inputs.reduce((acc, i) => acc + i.amount, 0);
      expect(Math.round(sum * 100) / 100).toBe(100);
    });

    it('should keep the savings-goal link on every total-mode saving tranche', async () => {
      const { captured, useCase } = build();

      await useCase.execute(
        makeTotalDto({
          kind: 'saving',
          savingsGoalId: 'goal-1',
          totalAmount: 100,
        }),
        mockUser,
      );

      expect(
        captured[0].inputs.every((i) => i.savingsGoalId === 'goal-1'),
      ).toBe(true);
    });

    it('should split the FX original total and freeze the same rate quadruplet on every row', async () => {
      const { captured, useCase } = build();

      const dto = makeTotalDto({
        totalAmount: 96,
        totalOriginalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.96,
        months: [
          { year: 2026, month: 1 },
          { year: 2026, month: 2 },
          { year: 2026, month: 3 },
        ],
      });

      await useCase.execute(dto, mockUser);

      const { inputs } = captured[0];
      const sumOriginal = inputs.reduce(
        (acc, i) => acc + (i.originalAmount ?? 0),
        0,
      );
      expect(Math.round(sumOriginal * 100) / 100).toBe(100);
      expect(inputs.every((i) => i.exchangeRate === 0.96)).toBe(true);
      expect(inputs.every((i) => i.originalCurrency === 'EUR')).toBe(true);
      expect(inputs.every((i) => i.targetCurrency === 'CHF')).toBe(true);
    });

    it('refuses the whole spread and names every month that cannot have a budget', async () => {
      const { mockRepo, mockProvisioning, useCase } = build();
      mockProvisioning.ensureBudgetsForPeriods.mockResolvedValue({
        budgetIdByPeriod: mapAllPeriods([{ month: 1, year: 2026 }]),
        createdBudgets: [],
        skippedMonths: [
          { month: 2, year: 2026 },
          { month: 3, year: 2026 },
        ],
      });

      const dto = makeTotalDto({
        totalAmount: 100,
        months: [
          { year: 2026, month: 1 },
          { year: 2026, month: 2 },
          { year: 2026, month: 3 },
        ],
      });

      await expect(useCase.execute(dto, mockUser)).rejects.toMatchObject({
        code: 'ERR_BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE',
        details: {
          months: [
            { month: 2, year: 2026 },
            { month: 3, year: 2026 },
          ],
        },
      });
      expect(mockRepo.createSpread).not.toHaveBeenCalled();
    });
  });

  describe('idempotency / replay', () => {
    const idempotencyKey = 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

    it('uses the client-supplied spreadGroupId as the spread group key', async () => {
      const { captured, useCase } = build();

      await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );

      expect(captured[0].spreadGroupId).toBe(idempotencyKey);
    });

    it('replays the same group on retry instead of creating a second one', async () => {
      const { spreadDb, mockRepo, logInfo, useCase } = build();

      const first = await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );
      const second = await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );

      expect(second.spreadGroupId).toBe(idempotencyKey);
      expect(second.lines.map((l) => l.id)).toEqual(
        first.lines.map((l) => l.id),
      );
      // The retry's createSpread tripped the dup-group guard; the replay then
      // read the existing lines back — no second group was created.
      expect(mockRepo.createSpread).toHaveBeenCalledTimes(2);
      expect(mockRepo.findBudgetLinesBySpreadGroupId).toHaveBeenCalledTimes(1);
      expect(spreadDb.size).toBe(1);
      expect(spreadDb.get(idempotencyKey)).toHaveLength(3);
      expect(logInfo.mock.calls.map(([context]) => context)).toEqual([
        {
          userId: mockUser.id,
          spreadGroupId: idempotencyKey,
          linesCreated: 3,
          budgetsCreated: 0,
          skippedMonths: 0,
          operation: 'budgetLine.spread',
        },
        {
          userId: mockUser.id,
          spreadGroupId: idempotencyKey,
          linesReplayed: 3,
          operation: 'budgetLine.spread.replay',
        },
      ]);
    });

    it('re-runs the idempotent recalculation on replay to heal a stale balance', async () => {
      const { mockBudget, useCase } = build();

      await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );
      mockBudget.recalculate.mockClear();

      await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );

      expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    });

    it('heals the bug: first attempt commits but recalc throws, retry then succeeds without duplicating', async () => {
      const { spreadDb, mockRepo, mockBudget, useCase } = build();

      // Attempt 1: createSpread commits the group, then recalc throws → 500.
      mockBudget.recalculate.mockRejectedValueOnce(new Error('recalc boom'));

      await expect(
        useCase.execute(makeDto({ spreadGroupId: idempotencyKey }), mockUser),
      ).rejects.toMatchObject({
        code: 'ERR_BUDGET_LINE_SPREAD_RECALCULATION_FAILED',
      });
      // The lines committed despite the failed recalc (orphaned, group present).
      expect(spreadDb.get(idempotencyKey)).toHaveLength(3);

      // Retry with the SAME key: dup-group guard → replay, recalc now succeeds.
      const result = await useCase.execute(
        makeDto({ spreadGroupId: idempotencyKey }),
        mockUser,
      );

      expect(result.spreadGroupId).toBe(idempotencyKey);
      expect(result.lines).toHaveLength(3);
      expect(mockRepo.createSpread).toHaveBeenCalledTimes(2);
      expect(spreadDb.size).toBe(1);
    });

    it('surfaces a conflict (no fabricated success) when the existing group is not the caller’s', async () => {
      const { mockRepo, useCase } = build();

      // Group exists at the DB level (guard fires) but RLS hides its rows from
      // this caller → the replay fetch is empty → must NOT pretend success.
      mockRepo.createSpread.mockRejectedValue(
        new ClientKeyAlreadyUsedError(idempotencyKey),
      );
      mockRepo.findBudgetLinesBySpreadGroupId.mockResolvedValue([]);

      await expect(
        useCase.execute(makeDto({ spreadGroupId: idempotencyKey }), mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUDGET_LINE_ALREADY_SPREAD' });
    });

    it('does not replay a dup-group error when the client supplied no idempotency key', async () => {
      const { mockRepo, useCase } = build();
      mockRepo.createSpread.mockRejectedValue(
        new ClientKeyAlreadyUsedError('server-generated'),
      );

      await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
        code: 'ERR_BUDGET_LINE_CREATE_FAILED',
      });
      expect(mockRepo.findBudgetLinesBySpreadGroupId).not.toHaveBeenCalled();
    });
  });

  describe('counterpart (PUL-392)', () => {
    const livretId = '8a0f6c80-1234-4e5f-89ab-777777777777';

    it('refuses a Dépense « Versée sur » an account of the budget and writes nothing', async () => {
      const { captured, useCase } = build();

      await expect(
        useCase.execute(makeDto({ assetId: livretId }), mockUser),
      ).rejects.toMatchObject({ code: 'ERR_BUSINESS_RULE_VIOLATION' });
      expect(captured).toHaveLength(0);
    });

    it('accepts an Épargne « Versée sur » the same account', async () => {
      const { captured, useCase } = build();

      await useCase.execute(
        makeDto({ kind: 'saving', assetId: livretId }),
        mockUser,
      );

      expect(captured[0].inputs.every((i) => i.assetId === livretId)).toBe(
        true,
      );
    });
  });
});
