import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BudgetFormulas } from 'pulpe-shared';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type {
  Budget,
  BudgetWithRemaining,
  MonthMovements,
} from '../domain/budget.entity';

@Injectable()
export class FindAllBudgetsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(FindAllBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Every month, newest first. The stored balance answers for a month whose movements cannot be read. */
  async execute(user: AuthenticatedUser): Promise<BudgetWithRemaining[]> {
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
      const balance = this.#currentBalance(budget, movements.get(budget.id));
      return { ...budget, remaining: balance + rollover };
    });
  }

  #currentBalance(budget: Budget, month?: MonthMovements): number {
    if (month && !month.hasUnreadableAmount) {
      return BudgetFormulas.calculateAllMetrics(
        month.budgetLines,
        month.transactions,
      ).endingBalance;
    }
    if (month) {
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
    return budget.endingBalance ?? 0;
  }
}
