import { describe, it, expect, mock } from 'bun:test';
import type { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import type { ResolveNextMonthBudgetUseCase } from '@modules/budget/application/resolve-next-month-budget.use-case';
import type { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import {
  periodIndex,
  type BudgetLineSavingsWithdrawalCreate,
} from 'pulpe-shared';
import { CreateSavingsWithdrawalUseCase } from './create-savings-withdrawal.use-case';
import { ClientKeyAlreadyUsedError } from '../domain/client-key-already-used.error';
import type {
  BudgetLine,
  BudgetLineCreateInput,
  SavingsWithdrawalPairInputs,
} from '../domain/budget-line.entity';
import {
  createMockPinoLogger,
  createMockAuthenticatedUser,
} from '@/test/test-mocks';
import { aBudgetLine } from '@/test/builders';

const mockUser = createMockAuthenticatedUser();

const SOURCE_BUDGET_ID = 'budget-july';
const REPAYMENT_BUDGET_ID = 'b-8-2026';

const makeLine = (input: BudgetLineCreateInput, groupId: string, idx: number) =>
  aBudgetLine({
    id: `line-${idx}`,
    budgetId: input.budgetId,
    savingsWithdrawalGroupId: groupId,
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
  overrides: Partial<BudgetLineSavingsWithdrawalCreate> = {},
): BudgetLineSavingsWithdrawalCreate => ({
  budgetId: SOURCE_BUDGET_ID,
  amount: 280,
  incomeName: 'Mon épargne',
  savingName: 'Remettre sur ton épargne',
  ...overrides,
});

function build() {
  const captured: { groupId: string; inputs: SavingsWithdrawalPairInputs }[] =
    [];
  const pairDb: Map<string, BudgetLine[]> = new Map();
  const mockRepo = {
    createSavingsWithdrawalPair: mock(
      (groupId: string, inputs: SavingsWithdrawalPairInputs) => {
        captured.push({ groupId, inputs });
        if (pairDb.has(groupId)) {
          return Promise.reject(new ClientKeyAlreadyUsedError(groupId));
        }
        const lines = [
          makeLine(inputs.income, groupId, 1),
          makeLine(inputs.saving, groupId, 2),
        ];
        pairDb.set(groupId, lines);
        return Promise.resolve(lines);
      },
    ),
    findBySavingsWithdrawalGroupId: mock((groupId: string) =>
      Promise.resolve(pairDb.get(groupId) ?? []),
    ),
  };
  const mockProvisioning = {
    ensureBudgetsForPeriods: mock(
      (periods: { month: number; year: number }[]) =>
        Promise.resolve({
          budgetIdByPeriod: new Map(
            periods.map((p) => [periodIndex(p), REPAYMENT_BUDGET_ID]),
          ),
          createdBudgets: [] as unknown[],
          skippedMonths: [] as { month: number; year: number }[],
        }),
    ),
  };
  const mockPeriodLookup = {
    findNextMonthPeriod: mock().mockResolvedValue({ month: 8, year: 2026 }),
  };
  const mockTemplateRepo = {
    findDefaultTemplateId: mock().mockResolvedValue('template-1'),
  };
  const mockBudget = { recalculate: mock().mockResolvedValue(undefined) };
  const logInfo = mock();
  const useCase = new CreateSavingsWithdrawalUseCase(
    mockRepo as unknown as SupabaseBudgetLineRepository,
    mockProvisioning as unknown as EnsureBudgetsForPeriodsUseCase,
    mockPeriodLookup as unknown as ResolveNextMonthBudgetUseCase,
    mockTemplateRepo as unknown as SupabaseBudgetTemplateRepository,
    mockBudget as unknown as RecalculateBudgetBalancesUseCase,
    { ...createMockPinoLogger(), info: logInfo },
  );
  return {
    captured,
    pairDb,
    mockRepo,
    mockProvisioning,
    mockPeriodLookup,
    mockTemplateRepo,
    mockBudget,
    logInfo,
    useCase,
  };
}

describe('CreateSavingsWithdrawalUseCase', () => {
  it('should create the linked pair: income on M and one_off saving on M+1 with the same amount', async () => {
    const { captured, mockRepo, useCase } = build();

    const result = await useCase.execute(makeDto(), mockUser);

    expect(mockRepo.createSavingsWithdrawalPair).toHaveBeenCalledTimes(1);
    const { groupId, inputs } = captured[0];
    expect(groupId).toMatch(/[0-9a-f-]{36}/);
    expect(inputs.income).toMatchObject({
      budgetId: SOURCE_BUDGET_ID,
      kind: 'income',
      recurrence: 'one_off',
      amount: 280,
      name: 'Mon épargne',
    });
    expect(inputs.saving).toMatchObject({
      budgetId: REPAYMENT_BUDGET_ID,
      kind: 'saving',
      recurrence: 'one_off',
      amount: 280,
      name: 'Remettre sur ton épargne',
    });
    expect(result.incomeLine.kind).toBe('income');
    expect(result.savingLine.kind).toBe('saving');
    expect(result.groupId).toBe(groupId);
  });

  it('should provision M+1 from the period resolved off the source budget', async () => {
    const { mockProvisioning, mockPeriodLookup, useCase } = build();

    await useCase.execute(makeDto(), mockUser);

    expect(mockPeriodLookup.findNextMonthPeriod).toHaveBeenCalledWith(
      SOURCE_BUDGET_ID,
      mockUser.id,
    );
    expect(mockProvisioning.ensureBudgetsForPeriods).toHaveBeenCalledWith(
      [{ month: 8, year: 2026 }],
      'template-1',
      mockUser.id,
    );
  });

  it('should recalculate both budgets once', async () => {
    const { mockBudget, useCase } = build();

    await useCase.execute(makeDto(), mockUser);

    expect(mockBudget.recalculate.mock.calls).toEqual([
      [[SOURCE_BUDGET_ID, REPAYMENT_BUDGET_ID]],
    ]);
  });

  it('should freeze the same FX quad on both lines', async () => {
    const { captured, useCase } = build();

    await useCase.execute(
      makeDto({
        amount: 264,
        originalAmount: 280,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.943,
      }),
      mockUser,
    );

    const { inputs } = captured[0];
    for (const side of [inputs.income, inputs.saving]) {
      expect(side.originalAmount).toBe(280);
      expect(side.originalCurrency).toBe('EUR');
      expect(side.targetCurrency).toBe('CHF');
      expect(side.exchangeRate).toBe(0.943);
    }
  });

  it('should fail with 422 and insert NOTHING when M+1 cannot be provisioned', async () => {
    const { mockRepo, mockProvisioning, mockTemplateRepo, useCase } = build();
    mockTemplateRepo.findDefaultTemplateId.mockResolvedValue(null);
    mockProvisioning.ensureBudgetsForPeriods.mockResolvedValue({
      budgetIdByPeriod: new Map(),
      createdBudgets: [],
      skippedMonths: [{ month: 8, year: 2026 }],
    });

    await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
      code: 'ERR_SAVINGS_WITHDRAWAL_MONTH_UNPROVISIONABLE',
    });
    expect(mockRepo.createSavingsWithdrawalPair).not.toHaveBeenCalled();
  });

  it('should surface the auto-created M+1 budget in the result', async () => {
    const { mockProvisioning, useCase } = build();

    const createdBudget = {
      id: REPAYMENT_BUDGET_ID,
      userId: mockUser.id,
      templateId: 'template-1',
      month: 8,
      year: 2026,
      description: 'Budget 8/2026',
      endingBalance: null,
      createdAt: '2026-07-16T00:00:00.000Z',
      updatedAt: '2026-07-16T00:00:00.000Z',
    };
    mockProvisioning.ensureBudgetsForPeriods.mockResolvedValue({
      budgetIdByPeriod: new Map([
        [periodIndex({ month: 8, year: 2026 }), REPAYMENT_BUDGET_ID],
      ]),
      createdBudgets: [createdBudget],
      skippedMonths: [],
    });

    const result = await useCase.execute(makeDto(), mockUser);

    expect(result.createdBudget).toBe(createdBudget);
  });

  it('should expose a partial failure when recalculation fails after the pair committed', async () => {
    const { mockBudget, useCase } = build();

    const recalcError = new Error('recalc boom');
    mockBudget.recalculate.mockRejectedValue(recalcError);

    await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
      code: 'ERR_SAVINGS_WITHDRAWAL_RECALCULATION_FAILED',
      loggingContext: { partialFailure: true },
    });
  });

  describe('idempotency / replay', () => {
    const idempotencyKey = 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

    it('uses the client-supplied groupId as the savings withdrawal group key', async () => {
      const { captured, useCase } = build();

      await useCase.execute(makeDto({ groupId: idempotencyKey }), mockUser);

      expect(captured[0].groupId).toBe(idempotencyKey);
    });

    it('replays the same pair on retry instead of creating a second one', async () => {
      const { pairDb, mockRepo, logInfo, useCase } = build();

      const first = await useCase.execute(
        makeDto({ groupId: idempotencyKey }),
        mockUser,
      );
      const second = await useCase.execute(
        makeDto({ groupId: idempotencyKey }),
        mockUser,
      );

      expect(second.groupId).toBe(idempotencyKey);
      expect(second.incomeLine.id).toBe(first.incomeLine.id);
      expect(second.savingLine.id).toBe(first.savingLine.id);
      expect(pairDb.size).toBe(1);
      expect(mockRepo.findBySavingsWithdrawalGroupId).toHaveBeenCalledTimes(1);
      expect(logInfo.mock.calls.map(([context]) => context)).toEqual([
        {
          userId: mockUser.id,
          savingsWithdrawalGroupId: idempotencyKey,
          budgetCreated: false,
          operation: 'budgetLine.savingsWithdrawal',
        },
        {
          userId: mockUser.id,
          savingsWithdrawalGroupId: idempotencyKey,
          operation: 'budgetLine.savingsWithdrawal.replay',
        },
      ]);
    });

    it('re-runs the idempotent recalculation on replay to heal a stale balance', async () => {
      const { mockBudget, useCase } = build();

      await useCase.execute(makeDto({ groupId: idempotencyKey }), mockUser);
      mockBudget.recalculate.mockClear();

      await useCase.execute(makeDto({ groupId: idempotencyKey }), mockUser);

      expect(mockBudget.recalculate).toHaveBeenCalledTimes(1);
    });

    it('surfaces a conflict when the existing group is not a complete pair for the caller', async () => {
      const { mockRepo, useCase } = build();
      mockRepo.createSavingsWithdrawalPair.mockRejectedValue(
        new ClientKeyAlreadyUsedError(idempotencyKey),
      );
      mockRepo.findBySavingsWithdrawalGroupId.mockResolvedValue([]);

      await expect(
        useCase.execute(makeDto({ groupId: idempotencyKey }), mockUser),
      ).rejects.toMatchObject({ code: 'ERR_SAVINGS_WITHDRAWAL_CONFLICT' });
    });

    it('does not replay a dup-pair error when the client supplied no idempotency key', async () => {
      const { mockRepo, useCase } = build();
      mockRepo.createSavingsWithdrawalPair.mockRejectedValue(
        new ClientKeyAlreadyUsedError('server-generated'),
      );

      await expect(useCase.execute(makeDto(), mockUser)).rejects.toMatchObject({
        code: 'ERR_BUDGET_LINE_CREATE_FAILED',
      });
      expect(mockRepo.findBySavingsWithdrawalGroupId).not.toHaveBeenCalled();
    });
  });
});
