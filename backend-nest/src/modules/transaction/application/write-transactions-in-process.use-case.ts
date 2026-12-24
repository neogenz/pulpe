import { Injectable } from '@nestjs/common';
import type { TransactionUpdate } from 'pulpe-shared';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { Transaction } from '../domain/transaction.entity';
import { FindTransactionUseCase } from './find-transaction.use-case';
import { UpdateTransactionUseCase } from './update-transaction.use-case';
import { RemoveTransactionUseCase } from './remove-transaction.use-case';
import { ToggleTransactionCheckUseCase } from './toggle-transaction-check.use-case';

/** Movement writes, for in-process consumers that have no HTTP request. */
@Injectable()
export class WriteTransactionsInProcessUseCase {
  constructor(
    private readonly findTransaction: FindTransactionUseCase,
    private readonly updateTransaction: UpdateTransactionUseCase,
    private readonly removeTransaction: RemoveTransactionUseCase,
    private readonly toggleTransactionCheck: ToggleTransactionCheckUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  /** Lu avant une écriture qui raisonne en ajout/retrait, comme les tags. */
  find(id: string): Promise<Transaction> {
    return this.findTransaction.execute(id, this.session.user);
  }

  update(id: string, patch: TransactionUpdate): Promise<Transaction> {
    return this.updateTransaction.execute(id, patch, this.session.user);
  }

  /**
   * Rejects with `TRANSACTION_NOT_FOUND` when the id is not one of the user's
   * movements (a forecast id, an unknown or already deleted id); the REST route
   * stays idempotent.
   */
  remove(id: string): Promise<void> {
    return this.removeTransaction.execute(id, this.session.user, {
      mustExist: true,
    });
  }

  /** Pointe ou dépointe : le même geste dans les deux sens. */
  toggleCheck(id: string): Promise<Transaction> {
    return this.toggleTransactionCheck.execute(id, this.session.user);
  }
}
