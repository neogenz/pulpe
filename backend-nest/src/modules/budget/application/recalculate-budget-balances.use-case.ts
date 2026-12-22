import { Inject, Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import { BudgetFormulas } from 'pulpe-shared';
import type { NamedSideAccount } from '@common/utils/side-accounts';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import type {
  PrecomputedBudgetRecalculationPort,
  EndingBalanceResult,
} from '../domain/ports/budget-recalculation.port';
import type { BudgetAvailablePreviewPort } from '../domain/ports/budget-available-preview.port';
import {
  calculateEndingBalanceFromMetrics,
  calculateRolloverFromBudgets,
} from '../domain/budget.formulas';

@Injectable()
export class RecalculateBudgetBalancesUseCase
  implements PrecomputedBudgetRecalculationPort, BudgetAvailablePreviewPort
{
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    @InjectInfoLogger(RecalculateBudgetBalancesUseCase.name)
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
      return await this.calculateEndingBalance(budgetId, sideAccounts);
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

  async calculateEndingBalance(
    budgetId: string,
    sideAccounts?: readonly NamedSideAccount[],
  ): Promise<number> {
    const { budgetLines, transactions } =
      await this.repo.fetchBudgetDataForRecalc(budgetId, sideAccounts);

    return calculateEndingBalanceFromMetrics(budgetLines, transactions);
  }

  async previewAvailable(input: {
    userId: string;
    month: number;
    year: number;
    payDayOfMonth: number;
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
      return BudgetFormulas.calculateRollover(
        rows,
        current.id,
        input.payDayOfMonth,
      ).availableToSpend;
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

  async getRollover(
    budgetId: string,
    payDayOfMonth: number,
  ): Promise<{ rollover: number; previousBudgetId: string | null }> {
    const userId = await this.repo.fetchBudgetUserId(budgetId);
    const allBudgets = await this.repo.fetchAllBudgetsForRollover(userId);

    if (!allBudgets.length) {
      return { rollover: 0, previousBudgetId: null };
    }

    const budgetsForFormula = allBudgets.map((b) => ({
      id: b.id,
      month: b.month,
      year: b.year,
      endingBalance: b.endingBalance ?? 0,
    }));

    return calculateRolloverFromBudgets(
      budgetsForFormula,
      budgetId,
      payDayOfMonth,
    );
  }
}
