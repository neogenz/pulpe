import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';

@Injectable()
export class RemoveTransactionUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(RemoveTransactionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * `DELETE /transactions/:id` is idempotent: an unknown id succeeds. An
   * MCP tool, which must not report a deletion that never happened, passes
   * `mustExist`.
   */
  async execute(
    id: string,
    user: AuthenticatedUser,
    options: { mustExist?: boolean } = {},
  ): Promise<void> {
    const context = await this.repo.findMutationContext(id);
    if (!context && options.mustExist) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        { operation: 'transaction.remove', entityId: id },
      );
    }
    const budgetId = context?.budgetId ?? null;

    // A withdrawal needs no balance guard: its goal's stock is the sum of the
    // rows, so the money comes back once whoever deletes it.
    await this.repo.delete(
      id,
      context?.sourceSavingsGoalId
        ? ERROR_DEFINITIONS.TRANSACTION_DELETE_FAILED
        : ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
    );

    if (budgetId) {
      await recalculateAfterCommit(
        this.budgetRecalculation,
        [budgetId],
        ERROR_DEFINITIONS.TRANSACTION_DELETE_FAILED,
        { operation: 'transaction.remove.recalcAfterDelete', budgetId },
        { id },
      );
    }

    this.logger.info(
      { transactionId: id, userId: user.id, operation: 'transaction.remove' },
      'Transaction deleted',
    );
  }
}
