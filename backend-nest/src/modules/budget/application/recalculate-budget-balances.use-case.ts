import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BudgetFormulas } from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import { waitForAll } from '@common/utils/wait-for-all';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { EndingBalanceResult } from '../domain/budget.entity';

/** Recalculation split in two, for a write that must not fail halfway. */
export type PrecomputedBudgetRecalculation = Pick<
  RecalculateBudgetBalancesUseCase,
  'computeEndingBalances' | 'persistEndingBalances'
>;

@Injectable()
export class RecalculateBudgetBalancesUseCase {
  constructor(
    private readonly repo: SupabaseBudgetRepository,
    @InjectPinoLogger(RecalculateBudgetBalancesUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Stores the `ending_balance` of these months and returns what was stored. */
  async recalculate(
    budgetIds: readonly string[],
  ): Promise<EndingBalanceResult[]> {
    const endingBalances = await this.computeEndingBalances(budgetIds);
    await this.persistEndingBalances(endingBalances);
    return endingBalances;
  }

  /**
   * The `ending_balance` of each budget once `sideAccounts` apply (the stored
   * accounts by default), written nowhere, so a failure leaves nothing behind.
   * A budget holding an undecryptable amount (e.g. a legacy cross-DEK row) is
   * left out and keeps its stored balance: one bad row neither stores a wrong
   * total nor fails the caller.
   */
  async computeEndingBalances(
    budgetIds: readonly string[],
    sideAccounts?: readonly NamedSideAccount[],
  ): Promise<EndingBalanceResult[]> {
    const movements = await this.repo.fetchMonthMovements(
      { ids: budgetIds },
      sideAccounts,
    );
    return budgetIds.flatMap((budgetId) => {
      const month = movements.get(budgetId);
      if (!month) return [];
      if (month.hasUnreadableAmount) {
        this.logger.warn(
          { budgetId, operation: 'balance.recalc.skipped_undecryptable' },
          'Skipped ending balance recalculation: an amount could not be decrypted — last balance preserved',
        );
        return [];
      }
      const { endingBalance } = BudgetFormulas.calculateAllMetrics(
        month.budgetLines,
        month.transactions,
      );
      return [{ budgetId, endingBalance }];
    });
  }

  async persistEndingBalances(
    results: readonly EndingBalanceResult[],
  ): Promise<void> {
    if (results.length === 0) return;
    // Every write ends before a failure is thrown, so a rollback never races one.
    await waitForAll(
      results.map(({ budgetId, endingBalance }) =>
        this.repo.persistEndingBalance(budgetId, endingBalance),
      ),
    );

    this.logger.info(
      {
        budgetIds: results.map(({ budgetId }) => budgetId),
        operation: 'balance.recalculated',
      },
      'Ending balances recalculated and persisted',
    );
  }

  /**
   * « Disponible à dépenser » of `month`/`year` as stored now and once
   * `sideAccounts` apply: the `ending_balance` of every budget of `budgetIds`
   * and of that month is recomputed with them, the others stay as stored.
   * Nothing is written. `null` without a budget that month.
   */
  async previewAvailable(input: {
    month: number;
    year: number;
    budgetIds: readonly string[];
    sideAccounts: readonly NamedSideAccount[];
  }): Promise<{ before: number; after: number } | null> {
    const budgets = await this.repo.fetchBudgets();
    const current = budgets.find(
      (budget) => budget.month === input.month && budget.year === input.year,
    );
    if (!current) return null;

    const availableWith = async (
      budgetIds: string[],
      sideAccounts?: readonly NamedSideAccount[],
    ) => {
      const recomputed = new Map(
        (await this.computeEndingBalances(budgetIds, sideAccounts)).map(
          ({ budgetId, endingBalance }) => [budgetId, endingBalance],
        ),
      );
      return BudgetFormulas.calculateRollover(
        budgets.map((budget) => ({
          ...budget,
          endingBalance: recomputed.get(budget.id) ?? budget.endingBalance,
        })),
        current.id,
      ).availableToSpend;
    };

    const [before, after] = await Promise.all([
      availableWith([current.id]),
      availableWith(
        [...new Set([...input.budgetIds, current.id])],
        input.sideAccounts,
      ),
    ]);
    return { before, after };
  }
}
