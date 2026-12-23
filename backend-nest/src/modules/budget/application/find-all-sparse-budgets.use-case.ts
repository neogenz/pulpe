import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { type ListBudgetsQuery, PAY_DAY_MIN } from 'pulpe-shared';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import {
  calculateRolloverFromBudgets,
  fieldsRequireAggregates,
  fieldsRequireRollover,
} from '../domain/budget.formulas';
import type {
  Budget,
  BudgetAggregates,
  SparseBudgetItem,
} from '../domain/budget.entity';

const ALLOWED_SPARSE_FIELDS = [
  'month',
  'year',
  'rollover',
  'totalExpenses',
  'totalSavings',
  'totalIncome',
  'remaining',
];

@Injectable()
export class FindAllSparseBudgetsUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    @InjectInfoLogger(FindAllSparseBudgetsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    user: AuthenticatedUser,
    query: ListBudgetsQuery,
  ): Promise<SparseBudgetItem[]> {
    const requestedFields = query.fields!.split(',').map((f) => f.trim());
    const invalidFields = requestedFields.filter(
      (f) => !ALLOWED_SPARSE_FIELDS.includes(f),
    );

    if (invalidFields.length > 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_UNKNOWN_SPARSE_FIELDS,
        { fields: invalidFields.join(', ') },
        { operation: 'findAllSparse', userId: user.id },
      );
    }

    const needsAggregates = fieldsRequireAggregates(requestedFields);
    const needsRollover = fieldsRequireRollover(requestedFields);

    const budgetsList = await this.repo.fetchBudgetsWithFilters({
      limit: query.limit,
      offset: query.offset,
      year: query.year,
    });
    const budgetIds = budgetsList.map((b) => b.id);

    const [aggregatesMap, rolloversMap] = await Promise.all([
      needsAggregates
        ? this.repo.fetchBudgetAggregates(budgetIds)
        : new Map<string, BudgetAggregates>(),
      needsRollover
        ? this.fetchRolloversForBudgets(budgetsList, user)
        : new Map<string, number>(),
    ]);

    const items: SparseBudgetItem[] = budgetsList.map((budget) => ({
      budget,
      requestedFields,
      aggregates: aggregatesMap.get(budget.id),
      rollover: rolloversMap.get(budget.id),
    }));

    this.logger.info(
      {
        userId: user.id,
        count: items.length,
        operation: 'budget.listSparse',
      },
      'Sparse budgets fetched',
    );

    return items;
  }

  private async fetchRolloversForBudgets(
    budgets: Budget[],
    user: AuthenticatedUser,
  ): Promise<Map<string, number>> {
    if (budgets.length === 0) return new Map();

    try {
      // Every budget of the user, not only this page: a filtered-out month still carries over.
      const allBudgets = await this.repo.fetchAllBudgetsForRollover(user.id);
      const payDayOfMonth = user.payDayOfMonth ?? PAY_DAY_MIN;
      return new Map(
        budgets.map(({ id }) => [
          id,
          calculateRolloverFromBudgets(allBudgets, id, payDayOfMonth).rollover,
        ]),
      );
    } catch (error) {
      this.logger.warn(
        {
          userId: user.id,
          err: error,
          operation: 'fetchRolloversForBudgets',
        },
        'Failed to fetch rollovers, using fallback of 0',
      );
      return new Map(budgets.map(({ id }) => [id, 0]));
    }
  }
}
