import { periodIndex, type BudgetPeriod } from 'pulpe-shared';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { EnsureBudgetsResult } from '../domain/budget.entity';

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
    const budgetIdByPeriod = await this.repo.getExistingPeriods(
      userId,
      periods,
    );
    const missing = periods.filter(
      (period) => !budgetIdByPeriod.has(periodIndex(period)),
    );
    const createdBudgets =
      templateId && missing.length > 0
        ? await this.repo.createBudgetsFromTemplate({
            userId,
            templateId,
            periods: missing.map((period) => ({
              ...period,
              description: `Budget ${period.month}/${period.year}`,
            })),
          })
        : [];
    for (const budget of createdBudgets) {
      budgetIdByPeriod.set(periodIndex(budget), budget.id);
    }
    const skippedMonths = templateId ? [] : missing;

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
}
