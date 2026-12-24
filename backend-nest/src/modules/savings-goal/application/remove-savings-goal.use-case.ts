import { Injectable } from '@nestjs/common';
import type { SavingsGoalDeletionCommand } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';

@Injectable()
export class RemoveSavingsGoalUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(RemoveSavingsGoalUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
    command?: SavingsGoalDeletionCommand,
  ): Promise<void> {
    const touchedBudgetIds = command
      ? (await this.repo.applyDeletion(id, command)).touchedBudgetIds
      : await this.applyLegacyDeletion(id);

    await recalculateAfterCommit(
      this.budgetRecalculation,
      touchedBudgetIds,
      ERROR_DEFINITIONS.SAVINGS_GOAL_DELETION_RECALCULATION_FAILED,
      {
        operation: 'savingsGoal.remove.afterCommit',
        affectedBudgetIds: touchedBudgetIds,
        savingsGoalId: id,
      },
    );

    this.logger.info(
      {
        savingsGoalId: id,
        userId: user.id,
        operation: 'savingsGoal.remove',
        mode: command?.mode ?? 'goal_only',
      },
      'Savings goal deleted',
    );
  }

  private async applyLegacyDeletion(id: string): Promise<string[]> {
    // Backward-compatible DELETE: FK SET NULL, no forecast is deleted.
    await this.repo.delete(id);
    return [];
  }
}
