import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BudgetFormulas } from 'pulpe-shared';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { ListedBudget, MonthMovements } from '../domain/budget.entity';

@Injectable()
export class FindAllBudgetsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(FindAllBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * Every month, newest first. The stored balance answers for a month whose movements cannot be
   * read. One amount that cannot counts as 0 in the totals, as it does on the page of the month.
   */
  async execute(user: AuthenticatedUser): Promise<ListedBudget[]> {
    const [budgets, movements] = await Promise.all([
      this.repo.fetchBudgets(),
      this.repo.fetchMonthMovements().catch((error: unknown) => {
        this.logger.warn(
          {
            userId: user.id,
            err: error,
            operation: 'enrichBudgetsWithRemaining',
          },
          'Failed to read the budget list movements, using stored ending balances',
        );
        return new Map<string, MonthMovements>();
      }),
    ]);

    return budgets.map((budget) => {
      const { rollover } = BudgetFormulas.calculateRollover(budgets, budget.id);
      const storedBalance = budget.endingBalance ?? 0;
      const month = movements.get(budget.id);
      if (!month) return { ...budget, remaining: storedBalance + rollover };

      if (month.hasUnreadableAmount) {
        this.logger.warn(
          {
            budgetId: budget.id,
            month: budget.month,
            year: budget.year,
            operation: 'enrichBudgetsWithRemaining',
          },
          'Used the stored ending balance: an amount of this month could not be decrypted',
        );
      }
      const { endingBalance, totalIncome, totalExpenses, totalSavings } =
        BudgetFormulas.calculateAllMetrics(
          month.budgetLines,
          month.transactions,
        );
      return {
        ...budget,
        remaining:
          (month.hasUnreadableAmount ? storedBalance : endingBalance) +
          rollover,
        totalIncome,
        totalExpenses,
        totalSavings,
      };
    });
  }
}
