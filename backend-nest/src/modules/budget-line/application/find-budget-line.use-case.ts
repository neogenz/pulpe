import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { BudgetLine } from '../domain/budget-line.entity';

@Injectable()
export class FindBudgetLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    @InjectPinoLogger(FindBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<BudgetLine> {
    const entity = await this.repo.findById(id);

    this.logger.info(
      { userId: user.id, budgetLineId: id, operation: 'budgetLine.findOne' },
      'Budget line fetched',
    );

    return entity;
  }
}
