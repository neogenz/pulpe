import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { PAY_DAY_MIN } from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import {
  calculateEndingBalanceFromMetrics,
  calculateRolloverFromBudgets,
} from '../domain/budget.formulas';
import type { Budget, BudgetForExport } from '../domain/budget.entity';
import { separatedSections } from '../domain/separated-sections';

@Injectable()
export class ExportAllBudgetsUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    @InjectInfoLogger(ExportAllBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<BudgetForExport[]> {
    const startTime = Date.now();
    const payDayOfMonth = user.payDayOfMonth ?? PAY_DAY_MIN;
    const budgets = await this.repo.fetchAllBudgetsForExport();

    const budgetsForRollover = budgets.map((b) => ({
      id: b.id,
      month: b.month,
      year: b.year,
      endingBalance: b.endingBalance ?? 0,
    }));

    const sideAccounts = await this.repo.fetchSideAccounts('exportAllBudgets');
    const budgetsWithDetails = await Promise.all(
      budgets.map((budget) =>
        this.enrichBudgetForExport(
          budget,
          payDayOfMonth,
          budgetsForRollover,
          sideAccounts,
        ),
      ),
    );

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

  private async enrichBudgetForExport(
    budget: Budget,
    payDayOfMonth: number,
    budgetsForRollover: {
      id: string;
      month: number;
      year: number;
      endingBalance: number;
    }[],
    sideAccounts: readonly NamedSideAccount[],
  ): Promise<BudgetForExport> {
    const data = await this.repo.fetchBudgetData(budget.id, sideAccounts);
    const { transactions, budgetLines, separatedAccounts } = separatedSections(
      data.budgetLines,
      data.transactions,
      data.accounts,
    );

    const rolloverData = calculateRolloverFromBudgets(
      budgetsForRollover,
      budget.id,
      payDayOfMonth,
    );

    const linesForFormula = budgetLines.map((bl) => ({
      id: bl.id,
      kind: bl.kind,
      amount: bl.amount,
    }));
    const txsForFormula = transactions.map((tx) => ({
      kind: tx.kind,
      amount: tx.amount,
      budgetLineId: tx.budgetLineId,
    }));
    const currentBalance = calculateEndingBalanceFromMetrics(
      linesForFormula,
      txsForFormula,
    );
    const remaining = currentBalance + rolloverData.rollover;

    return {
      budget,
      budgetLines,
      transactions,
      separatedAccounts,
      rollover: rolloverData.rollover,
      previousBudgetId: rolloverData.previousBudgetId,
      remaining,
    };
  }
}
