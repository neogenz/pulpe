import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { waitForAll } from '@common/utils/wait-for-all';
import { BudgetFormulas } from 'pulpe-shared';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import {
  fieldsRequireAggregates,
  fieldsRequireRollover,
} from '../domain/budget.formulas';
import type {
  Budget,
  BudgetMonthSummary,
  MonthFilter,
  MonthMovements,
} from '../domain/budget.entity';

@Injectable()
export class FindAllSparseBudgetsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(FindAllSparseBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * The months of the filter with their totals. Only what `fields` need is read:
   * a total outside `fields` is 0 and must not be shown.
   */
  async execute(
    user: AuthenticatedUser,
    fields: readonly string[],
    filter: MonthFilter,
  ): Promise<BudgetMonthSummary[]> {
    const page = this.repo.fetchBudgets(filter);
    // A new month can shift an offset between the page read and its movements.
    const movementsForPage = async () => {
      if (!fieldsRequireAggregates(fields))
        return new Map<string, MonthMovements>();
      if (filter.limit === undefined)
        return this.repo.fetchMonthMovements(filter);
      const ids = (await page).map(({ id }) => id);
      return this.repo.fetchMonthMovements({ ids });
    };
    const [budgets, movements, budgetsForRollover] = await waitForAll([
      page,
      movementsForPage(),
      fieldsRequireRollover(fields) ? this.#budgetsForRollover(user) : [],
    ]);

    const summaries = budgets.map(({ id, month, year }) => {
      const { rollover } = BudgetFormulas.calculateRollover(
        budgetsForRollover,
        id,
      );
      const { budgetLines = [], transactions = [] } = movements.get(id) ?? {};
      const totals = BudgetFormulas.calculateAllMetrics(
        budgetLines,
        transactions,
        rollover,
      );
      return {
        id,
        month,
        year,
        rollover,
        totalExpenses: totals.totalExpenses,
        totalSavings: totals.totalSavings,
        totalIncome: totals.totalIncome,
        remaining: totals.remaining,
      };
    });

    this.logger.info(
      {
        userId: user.id,
        count: summaries.length,
        operation: 'budget.listSparse',
      },
      'Sparse budgets fetched',
    );

    return summaries;
  }

  /** Every month of the user, not only the filtered ones: a filtered-out month still carries over. */
  async #budgetsForRollover(user: AuthenticatedUser): Promise<Budget[]> {
    try {
      return await this.repo.fetchBudgets();
    } catch (error) {
      this.logger.warn(
        {
          userId: user.id,
          err: error,
          operation: 'fetchRolloversForBudgets',
        },
        'Failed to fetch rollovers, using fallback of 0',
      );
      return [];
    }
  }
}
