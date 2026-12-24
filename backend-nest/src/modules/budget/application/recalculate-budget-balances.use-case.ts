import { Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BudgetFormulas } from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import { SupabaseBudgetRepository } from '../infrastructure/persistence/supabase-budget.repository';
import type { EndingBalanceResult } from '../domain/budget.entity';
import { calculateEndingBalanceFromMetrics } from '../domain/budget.formulas';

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

  async recalculate(budgetId: string): Promise<void> {
    const endingBalance = await this.#calculateOrKeep(budgetId);
    if (endingBalance === null) return;

    await this.repo.persistEndingBalance(budgetId, endingBalance);

    this.logger.info(
      { budgetId, operation: 'balance.recalculated' },
      'Ending balance recalculated and persisted',
    );
  }

  /**
   * The `ending_balance` of each budget once `sideAccounts` apply, written
   * nowhere, so a failure leaves nothing behind. A budget holding an
   * undecryptable amount is left out: `persistEndingBalances` keeps its
   * stored result, as `recalculate` does.
   */
  async computeEndingBalances(
    budgetIds: readonly string[],
    sideAccounts: readonly NamedSideAccount[],
  ): Promise<EndingBalanceResult[]> {
    const results = await Promise.all(
      budgetIds.map(async (budgetId) => ({
        budgetId,
        endingBalance: await this.#calculateOrKeep(budgetId, sideAccounts),
      })),
    );
    return results.filter(
      (result): result is EndingBalanceResult => result.endingBalance !== null,
    );
  }

  async persistEndingBalances(
    results: readonly EndingBalanceResult[],
  ): Promise<void> {
    await Promise.all(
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

  /** `null` when an amount cannot be decrypted: the stored balance is kept. */
  async #calculateOrKeep(
    budgetId: string,
    sideAccounts?: readonly NamedSideAccount[],
  ): Promise<number | null> {
    try {
      const { budgetLines, transactions } =
        await this.repo.fetchBudgetDataForRecalc(budgetId, sideAccounts);
      return calculateEndingBalanceFromMetrics(budgetLines, transactions);
    } catch (error) {
      // An undecryptable amount (e.g. a legacy cross-DEK row) is skipped and logged instead of failing the caller, so one bad row neither persists a wrong balance nor blocks every recalculation or preview of this budget.
      if (this.#isDecryptFailure(error)) {
        this.logger.warn(
          { budgetId, operation: 'balance.recalc.skipped_undecryptable' },
          'Skipped ending balance recalculation: an amount could not be decrypted — last balance preserved',
        );
        return null;
      }
      throw error;
    }
  }

  #isDecryptFailure(error: unknown): boolean {
    return (
      error instanceof BusinessException &&
      error.code === ERROR_DEFINITIONS.ENCRYPTION_DECRYPT_FAILED.code
    );
  }

  /**
   * « Disponible à dépenser » of `month`/`year` as stored now and once
   * `sideAccounts` apply: the `ending_balance` of every budget of `budgetIds`
   * and of that month is recomputed with them, the others stay as stored.
   * Nothing is written. `null` without a budget that month.
   */
  async previewAvailable(input: {
    userId: string;
    month: number;
    year: number;
    budgetIds: readonly string[];
    sideAccounts: readonly NamedSideAccount[];
  }): Promise<{ before: number; after: number } | null> {
    const budgets = await this.repo.fetchAllBudgetsForRollover(input.userId);
    const current = budgets.find(
      (budget) => budget.month === input.month && budget.year === input.year,
    );
    if (!current) return null;

    const availableWith = async (
      recomputed: ReadonlySet<string>,
      sideAccounts?: readonly NamedSideAccount[],
    ) => {
      const rows = await Promise.all(
        budgets.map(async (budget) => ({
          id: budget.id,
          month: budget.month,
          year: budget.year,
          endingBalance: recomputed.has(budget.id)
            ? ((await this.#calculateOrKeep(budget.id, sideAccounts)) ??
              budget.endingBalance)
            : budget.endingBalance,
        })),
      );
      return BudgetFormulas.calculateRollover(rows, current.id)
        .availableToSpend;
    };

    const [before, after] = await Promise.all([
      availableWith(new Set([current.id])),
      availableWith(
        new Set([...input.budgetIds, current.id]),
        input.sideAccounts,
      ),
    ]);
    return { before, after };
  }
}
