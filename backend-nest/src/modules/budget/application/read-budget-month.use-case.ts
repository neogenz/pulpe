import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type {
  BudgetWithDetails,
  BudgetMonthSummary,
} from '../domain/budget.entity';
import { FindBudgetWithDetailsUseCase } from './find-budget-with-details.use-case';
import { FindAllSparseBudgetsUseCase } from './find-all-sparse-budgets.use-case';

/** Every total the list serves; the sparse read only computes what is asked. */
const SUMMARY_FIELDS = [
  'totalIncome',
  'totalExpenses',
  'totalSavings',
  'rollover',
  'remaining',
];

/** Finds a budget by its month and year, for callers that hold no budget id. */
@Injectable()
export class ReadBudgetMonthUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    private readonly findWithDetails: FindBudgetWithDetailsUseCase,
    private readonly findAllSparse: FindAllSparseBudgetsUseCase,
  ) {}

  /** `null` when the user has no budget for that period. */
  async readMonth(
    month: number,
    year: number,
    user: AuthenticatedUser,
  ): Promise<BudgetWithDetails | null> {
    const budgetId = await this.repo.fetchBudgetIdByPeriod(month, year);
    if (!budgetId) return null;
    return this.findWithDetails.execute(budgetId, user);
  }

  /** `false` when the id is not one of the user's budgets. */
  async budgetExists(id: string, user: AuthenticatedUser): Promise<boolean> {
    try {
      await this.repo.fetchBudgetById(id, user.id);
      return true;
    } catch (error) {
      if (
        error instanceof BusinessException &&
        error.code === ERROR_DEFINITIONS.BUDGET_NOT_FOUND.code
      )
        return false;
      throw error;
    }
  }

  /** Newest months first, totals included. */
  async listMonths(
    limit: number,
    user: AuthenticatedUser,
  ): Promise<BudgetMonthSummary[]> {
    return this.findAllSparse.execute(user, SUMMARY_FIELDS, { limit });
  }
}
