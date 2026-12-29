import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { Transaction } from '../domain/transaction.entity';

@Injectable()
export class FindTransactionUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    @InjectPinoLogger(FindTransactionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<Transaction> {
    const entity = await this.repo.findById(id);

    this.logger.info(
      { transactionId: id, userId: user.id, operation: 'transaction.findOne' },
      'Transaction fetched',
    );

    return entity;
  }
}
