import { Inject, Injectable } from '@nestjs/common';
import type {
  ReconciliationState,
  UpdateReconciliationState,
} from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  RECONCILIATION_STATE_REPOSITORY,
  type ReconciliationStateRepositoryPort,
} from '../domain/ports/reconciliation-state-repository.port';

@Injectable()
export class UpdateReconciliationStateUseCase {
  constructor(
    @Inject(RECONCILIATION_STATE_REPOSITORY)
    private readonly repo: ReconciliationStateRepositoryPort,
    @InjectPinoLogger(UpdateReconciliationStateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    input: UpdateReconciliationState,
    user: AuthenticatedUser,
  ): Promise<ReconciliationState> {
    // A starting amount from iOS 1.14.2 is accepted and ignored: only a
    // completion is still worth a write.
    if (input.completed) {
      await this.repo.upsert({ lastCompletedAt: new Date().toISOString() });
      this.logger.info(
        { userId: user.id, operation: 'reconciliation.updateState' },
        'Reconciliation completed',
      );
    }
    // Always completed, like the GET: iOS 1.14.2 asks nothing more then.
    return { startingAmount: 0, hasCompletedComparison: true };
  }
}
