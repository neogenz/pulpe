import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';

/**
 * Whether the account has recorded anything yet (PUL-306). Clients use it to
 * invite the first expense and to tell the first entry apart from the others,
 * whichever device recorded it.
 */
@Injectable()
export class HasTransactionsUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    @InjectPinoLogger(HasTransactionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(user: AuthenticatedUser): Promise<boolean> {
    const result = await this.repo.hasAnyTransaction();

    this.logger.info(
      {
        userId: user.id,
        hasTransactions: result,
        operation: 'transaction.hasTransactions',
      },
      'Transaction existence checked',
    );

    return result;
  }
}
