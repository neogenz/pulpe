import { Injectable } from '@nestjs/common';
import { API_ERROR_CODES, type SavingsGoalDeletionCommand } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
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
      ? await this.applyDeletion(id, command, user.id)
      : await this.applyLegacyDeletion(id);

    await recalculateAfterCommit(
      this.budgetRecalculation,
      touchedBudgetIds,
      ERROR_DEFINITIONS.SAVINGS_GOAL_DELETION_RECALCULATION_FAILED,
      {
        operation: 'savingsGoal.remove.afterCommit',
        affectedBudgetIds: touchedBudgetIds,
        savingsGoalId: id,
        userId: user.id,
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

  private async applyDeletion(
    id: string,
    command: SavingsGoalDeletionCommand,
    userId: string,
  ): Promise<string[]> {
    try {
      return (await this.repo.applyDeletion(id, command)).touchedBudgetIds;
    } catch (cause) {
      if (
        cause instanceof BusinessException &&
        cause.code === API_ERROR_CODES.CONCURRENT_MODIFICATION
      ) {
        throw new BusinessException(
          ERROR_DEFINITIONS.SAVINGS_GOAL_DELETION_IMPACT_CHANGED,
          undefined,
          {
            operation: 'savingsGoal.remove',
            savingsGoalId: id,
            userId,
          },
          { cause },
        );
      }
      throw cause;
    }
  }
}
