import { Injectable } from '@nestjs/common';
import type { TransactionSearchQuery } from 'pulpe-shared';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { SearchedMovement } from '../domain/transaction.entity';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SearchTransactionsUseCase } from './search-transactions.use-case';

/** Search, for in-process consumers that have no HTTP request to carry the user. */
@Injectable()
export class SearchTransactionsInProcessUseCase {
  constructor(
    private readonly searchTransactions: SearchTransactionsUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
    private readonly userRepo: SupabaseUserRepository,
  ) {}

  async search(query: TransactionSearchQuery): Promise<SearchedMovement[]> {
    const [hits, accounts] = await Promise.all([
      this.searchTransactions.execute(query, this.session.user),
      this.userRepo.findSideAccounts(),
    ]);
    const separated = new Map(
      accounts.filter((a) => a.separatedFromBudget).map((a) => [a.id, a]),
    );
    return hits.map(({ accountId, ...hit }) => {
      const account = accountId ? separated.get(accountId) : undefined;
      return {
        ...hit,
        separatedAccount: account
          ? { id: account.id, name: account.name }
          : null,
      };
    });
  }
}
