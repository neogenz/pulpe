import { Injectable } from '@nestjs/common';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import { addMonths, type BudgetPeriod } from 'pulpe-shared';

@Injectable()
export class ResolveNextMonthBudgetUseCase {
  constructor(private readonly repo: SupabaseBudgetRepository) {}

  /**
   * Resolve the id of the user's budget for the month immediately following the
   * given source budget (handles the December → January year rollover).
   * Returns `null` when that month has no budget yet.
   */
  async findNextMonthBudgetId(
    sourceBudgetId: string,
    userId: string,
  ): Promise<string | null> {
    const target = await this.findNextMonthPeriod(sourceBudgetId, userId);
    return this.repo.fetchBudgetIdByPeriod(target.month, target.year);
  }

  /**
   * Resolve the `{month, year}` immediately following the given source budget
   * (same December → January rollover), regardless of whether that month has a
   * budget yet — the caller provisions it if needed (PUL-292). Throws NOT_FOUND
   * when the source budget does not exist or is not the user's.
   */
  async findNextMonthPeriod(
    sourceBudgetId: string,
    userId: string,
  ): Promise<BudgetPeriod> {
    const source = await this.repo.fetchBudgetById(sourceBudgetId, userId);
    return addMonths(source, 1);
  }
}
