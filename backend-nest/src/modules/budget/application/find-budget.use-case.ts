import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { Budget } from '../domain/budget.entity';

@Injectable()
export class FindBudgetUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(FindBudgetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<Budget> {
    const budget = await this.repo.fetchBudgetById(id, user.id);

    this.logger.info(
      { budgetId: id, userId: user.id, operation: 'budget.findOne' },
      'Budget fetched',
    );

    return budget;
  }
}
