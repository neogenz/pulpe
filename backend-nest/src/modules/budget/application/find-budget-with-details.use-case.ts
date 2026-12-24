import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  BudgetFormulas,
  PAY_DAY_MIN,
  compareBudgetPeriods,
  getBudgetPeriodDates,
} from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import {
  BUDGET_REPOSITORY,
  type BudgetRepositoryPort,
} from '../domain/ports/budget-repository.port';
import type {
  BudgetForRollover,
  BudgetWithDetails,
  BudgetWithRelations,
} from '../domain/budget.entity';
import { driftHistory } from '../domain/drift-history';
import { checkingDays } from '../domain/checking-days';
import { separatedSections } from '../domain/separated-sections';

@Injectable()
export class FindBudgetWithDetailsUseCase {
  constructor(
    @Inject(BUDGET_REPOSITORY)
    private readonly repo: BudgetRepositoryPort,
    private readonly cacheService: CacheService,
    @InjectPinoLogger(FindBudgetWithDetailsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Read per request (singleton); tests override it. */
  now: () => Date = () => new Date();

  async execute(
    budgetId: string,
    user: AuthenticatedUser,
  ): Promise<BudgetWithDetails> {
    const clientKeyHash = user.clientKey.toString('hex').slice(0, 16);
    const cacheKey = `budgets:detail:${clientKeyHash}:${budgetId}`;
    return this.cacheService.getOrSet(user.id, cacheKey, 30_000, () =>
      this.fetchBudgetWithDetails(budgetId, user),
    );
  }

  private async fetchBudgetWithDetails(
    budgetId: string,
    user: AuthenticatedUser,
  ): Promise<BudgetWithDetails> {
    const payDayOfMonth = user.payDayOfMonth ?? PAY_DAY_MIN;
    const [dataRead, budgetsRead] = await Promise.allSettled([
      this.repo.fetchBudgetData(budgetId),
      this.repo.fetchAllBudgetsForRollover(user.id),
    ]);
    // In this order: an unknown budget answers 404 even when the list also fails.
    if (dataRead.status === 'rejected') throw dataRead.reason;
    if (budgetsRead.status === 'rejected') throw budgetsRead.reason;
    const data = dataRead.value;
    const budgets = budgetsRead.value;

    const { budgetLines, transactions, separatedAccounts } = separatedSections(
      data.budgetLines,
      data.transactions,
      data.accounts,
    );
    const { rollover, previousBudgetId } = BudgetFormulas.calculateRollover(
      budgets,
      budgetId,
    );

    const historyStart = performance.now();
    const history = await this.computeHistory(
      { ...data, budgetLines },
      budgets,
      payDayOfMonth,
    );
    const historyMs = performance.now() - historyStart;

    this.logger.info(
      {
        budgetId,
        transactionCount: transactions.length,
        budgetLineCount: budgetLines.length,
        historyMs: Math.round(historyMs),
        operation: 'budget.details.fetched',
      },
      'Budget details fetched successfully',
    );

    return {
      budget: data.budget,
      budgetLines,
      transactions,
      separatedAccounts,
      rollover,
      previousBudgetId,
      ...history,
    };
  }

  /**
   * The budgets strictly before this one, newest first, reduced to a prior.
   * Skipped entirely off the current pay-day period — past budgets never show
   * a projection, so the query cost isn't worth paying. A broken history
   * query must not break the rest of the screen: on failure this logs and
   * returns null rather than throwing.
   *
   * All previous budgets (not just the newest 12) are handed to
   * `fetchHistoryData` — `driftHistory` slices to the newest 12 CLOSED months
   * after filtering, so an unchecked recent budget never evicts an older
   * closed one from the sample.
   */
  private async computeHistory(
    { budget, budgetLines, accounts }: BudgetWithRelations,
    budgets: BudgetForRollover[],
    payDayOfMonth: number,
  ): Promise<Pick<BudgetWithDetails, 'history' | 'checkingDays'>> {
    const empty = { history: null, checkingDays: {} };
    const { startDate, endDate } = getBudgetPeriodDates(
      budget.month,
      budget.year,
      payDayOfMonth,
    );
    const now = this.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    if (today < startDate || today > endDate) return empty;

    try {
      const previous = budgets
        .filter((b) => compareBudgetPeriods(b, budget) < 0)
        .sort((a, b) => compareBudgetPeriods(b, a));
      const months = await this.repo.fetchHistoryData(previous, accounts);
      return {
        history: driftHistory(months, payDayOfMonth, now),
        checkingDays: checkingDays(budgetLines, months, budget, payDayOfMonth),
      };
    } catch (error) {
      this.logger.warn(
        { budgetId: budget.id, err: error, operation: 'budget.history.failed' },
        'History fetch failed; details still return with history null',
      );
      return empty;
    }
  }
}
