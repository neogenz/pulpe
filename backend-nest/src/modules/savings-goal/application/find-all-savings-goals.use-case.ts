import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoal } from '../domain/savings-goal.entity';

@Injectable()
export class FindAllSavingsGoalsUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    @InjectPinoLogger(FindAllSavingsGoalsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<SavingsGoal[]> {
    const entities = await this.repo.findAll();

    this.logger.info(
      {
        userId: user.id,
        count: entities.length,
        operation: 'savingsGoal.findAll',
      },
      'Savings goals fetched',
    );

    return entities;
  }
}
