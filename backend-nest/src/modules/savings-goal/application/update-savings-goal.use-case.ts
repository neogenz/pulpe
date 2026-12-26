import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  getBudgetPeriodForDate,
  parseIsoDateLocal,
  periodIndex,
  type SavingsGoalUpdate,
} from 'pulpe-shared';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';
import type {
  SavingsGoal,
  SavingsGoalLedger,
  SavingsGoalUpdatePatch,
} from '../domain/savings-goal.entity';
import {
  firstReleasablePeriodIndex,
  selectEligibleSavingsGoalFutureLines,
} from './get-savings-goal-future-lines.use-case';

@Injectable()
export class UpdateSavingsGoalUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(UpdateSavingsGoalUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: SavingsGoalUpdate,
    user: AuthenticatedUser,
  ): Promise<SavingsGoal> {
    let ledger: SavingsGoalLedger | undefined;
    if (dto.startDate !== undefined || dto.targetDate !== undefined) {
      ledger = await this.repo.findLedger(id);
      this.validateMergedInterval(ledger.goal, dto);
    }
    const { reconciliation, ...patch } = dto;
    const entity =
      ledger?.goal.targetDate &&
      patch.targetDate &&
      this.isEarlierPeriod(patch.targetDate, ledger.goal.targetDate, user)
        ? await this.updateWithDeadlineReconciliation(
            id,
            { ...patch, targetDate: patch.targetDate },
            reconciliation,
            ledger.goal.targetDate,
            ledger.lines,
            user,
          )
        : await this.repo.update(id, patch);

    this.logger.info(
      { savingsGoalId: id, userId: user.id, operation: 'savingsGoal.update' },
      'Savings goal updated',
    );

    return entity;
  }

  private isEarlierPeriod(
    date: string,
    than: string,
    user: AuthenticatedUser,
  ): boolean {
    const indexOf = (value: string) =>
      periodIndex(
        getBudgetPeriodForDate(parseIsoDateLocal(value), user.payDayOfMonth),
      );
    return indexOf(date) < indexOf(than);
  }

  private async updateWithDeadlineReconciliation(
    id: string,
    patch: SavingsGoalUpdatePatch & { targetDate: string },
    reconciliation: SavingsGoalUpdate['reconciliation'],
    expectedTargetDate: string,
    lines: SavingsGoalLedger['lines'],
    user: AuthenticatedUser,
  ): Promise<SavingsGoal> {
    const payDayOfMonth = user.payDayOfMonth ?? null;
    const candidates = selectEligibleSavingsGoalFutureLines(
      lines,
      payDayOfMonth,
      patch.targetDate,
    );
    if (candidates.length > 0 && !reconciliation) {
      throw new BusinessException(
        ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_REQUIRED,
        undefined,
        {
          operation: 'savingsGoal.update.reconciliationRequired',
          entityId: id,
          candidateLineIds: candidates.map((line) => line.id),
        },
      );
    }

    const result = await this.repo.reconcileTargetDate(id, {
      patch,
      reconciliation: reconciliation ?? {
        mode: 'freeze',
        budgetLineIds: [],
      },
      expectedTargetDate,
      minPeriodIndex: firstReleasablePeriodIndex(
        payDayOfMonth,
        patch.targetDate,
      ),
    });

    await recalculateAfterCommit(
      this.budgetRecalculation,
      result.touchedBudgetIds,
      ERROR_DEFINITIONS.SAVINGS_GOAL_RECONCILIATION_RECALCULATION_FAILED,
      {
        operation: 'savingsGoal.update.refreshAfterReconciliation',
        affectedBudgetIds: result.touchedBudgetIds,
        savingsGoalId: id,
      },
    );
    return result.goal;
  }

  private validateMergedInterval(
    current: SavingsGoal,
    dto: SavingsGoalUpdate,
  ): void {
    const startDate =
      dto.startDate === undefined ? current.startDate : dto.startDate;
    const targetDate =
      dto.targetDate === undefined ? current.targetDate : dto.targetDate;
    if (startDate == null || targetDate == null || startDate <= targetDate) {
      return;
    }

    throw new BusinessException(
      ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
      { rule: 'savings_goal_start_date_before_target_date' },
      { operation: 'savingsGoal.update', entityId: current.id },
    );
  }
}
