import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type ListBudgetsQuery, PAY_DAY_MIN } from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import {
  BUDGET_REPOSITORY,
  type BudgetDataForRecalc,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import { FindAllSparseBudgetsUseCase } from './find-all-sparse-budgets.use-case';
import {
  calculateEndingBalanceFromMetrics,
  calculateRolloverFromBudgets,
} from '../domain/budget.formulas';
import type {
  Budget,
  BudgetWithRemaining,
  SparseBudgetItem,
} from '../domain/budget.entity';

type RolloverInput = {
  id: string;
  month: number;
  year: number;
  endingBalance: number;
};

export type FindAllBudgetsResult =
  | { kind: 'list'; budgets: BudgetWithRemaining[] }
  | { kind: 'sparse'; items: SparseBudgetItem[] };

@Injectable()
export class FindAllBudgetsUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    private readonly cacheService: CacheService,
    private readonly findAllSparseUseCase: FindAllSparseBudgetsUseCase,
    @InjectInfoLogger(FindAllBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    user: AuthenticatedUser,
    query?: ListBudgetsQuery,
  ): Promise<FindAllBudgetsResult> {
    const keyParts = [
      user.clientKey.toString('hex').slice(0, 16),
      query?.fields ?? '',
      query?.limit ?? '',
      query?.offset ?? 0,
      query?.year ?? '',
    ].join(':');
    const cacheKey = `budgets:list:${keyParts}`;
    return this.cacheService.getOrSet(user.id, cacheKey, 30_000, () =>
      this.fetchBudgetList(user, query),
    );
  }

  private async fetchBudgetList(
    user: AuthenticatedUser,
    query?: ListBudgetsQuery,
  ): Promise<FindAllBudgetsResult> {
    if (query?.fields) {
      const items = await this.findAllSparseUseCase.execute(user, query);
      return { kind: 'sparse', items };
    }

    const budgets = await this.repo.fetchAllBudgets();

    const rolloverInputs: RolloverInput[] = budgets.map((b) => ({
      id: b.id,
      month: b.month,
      year: b.year,
      endingBalance: b.endingBalance ?? 0,
    }));

    const enrichedBudgets = await this.enrichBudgetsWithRemaining(
      user,
      budgets,
      rolloverInputs,
    );

    return { kind: 'list', budgets: enrichedBudgets };
  }

  private async enrichBudgetsWithRemaining(
    user: AuthenticatedUser,
    budgets: Budget[],
    rolloverInputs: RolloverInput[],
  ): Promise<BudgetWithRemaining[]> {
    const payDayOfMonth = user.payDayOfMonth ?? PAY_DAY_MIN;
    const dataByBudget = await this.repo
      .fetchBudgetsDataForRecalc(budgets.map((b) => b.id))
      .catch((error: unknown) => {
        this.logger.warn(
          {
            userId: user.id,
            err: error,
            operation: 'enrichBudgetsWithRemaining',
          },
          'Failed to read the budget list movements, using stored ending balances',
        );
        return null;
      });

    return budgets.map((budget) => {
      const { rollover } = calculateRolloverFromBudgets(
        rolloverInputs,
        budget.id,
        payDayOfMonth,
      );
      const balance = dataByBudget
        ? this.#currentBalance(budget, dataByBudget.get(budget.id))
        : (budget.endingBalance ?? 0);
      return { ...budget, remaining: balance + rollover };
    });
  }

  #currentBalance(budget: Budget, data?: BudgetDataForRecalc): number {
    if (data) {
      return calculateEndingBalanceFromMetrics(
        data.budgetLines,
        data.transactions,
      );
    }
    this.logger.warn(
      {
        budgetId: budget.id,
        month: budget.month,
        year: budget.year,
        operation: 'enrichBudgetsWithRemaining',
      },
      'Used the stored ending balance: an amount of this month could not be decrypted',
    );
    return budget.endingBalance ?? 0;
  }
}
