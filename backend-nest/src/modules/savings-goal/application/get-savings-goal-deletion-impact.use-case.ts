import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalDeletionImpact } from 'pulpe-shared';

@Injectable()
export class GetSavingsGoalDeletionImpactUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    @InjectPinoLogger(GetSavingsGoalDeletionImpactUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
  ): Promise<SavingsGoalDeletionImpact> {
    const impact = await this.repo.getDeletionImpact(id);

    this.logger.info(
      {
        operation: 'savingsGoal.deletionImpact',
        savingsGoalId: id,
        userId: user.id,
        budgetCount: impact.summary.budgetCount,
      },
      'Savings goal deletion impact fetched',
    );

    return impact;
  }
}
