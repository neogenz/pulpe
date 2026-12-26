/**
 * PUL-12 — savings-goal plan READ timeline + WRITE apply on the real local Postgres.
 *
 * The timeline/simulation formulas are unit-tested in shared
 * (savings-goal-plan.spec.ts); the RPC guards are pinned in
 * supabase/tests/apply_savings_goal_plan_destinations.sql. This suite proves the SERVER
 * WIRING against real RLS + the `apply_savings_goal_plan_with_destinations` RPC:
 *   - progress `months[]` covers ancrage → cible with gap months, monotonic
 *     cumulatives and a locked past month;
 *   - a foreign user applying to another user's goal gets SAVINGS_GOAL_NOT_FOUND
 *     (RLS hides the goal at findById) — nothing is written;
 *   - a checked or past-period line in the batch RAISEs and rolls back the WHOLE
 *     transaction (the sibling valid line stays untouched — nothing partial);
 *   - only linked, non-checked, current-or-future saving lines are updated;
 *   - the touched budgets are handed to the recalculation use case exactly once each;
 *   - a retried apply lands the same final state (UPDATE-by-value idempotency);
 *
 * Encryption is stubbed (`enc:N` ↔ N) exactly like the sibling repo specs.
 */
import { beforeAll, expect, it } from 'bun:test';
import {
  describeWithDatabase,
  type DatabaseUser,
} from '@/test/integration-harness';
import { fakeEncryption } from '@/test/fake-encryption';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';
import type { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseSavingsGoalRepository } from './infrastructure/persistence/supabase-savings-goal.repository';
import { GetSavingsGoalProgressUseCase } from './application/get-savings-goal-progress.use-case';
import { ApplySavingsGoalPlanUseCase } from './application/apply-savings-goal-plan.use-case';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import { SupabaseBudgetLineRepository } from '@modules/budget-line/infrastructure/persistence/supabase-budget-line.repository';

const logger = createMockPinoLogger();

interface Period {
  month: number;
  year: number;
}

// payDay is unset for these fresh users → calendar-month periods.
const nowPeriod: Period = (() => {
  const now = new Date();
  return { month: now.getMonth() + 1, year: now.getFullYear() };
})();

function shiftPeriod(period: Period, delta: number): Period {
  const zeroBased = period.year * 12 + (period.month - 1) + delta;
  return { year: Math.floor(zeroBased / 12), month: (zeroBased % 12) + 1 };
}

const pastPeriod = shiftPeriod(nowPeriod, -1);
const future1Period = shiftPeriod(nowPeriod, 1);
const repairPeriod = shiftPeriod(nowPeriod, 2);
const targetPeriod = shiftPeriod(nowPeriod, 3);

const goalAId = crypto.randomUUID();
const directPlanGoalId = crypto.randomUUID();
const templateAId = crypto.randomUUID();
const templateLineAId = crypto.randomUUID();

const pastBudgetId = crypto.randomUUID();
const currentBudgetId = crypto.randomUUID();
const futureBudgetId = crypto.randomUUID();
const repairBudgetId = crypto.randomUUID();

const currentLineId = crypto.randomUUID(); // current, unchecked, linked
const futureLineId = crypto.randomUUID(); // future, unchecked, linked
const checkedLineId = crypto.randomUUID(); // current, CHECKED, linked
const pastLineId = crypto.randomUUID(); // past, unchecked, linked
const unlinkedLineId = crypto.randomUUID(); // current, saving, NOT linked
const idemLineId = crypto.randomUUID();

const targetDateIso = `${targetPeriod.year}-${String(targetPeriod.month).padStart(2, '0')}-01`;
const createdAtIso = `${pastPeriod.year}-${String(pastPeriod.month).padStart(2, '0')}-01T00:00:00.000Z`;

describeWithDatabase(
  'PUL-12 — savings goal plan, read and applied, on local Supabase',
  (db) => {
    const encryption = fakeEncryption();

    function progressUseCaseFor({ authUser, provider }: DatabaseUser) {
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);
      const templateRepo = new SupabaseBudgetTemplateRepository(
        provider,
        encryption,
      );
      return {
        useCase: new GetSavingsGoalProgressUseCase(repo, templateRepo, logger),
        authUser,
      };
    }

    function applyPlanUseCaseFor(
      { authUser, provider }: DatabaseUser,
      useRealSpread = false,
    ) {
      const repo = new SupabaseSavingsGoalRepository(provider, encryption);
      const recalcCalls: string[] = [];
      const recalculation = doubleOf<RecalculateBudgetBalancesUseCase>({
        recalculate: async (budgetIds) => {
          recalcCalls.push(...budgetIds);
          return [];
        },
      });
      const spread = useRealSpread
        ? new CreateBudgetLineSpreadUseCase(
            new SupabaseBudgetLineRepository(provider, encryption, logger),
            new EnsureBudgetsForPeriodsUseCase(
              new SupabaseBudgetRepository(provider, encryption),
              logger,
            ),
            new SupabaseBudgetTemplateRepository(provider, encryption),
            recalculation,
            {
              findDefaultAccountId: async () => null,
            } as unknown as SupabaseUserRepository,
            logger,
          )
        : ({
            fanOut: async () => ({
              spreadGroupId: 'spread-group',
              lines: [],
              createdBudgets: [],
              skippedMonths: [],
            }),
          } as unknown as CreateBudgetLineSpreadUseCase);
      return {
        useCase: new ApplySavingsGoalPlanUseCase(
          repo,
          recalculation,
          spread,
          logger,
        ),
        authUser,
        recalcCalls,
      };
    }

    let userA: DatabaseUser;
    let userB: DatabaseUser;

    async function amountOf(lineId: string): Promise<number> {
      const { data } = await db.admin
        .from('budget_line')
        .select('amount')
        .eq('id', lineId)
        .single();
      return Number(data?.amount?.replace('enc:', ''));
    }

    async function flagOf(lineId: string): Promise<boolean> {
      const { data } = await db.admin
        .from('budget_line')
        .select('is_manually_adjusted')
        .eq('id', lineId)
        .single();
      return Boolean(data?.is_manually_adjusted);
    }

    beforeAll(async () => {
      userA = await db.user();
      userB = await db.user();

      await db.admin.from('savings_goal').insert({
        id: goalAId,
        user_id: userA.id,
        name: 'Maison',
        target_amount: 'enc:10000',
        target_date: targetDateIso,
        status: 'ACTIVE',
        created_at: createdAtIso,
      });
      await db.admin.from('savings_goal').insert({
        id: directPlanGoalId,
        user_id: userA.id,
        name: 'Retrait hors budget',
        initial_amount: 'enc:10000',
        target_amount: 'enc:20000',
        target_date: targetDateIso,
        status: 'ACTIVE',
        created_at: createdAtIso,
      });
      await db.admin.from('template').insert({
        id: templateAId,
        user_id: userA.id,
        name: 'T',
        is_default: false,
      });
      await db.admin.from('template_line').insert({
        id: templateLineAId,
        template_id: templateAId,
        name: 'Épargne Mois Type',
        amount: 'enc:250',
        kind: 'saving',
        recurrence: 'fixed',
        savings_goal_id: goalAId,
      });
      await db.admin.from('monthly_budget').insert([
        {
          id: pastBudgetId,
          user_id: userA.id,
          template_id: templateAId,
          month: pastPeriod.month,
          year: pastPeriod.year,
          description: '',
        },
        {
          id: currentBudgetId,
          user_id: userA.id,
          template_id: templateAId,
          month: nowPeriod.month,
          year: nowPeriod.year,
          description: '',
        },
        {
          id: futureBudgetId,
          user_id: userA.id,
          template_id: templateAId,
          month: future1Period.month,
          year: future1Period.year,
          description: '',
        },
        {
          id: repairBudgetId,
          user_id: userA.id,
          template_id: templateAId,
          month: repairPeriod.month,
          year: repairPeriod.year,
          description: '',
        },
      ]);
      await db.admin.from('budget_line').insert([
        {
          id: currentLineId,
          budget_id: currentBudgetId,
          name: 'Épargne (courant)',
          amount: 'enc:300',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: goalAId,
        },
        {
          id: futureLineId,
          budget_id: futureBudgetId,
          name: 'Épargne (futur)',
          amount: 'enc:400',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: goalAId,
        },
        {
          id: checkedLineId,
          budget_id: currentBudgetId,
          name: 'Épargne (pointée)',
          amount: 'enc:100',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: goalAId,
          checked_at: '2026-01-20T00:00:00Z',
        },
        {
          id: pastLineId,
          budget_id: pastBudgetId,
          name: 'Épargne (passé)',
          amount: 'enc:200',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: goalAId,
        },
        {
          id: unlinkedLineId,
          budget_id: currentBudgetId,
          name: 'Épargne libre',
          amount: 'enc:5000',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: null,
        },
        {
          id: idemLineId,
          budget_id: currentBudgetId,
          name: 'Épargne (idempotence)',
          amount: 'enc:500',
          kind: 'saving',
          recurrence: 'fixed',
          is_manually_adjusted: false,
          savings_goal_id: goalAId,
        },
      ]);
    });

    it('builds months ancrage → cible with a gap month, locked past, monotonic cumulatives', async () => {
      const { useCase, authUser } = progressUseCaseFor(userA);
      const { computed, months } = await useCase.execute(goalAId, authUser);

      // The persisted creation period makes the historical anchor explicit.
      expect(months.length).toBeGreaterThanOrEqual(5);

      const past = months.find(
        (m) => m.month === pastPeriod.month && m.year === pastPeriod.year,
      );
      const current = months.find(
        (m) => m.month === nowPeriod.month && m.year === nowPeriod.year,
      );
      const target = months.find(
        (m) => m.month === targetPeriod.month && m.year === targetPeriod.year,
      );
      const repair = months.find(
        (m) => m.month === repairPeriod.month && m.year === repairPeriod.year,
      );

      expect(past?.isLocked).toBe(true); // strictly-past cycle
      expect(past?.state).toBe('past');
      expect(current?.state).toBe('current');
      // Both missing forecasts keep the curve continuous, but only one has a budget.
      expect(months.some((m) => m.state === 'gap')).toBe(true);
      expect(repair).toMatchObject({
        state: 'gap',
        hasBudget: true,
        isProvisionable: true,
      });
      expect(target?.state).toBe('gap');
      expect(target).toMatchObject({
        hasBudget: false,
        isProvisionable: false,
      });

      // Cumulatives never decrease across the timeline.
      for (let i = 1; i < months.length; i++) {
        expect(months[i].plannedCumulative).toBeGreaterThanOrEqual(
          months[i - 1].plannedCumulative,
        );
        expect(months[i].confirmedCumulative).toBeGreaterThanOrEqual(
          months[i - 1].confirmedCumulative,
        );
      }

      // Progress plannedCumulative sums the linked lines in the ≤ current window:
      // past 200 + current (300 + 100 checked + 500 idem) = 1100. The future 400
      // and the unlinked 5000 are excluded.
      expect(computed.plannedCumulative).toBe(1100);
      expect(current?.lines.some((l) => l.budgetLineId === currentLineId)).toBe(
        true,
      );
    });

    it('persists an owner-only encrypted plan withdrawal, reloads it once, replaces it, then deletes it with zero', async () => {
      const { useCase, authUser, recalcCalls } = applyPlanUseCaseFor(userA);
      const period = {
        month: future1Period.month,
        year: future1Period.year,
      };

      await expect(
        useCase.execute(
          directPlanGoalId,
          {
            monthAdjustments: [],
            planWithdrawalAdjustments: [{ ...period, amount: -10_001 }],
          },
          authUser,
        ),
      ).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE',
      });

      await useCase.execute(
        directPlanGoalId,
        {
          monthAdjustments: [],
          planWithdrawalAdjustments: [{ ...period, amount: -4_500 }],
        },
        authUser,
      );

      const { data: storedRows } = await db.admin
        .from('savings_goal_plan_withdrawal')
        .select('id, amount, month, year')
        .eq('savings_goal_id', directPlanGoalId);
      expect(storedRows).toHaveLength(1);
      expect(storedRows?.[0]).toMatchObject({
        amount: 'enc:4500',
        ...period,
      });
      expect(storedRows?.[0]?.amount).not.toBe('-4500');
      expect(recalcCalls).toEqual([]);

      const { data: foreignRows, error: foreignReadError } = await userB.client
        .from('savings_goal_plan_withdrawal')
        .select('id')
        .eq('savings_goal_id', directPlanGoalId);
      expect(foreignReadError).toBeNull();
      expect(foreignRows).toEqual([]);

      const { data: foreignUpdates, error: foreignUpdateError } =
        await userB.client
          .from('savings_goal_plan_withdrawal')
          .update({ amount: 'enc:999' })
          .eq('id', storedRows?.[0]?.id ?? '')
          .select('id');
      expect(foreignUpdateError).toBeNull();
      expect(foreignUpdates).toEqual([]);

      const { error: forgedInsertError } = await userB.client
        .from('savings_goal_plan_withdrawal')
        .insert({
          savings_goal_id: directPlanGoalId,
          user_id: userB.id,
          amount: 'enc:1',
          ...period,
        });
      expect(forgedInsertError).not.toBeNull();

      const { useCase: progressUseCase, authUser: progressUser } =
        progressUseCaseFor(userA);
      const firstReload = await progressUseCase.execute(
        directPlanGoalId,
        progressUser,
      );
      expect(firstReload.computed.confirmed).toBe(10_000);
      expect(firstReload.computed.projected).toBe(5_500);
      expect(
        firstReload.months.find(
          (month) => month.month === period.month && month.year === period.year,
        ),
      ).toMatchObject({
        plannedWithdrawalAmount: 4_500,
        planOnlyWithdrawalAmount: 4_500,
        remainingPlannedWithdrawalAmount: 4_500,
      });

      await useCase.execute(
        directPlanGoalId,
        {
          monthAdjustments: [],
          planWithdrawalAdjustments: [{ ...period, amount: -3_500 }],
        },
        authUser,
      );
      const replaced = await progressUseCase.execute(
        directPlanGoalId,
        progressUser,
      );
      expect(replaced.computed.projected).toBe(6_500);
      const { data: replacedRows } = await db.admin
        .from('savings_goal_plan_withdrawal')
        .select('amount')
        .eq('savings_goal_id', directPlanGoalId);
      expect(replacedRows).toEqual([{ amount: 'enc:3500' }]);

      await useCase.execute(
        directPlanGoalId,
        {
          monthAdjustments: [],
          planWithdrawalAdjustments: [{ ...period, amount: 0 }],
        },
        authUser,
      );
      const { data: deletedRows } = await db.admin
        .from('savings_goal_plan_withdrawal')
        .select('id')
        .eq('savings_goal_id', directPlanGoalId);
      expect(deletedRows).toEqual([]);
    });

    it('creates one linked forecast in an existing budget and stays idempotent on retry', async () => {
      const run = async () => {
        const { useCase, authUser } = applyPlanUseCaseFor(userA, true);
        await useCase.execute(
          goalAId,
          {
            monthAdjustments: [],
            missingMonthAdjustments: [
              {
                month: repairPeriod.month,
                year: repairPeriod.year,
                amount: 700,
              },
            ],
          },
          authUser,
        );
      };

      await run();
      await run();

      const { data: budgets } = await db.admin
        .from('monthly_budget')
        .select('id')
        .eq('user_id', userA.id)
        .eq('month', repairPeriod.month)
        .eq('year', repairPeriod.year);
      const { data: lines } = await db.admin
        .from('budget_line')
        .select('amount, kind, recurrence, is_manually_adjusted')
        .eq('budget_id', repairBudgetId)
        .eq('savings_goal_id', goalAId);

      expect(budgets).toEqual([{ id: repairBudgetId }]);
      expect(lines).toHaveLength(1);
      expect(lines?.[0]?.amount).toBe('enc:700');
      expect(lines?.[0]).toMatchObject({
        kind: 'saving',
        recurrence: 'one_off',
        is_manually_adjusted: true,
      });
    });

    it('updates linked current+future lines, flags them, recalculates touched budgets', async () => {
      const { useCase, authUser, recalcCalls } = applyPlanUseCaseFor(userA);
      const result = await useCase.execute(
        goalAId,
        {
          monthAdjustments: [
            { budgetLineId: currentLineId, amount: 450 },
            { budgetLineId: futureLineId, amount: 350 },
          ],
        },
        authUser,
      );

      expect(result.updatedLines).toHaveLength(2);
      // Both touched budgets recalculated exactly once, no duplicates.
      expect(new Set(recalcCalls)).toEqual(
        new Set([currentBudgetId, futureBudgetId]),
      );
      expect(recalcCalls).toHaveLength(2);

      expect(await amountOf(currentLineId)).toBe(450);
      expect(await amountOf(futureLineId)).toBe(350);
      expect(await flagOf(currentLineId)).toBe(true); // is_manually_adjusted flipped
      expect(await flagOf(futureLineId)).toBe(true);

      // The plan writer no longer mutates the Mois Type.
      const { data: tpl } = await db.admin
        .from('template_line')
        .select('amount')
        .eq('id', templateLineAId)
        .single();
      expect(tpl?.amount).toBe('enc:250');
    });

    it('rejects a checked line and rolls back the whole batch (nothing partial)', async () => {
      const { useCase, authUser } = applyPlanUseCaseFor(userA);
      let caught: unknown;
      try {
        await useCase.execute(
          goalAId,
          {
            monthAdjustments: [
              { budgetLineId: currentLineId, amount: 111 }, // valid
              { budgetLineId: checkedLineId, amount: 111 }, // pointé → RAISE
            ],
          },
          authUser,
        );
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(BusinessException);
      expect((caught as BusinessException).code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT.code,
      );
      // Rollback proof: the sibling valid line keeps its previous value (450), NOT 111.
      expect(await amountOf(currentLineId)).toBe(450);
      expect(await amountOf(checkedLineId)).toBe(100);
    });

    it('rejects an unchecked line whose cycle is in the past (409 conflict)', async () => {
      const { useCase, authUser } = applyPlanUseCaseFor(userA);
      let caught: unknown;
      try {
        await useCase.execute(
          goalAId,
          {
            monthAdjustments: [{ budgetLineId: pastLineId, amount: 123 }],
          },
          authUser,
        );
      } catch (error) {
        caught = error;
      }

      expect((caught as BusinessException).code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT.code,
      );
      expect(await amountOf(pastLineId)).toBe(200);
    });

    it('rejects a saving line not linked to the goal (422)', async () => {
      const { useCase, authUser } = applyPlanUseCaseFor(userA);
      let caught: unknown;
      try {
        await useCase.execute(
          goalAId,
          {
            monthAdjustments: [{ budgetLineId: unlinkedLineId, amount: 123 }],
          },
          authUser,
        );
      } catch (error) {
        caught = error;
      }

      expect((caught as BusinessException).code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_LINE_INVALID.code,
      );
      expect(await amountOf(unlinkedLineId)).toBe(5000);
    });

    it('hides a foreign goal — NOT_FOUND, nothing written', async () => {
      const { useCase, authUser } = applyPlanUseCaseFor(userB);
      let caught: unknown;
      try {
        await useCase.execute(
          goalAId,
          {
            monthAdjustments: [{ budgetLineId: currentLineId, amount: 999 }],
          },
          authUser,
        );
      } catch (error) {
        caught = error;
      }

      expect((caught as BusinessException).code).toBe(
        ERROR_DEFINITIONS.SAVINGS_GOAL_NOT_FOUND.code,
      );
      // userA's line is untouched (still 450 from the happy-path test).
      expect(await amountOf(currentLineId)).toBe(450);
    });

    it('is idempotent: applying the same plan twice lands the same state', async () => {
      const run = async () => {
        const { useCase, authUser, recalcCalls } = applyPlanUseCaseFor(userA);
        const result = await useCase.execute(
          goalAId,
          {
            monthAdjustments: [{ budgetLineId: idemLineId, amount: 600 }],
          },
          authUser,
        );
        return { result, recalcCalls };
      };

      const first = await run();
      const second = await run();

      expect(first.result.updatedLines).toHaveLength(1);
      expect(second.result.updatedLines).toHaveLength(1);
      expect(first.recalcCalls).toEqual([currentBudgetId]);
      expect(second.recalcCalls).toEqual([currentBudgetId]);
      // Final state identical after the retry — UPDATE-by-value.
      expect(await amountOf(idemLineId)).toBe(600);
      expect(await flagOf(idemLineId)).toBe(true);
    });
  },
);
