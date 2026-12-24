import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BudgetFormulas } from 'pulpe-shared';
import { waitForAll } from '@common/utils/wait-for-all';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { BudgetForExport } from '../domain/budget.entity';
import { separatedSections } from '../domain/separated-sections';

@Injectable()
export class ExportAllBudgetsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(ExportAllBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Every month, oldest first. */
  async execute(user: AuthenticatedUser): Promise<BudgetForExport[]> {
    const startTime = Date.now();
    const [budgets, sideAccounts] = await waitForAll([
      this.repo.fetchBudgets(),
      this.repo.fetchSideAccounts('exportAllBudgets'),
    ]);
    const { budgetLines, transactions } =
      await this.repo.fetchLinesAndTransactions(budgets.map(({ id }) => id));

    const budgetsWithDetails = [...budgets].reverse().map((budget) => {
      const month = separatedSections(
        budgetLines.filter((line) => line.budgetId === budget.id),
        transactions.filter(({ budgetId }) => budgetId === budget.id),
        sideAccounts,
      );
      const { rollover, previousBudgetId } = BudgetFormulas.calculateRollover(
        budgets,
        budget.id,
      );
      const { endingBalance } = BudgetFormulas.calculateAllMetrics(
        month.budgetLines,
        month.transactions,
      );
      return {
        budget,
        ...month,
        rollover,
        previousBudgetId,
        remaining: endingBalance + rollover,
      };
    });

    this.logger.info(
      {
        userId: user.id,
        budgetCount: budgetsWithDetails.length,
        duration: Date.now() - startTime,
        operation: 'budget.export.success',
      },
      'All budgets exported successfully',
    );

    return budgetsWithDetails;
  }
}
