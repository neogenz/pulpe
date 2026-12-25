import { Injectable } from '@nestjs/common';
import {
  allocateMonthAmountToLines,
  buildSavingsGoalTimeline,
  savingsGoalPeriods,
  MAX_SAVINGS_GOAL_PLAN_PERIODS,
  moneyDifference,
  periodIndex,
  type BudgetPeriod,
  type LinkedPlannedWithdrawal,
  type SavingsGoalPlanApply,
} from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';
import type {
  SavingsGoalLedger,
  SavingsGoalPlanApplyResult,
  SavingsGoalPlanMonthAdjustment,
  SavingsGoalPlanWithdrawalAdjustment,
} from '../domain/savings-goal.entity';
import { toProgressInput } from '../domain/savings-goal.formulas';

type MissingMonthAdjustment = NonNullable<
  SavingsGoalPlanApply['missingMonthAdjustments']
>[number];

const planRefused = (
  definition: ErrorDefinition,
  goalId: string,
): BusinessException =>
  new BusinessException(definition, undefined, {
    operation: 'savingsGoal.planApply',
    goalId,
    entityId: goalId,
  });

/**
 * Applies a simulated savings-goal plan (PUL-12, docs/SAVINGS.md §10.4).
 *
 * The client simulates a redistribution locally (< 400 ms, no round-trip), then
 * commits it here in ONE atomic RPC. The server stays authoritative: it
 * re-derives the current payDay-aware cycle so anything strictly before it is
 * locked, and re-computes budget balances after the write.
 *
 * NO idempotency key (unlike the spread flow): this is an UPDATE-by-value, so a
 * retry re-writes the same amounts (fresh ciphertexts decrypting to the same
 * numbers) and re-sets the same flags → identical final state, idempotent
 * recalc. The advisory lock inside the RPC closes the double-tap race. The only
 * hazard is a recalc that fails after the RPC committed; a retry re-applies and
 * re-recalculates (heals), mirroring the spread replay-heal rationale.
 */
@Injectable()
export class ApplySavingsGoalPlanUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    private readonly spread: CreateBudgetLineSpreadUseCase,
    @InjectPinoLogger(ApplySavingsGoalPlanUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: SavingsGoalPlanApply,
    user: AuthenticatedUser,
  ): Promise<SavingsGoalPlanApplyResult> {
    let ledger = await this.repo.findLedger(id);
    // Same live `user_metadata` the guard already read for this request
    // (PUL-315) — re-asking GoTrue here would just be a second round trip.
    const payDayOfMonth = user.payDayOfMonth ?? null;
    // The current cycle stays editable while unchecked; everything strictly
    // before it is locked. Same period helper the client simulates with.
    const { first, target } = savingsGoalPeriods(ledger.goal, payDayOfMonth);
    // A zero-amount gap describes nothing to create, so it is dropped before
    // any check rather than rejected: a client published before PUL-316 emits
    // one whenever the target is already met, and failing here would discard
    // the valid adjustments travelling in the same payload.
    const missing = (dto.missingMonthAdjustments ?? []).filter(
      (adjustment) => adjustment.amount > 0,
    );
    const planWithdrawals = dto.planWithdrawalAdjustments ?? [];
    this.validateDirectAdjustments(
      dto.monthAdjustments,
      missing,
      ledger,
      first,
    );
    const isOutsidePlan = (period: BudgetPeriod): boolean => {
      const index = periodIndex(period);
      return (
        index < first ||
        index >= first + MAX_SAVINGS_GOAL_PLAN_PERIODS ||
        (target !== null && index > target)
      );
    };
    if (
      (missing.length > 0 && target === null) ||
      [...missing, ...planWithdrawals].some(isOutsidePlan)
    ) {
      throw planRefused(ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_LINE_INVALID, id);
    }

    let provisionedMonthCount = 0;
    if (missing.length > 0) {
      provisionedMonthCount = await this.provisionMissingPeriods(
        ledger,
        missing,
        user,
      );
      // Filling a month moves the balance revision: the RPC would refuse the
      // one read before it.
      ledger = await this.repo.findLedger(id);
    }
    if (planWithdrawals.length > 0) {
      this.assertPlanWithdrawalBalance(ledger, planWithdrawals, payDayOfMonth);
    }

    const lineAdjustments = [
      ...dto.monthAdjustments,
      ...this.allocateMissingMonths(missing, ledger),
    ];
    const result = await this.repo.applyPlan(
      id,
      lineAdjustments,
      first,
      planWithdrawals,
      ledger.balanceRevision,
    );

    // Only the touched budgets (rollover is derived at read). After a failure
    // here, a retry of the whole apply writes the same values and recalculates.
    await recalculateAfterCommit(
      this.budgetRecalculation,
      result.touchedBudgetIds,
      ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_APPLY_FAILED,
      {
        operation: 'savingsGoal.planApply.recalcAfterCommit',
        affectedBudgetIds: result.touchedBudgetIds,
        savingsGoalId: id,
      },
    );

    this.logger.info(
      {
        operation: 'savingsGoal.planApply',
        userId: user.id,
        savingsGoalId: id,
        updatedLineCount: result.updatedLines.length,
        provisionedMonthCount,
      },
      'Savings goal plan applied',
    );

    return result;
  }

  private validateDirectAdjustments(
    direct: SavingsGoalPlanMonthAdjustment[],
    missing: MissingMonthAdjustment[],
    { goal, lines }: SavingsGoalLedger,
    first: number,
  ): void {
    const linesById = new Map(lines.map((line) => [line.id, line]));
    const missingPeriods = new Set(missing.map(periodIndex));
    for (const adjustment of direct) {
      const line = linesById.get(adjustment.budgetLineId);
      if (!line || missingPeriods.has(periodIndex(line))) {
        throw planRefused(
          ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_LINE_INVALID,
          goal.id,
        );
      }
      if (line.checkedAt != null || periodIndex(line) < first) {
        throw planRefused(
          ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_CONFLICT,
          goal.id,
        );
      }
    }
  }

  /**
   * PUL-316 — le mois manquant reçoit sa prévision liée DIRECTEMENT, sans passer
   * par le Mois Type. Un objectif daté n'y pose plus de récurrence : exiger une
   * ligne modèle à recopier rendrait le comblement de trou impossible. Le
   * lissage provisionne le budget absent puis y insère la prévision liée —
   * exactement le geste d'un ajout manuel dans le budget du mois.
   */
  private async provisionMissingPeriods(
    { goal, lines }: SavingsGoalLedger,
    missing: MissingMonthAdjustment[],
    user: AuthenticatedUser,
  ): Promise<number> {
    const linkedPeriods = new Set(lines.map(periodIndex));
    const tranches = missing.filter(
      (adjustment) => !linkedPeriods.has(periodIndex(adjustment)),
    );
    if (tranches.length === 0) return 0;

    // No `spreadGroupId` on purpose: this flow is retry-safe by re-reading,
    // not by replay. On a retry, a period the failed attempt already filled has
    // its linked line, so it is simply no longer missing.
    const result = await this.spread.fanOut(
      { name: goal.name, kind: 'saving', savingsGoalId: goal.id, tranches },
      user,
    );
    if (result.skippedMonths.length > 0) {
      throw planRefused(
        ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE,
        goal.id,
      );
    }
    return result.createdBudgets.length;
  }

  private allocateMissingMonths(
    missing: MissingMonthAdjustment[],
    { goal, lines }: SavingsGoalLedger,
  ): SavingsGoalPlanMonthAdjustment[] {
    return missing.flatMap((adjustment) => {
      const monthLines = lines.filter(
        (line) => periodIndex(line) === periodIndex(adjustment),
      );
      if (monthLines.length === 0) {
        throw planRefused(
          ERROR_DEFINITIONS.SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE,
          goal.id,
        );
      }
      return allocateMonthAmountToLines(
        monthLines.map((line) => ({
          budgetLineId: line.id,
          amount: line.amount,
          checkedAt: line.checkedAt ?? null,
        })),
        adjustment.amount,
      );
    });
  }

  private assertPlanWithdrawalBalance(
    ledger: SavingsGoalLedger,
    adjustments: SavingsGoalPlanWithdrawalAdjustment[],
    payDayOfMonth: number | null,
  ): void {
    const independentPlanned = ledger.plannedWithdrawals.filter(
      (withdrawal) => withdrawal.origin !== 'plan_linked',
    );
    const existingManaged = [
      ...ledger.planWithdrawals,
      ...ledger.plannedWithdrawals.filter(
        (withdrawal) => withdrawal.origin === 'plan_linked',
      ),
    ];
    const minimumBalance = (managed: LinkedPlannedWithdrawal[]): number =>
      Math.min(
        ...buildSavingsGoalTimeline({
          ...toProgressInput(ledger, payDayOfMonth),
          plannedWithdrawals: [...independentPlanned, ...managed],
        }).map(
          (month) => month.projectedCumulative ?? Number.POSITIVE_INFINITY,
        ),
      );
    const before = minimumBalance(existingManaged);
    const after = minimumBalance(
      this.mergePlanWithdrawals(existingManaged, adjustments),
    );

    if (moneyDifference(after, 0) < 0 && moneyDifference(after, before) < 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
        undefined,
        {
          operation: 'savingsGoal.planApply.assertWithdrawalBalance',
          entityId: ledger.goal.id,
        },
      );
    }
  }

  private mergePlanWithdrawals(
    existing: LinkedPlannedWithdrawal[],
    adjustments: SavingsGoalPlanWithdrawalAdjustment[],
  ): LinkedPlannedWithdrawal[] {
    const resultingByPeriod = new Map(
      existing.map((withdrawal) => [periodIndex(withdrawal), withdrawal]),
    );
    for (const { month, year, amount, destination } of adjustments) {
      const key = periodIndex({ month, year });
      if (amount === 0) {
        resultingByPeriod.delete(key);
      } else {
        resultingByPeriod.set(key, {
          id: resultingByPeriod.get(key)?.id ?? `plan:${key}`,
          amount: -amount,
          month,
          year,
          origin: destination === 'linked_income' ? 'plan_linked' : 'plan',
        });
      }
    }
    return [...resultingByPeriod.values()];
  }
}
