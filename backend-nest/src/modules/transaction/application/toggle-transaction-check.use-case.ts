import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { Transaction } from '../domain/transaction.entity';

@Injectable()
export class ToggleTransactionCheckUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    @InjectPinoLogger(ToggleTransactionCheckUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<Transaction> {
    const entity = await this.repo.toggleCheck(id);

    this.logger.info(
      {
        transactionId: id,
        userId: user.id,
        newCheckedAt: entity.checkedAt,
        operation: 'transaction.toggleCheck',
      },
      'Transaction check state toggled',
    );

    return entity;
  }
}
