import { Inject, Injectable } from '@nestjs/common';
import {
  getBudgetPeriodForDate,
  periodIndex,
  type SavingsGoalGenerationStop,
} from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  BUDGET_RECALCULATION_PORT,
  recalculateAfterCommit,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  SAVINGS_GOAL_REPOSITORY,
  type SavingsGoalRepositoryPort,
} from '../domain/ports/savings-goal-repository.port';

/**
 * PUL-285 CA5/CA8 — applique la décision advisory prise à l'arrêt d'un
 * objectif : `freeze` (délier + protéger de RG-001) ou `remove` (supprimer)
 * les prévisions liées futures listées. Écriture atomique dans la RPC — tout
 * id inéligible (pointé, ajusté, passé, étranger : CA9) → refus total.
 */
@Injectable()
export class ApplySavingsGoalGenerationStopUseCase {
  constructor(
    @Inject(SAVINGS_GOAL_REPOSITORY)
    private readonly repo: SavingsGoalRepositoryPort,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @InjectPinoLogger(ApplySavingsGoalGenerationStopUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: SavingsGoalGenerationStop,
    user: AuthenticatedUser,
  ): Promise<{ affectedCount: number }> {
    await this.repo.findById(id);
    const payDayOfMonth = user.payDayOfMonth ?? null;
    const minPeriodIndex = periodIndex(
      getBudgetPeriodForDate(new Date(), payDayOfMonth),
    );

    const result = await this.repo.applyGenerationStop(
      id,
      dto.mode,
      dto.budgetLineIds,
      minPeriodIndex,
    );

    // After a failure here, a freeze retry 422s harmlessly (lines no longer
    // linked) and a remove retry finds nothing.
    await recalculateAfterCommit(
      this.budgetRecalculation,
      result.touchedBudgetIds,
      ERROR_DEFINITIONS.SAVINGS_GOAL_GENERATION_STOP_RECALCULATION_FAILED,
      {
        operation: 'savingsGoal.generationStop.recalcAfterCommit',
        affectedBudgetIds: result.touchedBudgetIds,
        savingsGoalId: id,
        userId: user.id,
      },
    );

    this.logger.info(
      {
        operation: 'savingsGoal.generationStop',
        userId: user.id,
        savingsGoalId: id,
        mode: dto.mode,
        affectedCount: result.affectedLineIds.length,
      },
      'Savings goal generation-stop decision applied',
    );

    return { affectedCount: result.affectedLineIds.length };
  }
}
