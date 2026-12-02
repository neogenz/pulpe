import { Inject, Injectable } from '@nestjs/common';
import type { TransactionSearchQuery } from 'pulpe-shared';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '@modules/user/domain/ports/user-repository.port';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type {
  SearchedMovement,
  TransactionSearchPort,
} from '../domain/ports/transaction-search.port';
import { SearchTransactionsUseCase } from './search-transactions.use-case';

/** Search, for in-process consumers that have no HTTP request to carry the user. */
@Injectable()
export class SearchTransactionsInProcessUseCase implements TransactionSearchPort {
  constructor(
    private readonly searchTransactions: SearchTransactionsUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
    @Inject(USER_REPOSITORY) private readonly userRepo: UserRepositoryPort,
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
