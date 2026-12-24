import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import type { BudgetLineCheckedTransaction } from '../domain/budget-line.entity';

@Injectable()
export class CheckTransactionsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    @InjectPinoLogger(CheckTransactionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    user: AuthenticatedUser,
  ): Promise<BudgetLineCheckedTransaction[]> {
    await this.repo.validateAccess(id, user.id);
    const entities = await this.repo.checkUncheckedTransactionsRpc(id);

    this.logger.info(
      {
        budgetLineId: id,
        userId: user.id,
        count: entities.length,
        operation: 'budgetLine.checkTransactions',
      },
      'Transactions checked',
    );

    return entities;
  }
}
