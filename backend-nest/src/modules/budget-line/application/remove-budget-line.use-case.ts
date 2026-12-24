import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';

@Injectable()
export class RemoveBudgetLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(RemoveBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    // HI-09 contract: throws on real error, returns null only for genuine PGRST116 not-found.
    const budgetId = await this.repo.fetchBudgetIdForLine(id);
    await this.repo.delete(id);

    if (budgetId !== null) {
      await recalculateAfterCommit(
        this.budgetRecalculation,
        [budgetId],
        ERROR_DEFINITIONS.BUDGET_LINE_DELETE_FAILED,
        {
          operation: 'budgetLine.remove.recalcAfterDelete',
          budgetId,
          userId: user.id,
        },
        { id },
      );
    }

    this.logger.info(
      { budgetLineId: id, userId: user.id, operation: 'budgetLine.remove' },
      'Budget line deleted',
    );
  }
}
