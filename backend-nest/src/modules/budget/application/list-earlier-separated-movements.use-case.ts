import { Inject, Injectable } from '@nestjs/common';
import { periodIndex, separatedAccountIds } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import type { EarlierSeparatedMonth } from '../domain/budget.entity';
import { earlierSeparatedMonths } from '../domain/separated-sections';

/**
 * What is left to point on the separated accounts in the months before a
 * budget, for its comparison (PUL-391 decision D). Not cached: read when the
 * comparison opens and after each pointing.
 */
@Injectable()
export class ListEarlierSeparatedMovementsUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    @InjectPinoLogger(ListEarlierSeparatedMovementsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    budgetId: string,
    user: AuthenticatedUser,
  ): Promise<EarlierSeparatedMonth[]> {
    const budget = await this.repo.validateBudgetExists(budgetId);
    const accounts = await this.repo.fetchSideAccounts(
      'listEarlierSeparatedMovements',
    );
    const separatedIds = [...separatedAccountIds(accounts)];
    if (separatedIds.length === 0) return [];

    const budgets = (
      await this.repo.fetchAllBudgetsForRollover(user.id)
    ).filter((earlier) => periodIndex(earlier) < periodIndex(budget));
    if (budgets.length === 0) return [];
    const { budgetLines, transactions } =
      await this.repo.fetchSeparatedMovements(
        budgets.map(({ id }) => id),
        separatedIds,
      );
    const months = earlierSeparatedMonths(
      budgets,
      budgetLines,
      transactions,
      accounts,
      budget,
    );

    this.logger.info(
      {
        budgetId,
        userId: user.id,
        monthCount: months.length,
        operation: 'budget.earlierSeparatedMovements',
      },
      'Earlier separated movements listed',
    );
    return months;
  }
}
