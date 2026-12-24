import type { BudgetPeriod } from 'pulpe-shared';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { Budget, EnsureBudgetsResult } from '../domain/budget.entity';

/**
 * Resolves a budget for each requested period, creating the missing ones from
 * the user's default template (PUL-17 Lot A).
 *
 * All missing periods are created in one transaction (an existing period is
 * reused, never duplicated), kept OUTSIDE the spread fan-out's one so a fan-out
 * rollback never discards already-created budgets. When `templateId` is null the
 * missing periods land in `skippedMonths` and receive no budget.
 */
@Injectable()
export class EnsureBudgetsForPeriodsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(EnsureBudgetsForPeriodsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async ensureBudgetsForPeriods(
    periods: BudgetPeriod[],
    templateId: string | null,
    userId: string,
  ): Promise<EnsureBudgetsResult> {
    const budgetIdByPeriod = new Map<string, string>();
    const missingPeriods = new Map<string, BudgetPeriod>();
    const skippedMonths: BudgetPeriod[] = [];

    if (periods.length === 0) {
      return { budgetIdByPeriod, createdBudgets: [], skippedMonths };
    }

    const existingPeriods = await this.repo.getExistingPeriods(userId, periods);

    for (const period of periods) {
      const key = `${period.month}/${period.year}`;
      const existingId = existingPeriods.get(key);
      if (existingId) {
        budgetIdByPeriod.set(key, existingId);
      } else if (templateId) {
        missingPeriods.set(key, period);
      } else {
        skippedMonths.push(period);
      }
    }

    const createdBudgets = await this.createFromTemplate(
      [...missingPeriods.values()],
      templateId,
      userId,
    );
    for (const budget of createdBudgets) {
      budgetIdByPeriod.set(`${budget.month}/${budget.year}`, budget.id);
    }

    this.logger.info(
      {
        userId,
        requested: periods.length,
        created: createdBudgets.length,
        skipped: skippedMonths.length,
        operation: 'budget.ensureForPeriods',
      },
      'Ensured budgets for spread periods',
    );

    return { budgetIdByPeriod, createdBudgets, skippedMonths };
  }

  private async createFromTemplate(
    periods: BudgetPeriod[],
    templateId: string | null,
    userId: string,
  ): Promise<Budget[]> {
    if (!templateId || periods.length === 0) return [];
    return this.repo.createBudgetsFromTemplate({
      userId,
      templateId,
      periods: periods.map((period) => ({
        ...period,
        description: `Budget ${period.month}/${period.year}`,
      })),
    });
  }
}
