import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  periodIndex,
  type TransactionSearchResult,
  type TransactionSearchQuery,
} from 'pulpe-shared';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import type { TransactionSearchRow } from '../domain/transaction.entity';

const MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

/** The HTTP contract plus the account, which the MCP search needs. */
export type TransactionSearchHit = TransactionSearchResult & {
  accountId: string | null;
};

@Injectable()
export class SearchTransactionsUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    @InjectPinoLogger(SearchTransactionsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    filters: TransactionSearchQuery,
    user: AuthenticatedUser,
  ): Promise<TransactionSearchHit[]> {
    const startedAt = performance.now();
    const searchPattern = filters.q ? this.buildSearchPattern(filters.q) : null;

    const budgetIds = filters.years?.length
      ? await this.repo.fetchBudgetIdsByYears(user.id, filters.years)
      : null;

    if (filters.years?.length && budgetIds?.length === 0) {
      return [];
    }

    const criteria = {
      userId: user.id,
      searchPattern,
      budgetIds,
      tagIds: filters.tagIds ?? [],
    };
    const [transactions, budgetLines] = await Promise.all([
      this.repo.searchTransactions(criteria),
      this.repo.searchBudgetLines(criteria),
    ]);

    const allResults = [
      ...transactions.map((row) => this.toHit(row, 'transaction')),
      ...budgetLines.map((row) => this.toHit(row, 'budget_line')),
    ].sort((a, b) => periodIndex(b) - periodIndex(a));

    this.logger.info(
      {
        years: filters.years,
        resultCount: allResults.length,
        durationMs: Math.round(performance.now() - startedAt),
        operation: 'transaction.search',
      },
      'Transactions searched',
    );

    return allResults.slice(0, 50);
  }

  private buildSearchPattern(query: string): string {
    // PostgreSQL's ***= prefix makes the entire suffix literal with imatch.
    // Unlike .or(), standalone filters need no quotes; ILIKE also aliases * to %.
    return `***=${query}`;
  }

  private toHit(
    { budget, ...row }: TransactionSearchRow,
    itemType: TransactionSearchHit['itemType'],
  ): TransactionSearchHit {
    const month = budget?.month ?? 1;
    return {
      ...row,
      itemType,
      budgetName: budget?.description ?? '',
      year: budget?.year ?? new Date().getFullYear(),
      month,
      monthLabel: MONTHS[month - 1] ?? '',
    };
  }
}
