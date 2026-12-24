import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalDeletionImpactResult } from '../domain/savings-goal.entity';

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
  ): Promise<SavingsGoalDeletionImpactResult> {
    await this.repo.findById(id);
    const impact = await this.repo.getDeletionImpact(id);
    // A separated line frees no disponible when it is deleted.
    const separatedLineIds = await this.repo.findSeparatedLineIds(
      impact.budgets.flatMap((budget) => budget.lines.map((l) => l.lineId)),
    );
    const result = {
      ...impact,
      budgets: impact.budgets.map((budget) => ({
        ...budget,
        lines: budget.lines.map((line) => ({
          ...line,
          separated: separatedLineIds.has(line.lineId),
        })),
      })),
    };

    this.logger.info(
      {
        operation: 'savingsGoal.deletionImpact',
        savingsGoalId: id,
        userId: user.id,
        budgetCount: impact.summary.budgetCount,
      },
      'Savings goal deletion impact fetched',
    );

    return result;
  }
}
