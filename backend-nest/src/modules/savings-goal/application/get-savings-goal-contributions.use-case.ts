import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoalContribution } from '../domain/savings-goal.entity';

/**
 * Contributions à un objectif (PUL-12) : une par prévision Épargne liée, avec
 * la période de son budget parent et les transactions qui lui sont allouées.
 *
 * Pointer une prévision est une contribution SANS transaction : la liste part
 * des lignes, pas des transactions, sinon une prévision pointée sans réel
 * disparaîtrait.
 */
@Injectable()
export class GetSavingsGoalContributionsUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    @InjectPinoLogger(GetSavingsGoalContributionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
  ): Promise<SavingsGoalContribution[]> {
    const contributions = await this.repo.findContributions(id);

    this.logger.info(
      {
        savingsGoalId: id,
        userId: user.id,
        operation: 'savingsGoal.contributions',
        contributionCount: contributions.length,
      },
      'Savings goal contributions fetched',
    );

    return contributions;
  }
}
