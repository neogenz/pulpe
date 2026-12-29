import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseSavingsGoalRepository } from '../infrastructure/persistence/supabase-savings-goal.repository';
import type { SavingsGoal } from '../domain/savings-goal.entity';

@Injectable()
export class FindSavingsGoalUseCase {
  constructor(
    private readonly repo: SupabaseSavingsGoalRepository,
    @InjectPinoLogger(FindSavingsGoalUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<SavingsGoal> {
    const entity = await this.repo.findById(id);

    this.logger.info(
      { savingsGoalId: id, userId: user.id, operation: 'savingsGoal.findOne' },
      'Savings goal fetched',
    );

    return entity;
  }
}
