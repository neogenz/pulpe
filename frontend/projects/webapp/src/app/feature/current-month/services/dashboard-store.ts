import {
  computed,
  inject,
  Service,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  BudgetApi,
  calculateAllConsumptions,
  injectBudgetListResource,
  injectBudgetMonth,
  removeTransaction,
  saveTransaction,
  type BudgetLineConsumption,
  type CheckOutcome,
  type CheckTarget,
} from '@core/budget';
import { MoneyCache } from '@core/cache/money-cache';
import { DOCUMENT } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Logger } from '@core/logging/logger';
import { cachedResource } from 'ngx-ziflux';
import { filter, fromEvent } from 'rxjs';
import { UserSettingsStore } from '@core/user-settings';
import {
  type BudgetLine,
  type Transaction,
  type TransactionCreate,
  BudgetFormulas,
  checkingPriority,
  getBudgetPeriodDates,
  getBudgetPeriodForDate,
  isOutflowKind,
  moneyDifference,
} from 'pulpe-shared';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { TranslocoService } from '@jsverse/transloco';
import { FirstTransactionTracker } from '@core/transaction';
import { TransactionApi } from '@core/transaction/transaction-api';
import {
  type HistoryDataPoint,
  type MonthRecap,
  type UpcomingMonthForecast,
} from './dashboard-state';

const RECENT_TRANSACTIONS_LIMIT = 5;
const HISTORY_MONTHS_LIMIT = 6;
const UPCOMING_MONTHS_LIMIT = 12;
const MS_PER_DAY = 86_400_000;
// How far ahead of the clock spending may run before the card says so. Wider at
// the start of the month, when most household bills leave and a few days prove
// nothing.
const PACE_TOLERANCE_FLOOR_PERCENT = 5;
const PACE_TOLERANCE_START_PERCENT = 25;

// Half a franc either way, inclusive, on a cent-exact balance. Spelled out
// rather than left to `Math.round`, whose -0.5 → -0 the iOS mirror
// (`MonthRecap.outcome`) cannot reproduce.
const MONTH_RECAP_BALANCED_MARGIN = 0.5;

function monthRecapOutcome(endingBalance: number): MonthRecap['outcome'] {
  if (endingBalance >= MONTH_RECAP_BALANCED_MARGIN) return 'saved';
  if (endingBalance <= -MONTH_RECAP_BALANCED_MARGIN) return 'overspent';
  return 'balanced';
}

// A function and not a `Date`: the token is created once, so a tab left open
// overnight would keep yesterday's date and, after the pay day, load the wrong
// month.
export const DASHBOARD_NOW = new InjectionToken<() => Date>('DASHBOARD_NOW', {
  factory: () => () => new Date(),
});

@Service({ autoProvided: false })
export class DashboardStore {
  // ── 1. Dependencies ──
  readonly #budgetApi = inject(BudgetApi);
  readonly #transactionApi = inject(TransactionApi);
  readonly #userSettingsStore = inject(UserSettingsStore);
  readonly #logger = inject(Logger);
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);
  readonly #firstTransactionTracker = inject(FirstTransactionTracker);

  // ── 2. State ──
  readonly #clock = inject(DASHBOARD_NOW);
  readonly #currentDate = signal(this.#clock());

  constructor() {
    // Coming back to the tab refreshes the date, which picks the month to load,
    // and the list, because that month may have been created elsewhere.
    const document = inject(DOCUMENT);
    fromEvent(document, 'visibilitychange')
      .pipe(
        filter(() => document.visibilityState === 'visible'),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        const { month } = this.currentBudgetPeriod();
        this.#currentDate.set(this.#clock());
        if (this.currentBudgetPeriod().month !== month) this.#budgets.reload();
      });
    void this.#firstTransactionTracker.load();
  }

  readonly #payDayOfMonth = this.#userSettingsStore.payDayOfMonth;

  readonly currentBudgetPeriod = computed(() => {
    const payDay = this.#payDayOfMonth();
    return getBudgetPeriodForDate(this.#currentDate(), payDay);
  });

  // ── 3. Resources ──
  // Settings first: without them the period falls back on the calendar month
  // and the page would show the wrong one. The resource says whether they are
  // known, never the value: a null `payDayOfMonth` is a real choice.
  readonly #budgets = injectBudgetListResource(
    () => this.#userSettingsStore.settings() !== undefined,
  );

  readonly #budgetId = computed(() => {
    const { month, year } = this.currentBudgetPeriod();
    return this.#budgets
      .value()
      ?.find((budget) => budget.month === month && budget.year === year)?.id;
  });

  readonly #month = injectBudgetMonth(this.#budgetId);

  readonly #historyResource = cachedResource<HistoryDataPoint[], object>({
    cache: inject(MoneyCache),
    cacheKey: ['budget', 'history'],
    loader: () => this.#budgetApi.getHistoryData$(),
  });

  // ── 4. Selectors ──
  /** The month of the current period, its movements included. */
  readonly budget = this.#month.details;

  /** The list answered, and it holds no month for this period. */
  readonly isBudgetMissing = computed(
    () => this.#budgets.value() !== undefined && !this.#budgetId(),
  );

  readonly transactions = computed<Transaction[]>(
    () => this.budget()?.transactions ?? [],
  );

  readonly recentTransactions = computed<Transaction[]>(() => {
    const txs = this.transactions();
    return txs
      .toSorted(
        (a, b) =>
          new Date(b.transactionDate).getTime() -
          new Date(a.transactionDate).getTime(),
      )
      .slice(0, RECENT_TRANSACTIONS_LIMIT);
  });

  readonly budgetLines = computed<BudgetLine[]>(
    () => this.budget()?.budgetLines ?? [],
  );

  // Kept apart from the two lists above: they feed every figure of the month,
  // and a separated movement is outside all of them.
  readonly separatedAccounts = computed(
    () => this.budget()?.separatedAccounts ?? [],
  );

  readonly #isSettingsLoading = computed(() =>
    this.#userSettingsStore.isLoading(),
  );

  // Not every request: history only feeds folded blocks, which show their own
  // loading and errors.
  readonly isLoading = computed(
    () =>
      this.#isSettingsLoading() ||
      this.#budgets.isLoading() ||
      this.#month.isLoading(),
  );
  // For the refresh confirmation, which waits for history before judging the
  // result.
  readonly isHistoryLoading = computed(() => this.#historyResource.isLoading());
  // Shown as a full-page error card, so only what stops the month from loading
  // counts. The settings do, since nothing is asked without them. A refused
  // write returns its own reason.
  readonly error = computed(
    () =>
      this.#month.error() ??
      this.#budgets.error() ??
      this.#userSettingsStore.error(),
  );
  // Without a status or a code the server was not reached; any other failure
  // carries a reason the localizer can name.
  readonly loadErrorMessage = computed(() => {
    const error = this.error();
    if (!error) return '';
    const isTransportFailure =
      !isApiError(error) || (error.status === 0 && !error.code);
    return isTransportFailure
      ? this.#transloco.translate('currentMonth.loadErrorMessage')
      : this.#apiErrorLocalizer.localizeApiError(error);
  });
  // Separate from `error`: a failed history must not blank a page whose figures
  // loaded, and its charts would read the empty list as « no budgets yet ».
  readonly historyError = computed(() => this.#historyResource.error());

  readonly isInitialLoading = computed(
    () => this.isLoading() && !this.budget() && !this.isBudgetMissing(),
  );

  /** Figures are on screen while newer ones are asked for. */
  readonly isRefreshing = computed(
    () =>
      !this.isInitialLoading() &&
      (this.#budgets.isLoading() || this.#month.isLoading()),
  );

  readonly periodDates = computed(() => {
    const period = this.currentBudgetPeriod();
    const payDay = this.#payDayOfMonth();
    return getBudgetPeriodDates(period.month, period.year, payDay);
  });

  readonly timeElapsedPercentage = computed(() => {
    const dates = this.periodDates();
    if (!dates) return 0;
    const start = dates.startDate.getTime();
    const end = dates.endDate.getTime();
    const now = this.#currentDate().getTime();
    const elapsed = now - start;
    // Both bounds are midnights and both days count, hence the extra day:
    // without it the last day would read as over from its morning.
    const total = end - start + MS_PER_DAY;
    if (total <= 0) return 100;
    const percentage = (elapsed / total) * 100;
    return Math.round(Math.min(Math.max(0, percentage), 100));
  });

  // Counted in calendar days, the first being day 1: dividing milliseconds by
  // 24h drifts when the clocks change.
  readonly elapsedDayOfPeriod = computed(() => {
    const dates = this.periodDates();
    if (!dates) return 0;
    const startOfDay = (date: Date): number =>
      new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const elapsed =
      Math.round(
        (startOfDay(this.#currentDate()) - startOfDay(dates.startDate)) /
          MS_PER_DAY,
      ) + 1;
    const totalDays =
      Math.round(
        (startOfDay(dates.endDate) - startOfDay(dates.startDate)) / MS_PER_DAY,
      ) + 1;
    return Math.min(Math.max(elapsed, 1), Math.max(totalDays, 1));
  });

  readonly budgetConsumedPercentage = computed(() => {
    const available = this.totalAvailable();
    const expenses = this.totalExpenses();
    if (available <= 0) return expenses > 0 ? 100 : 0;
    const percentage = (expenses / available) * 100;
    return Math.round(Math.min(Math.max(0, percentage), 100));
  });

  // What has really gone out, savings included, while `totalExpenses` is mostly
  // the plan. The budget page uses the same formula.
  readonly realizedExpenses = computed<number>(() =>
    BudgetFormulas.calculateRealizedExpenses(
      this.budgetLines(),
      this.transactions(),
    ),
  );

  readonly realizedPercentage = computed(() => {
    const available = this.totalAvailable();
    const realized = this.realizedExpenses();
    if (available <= 0) return realized > 0 ? 100 : 0;
    const percentage = (realized / available) * 100;
    return Math.round(Math.min(Math.max(0, percentage), 100));
  });

  // Pointed savings tied to no line. `calculateRealizedSavings` leaves them
  // out, because they would inflate a goal's confirmed total.
  readonly #freeSavingsRealized = computed<number>(() =>
    this.transactions()
      .filter(
        (tx) =>
          tx.kind === 'saving' && tx.checkedAt != null && !tx.budgetLineId,
      )
      .reduce((sum, tx) => sum + tx.amount, 0),
  );

  // Money the plan did not foresee: spent outside every forecast, or beyond
  // what one set aside. Not all spending, because a pointed forecast counts in
  // full at once and the verdict would only follow the plan. Savings are not
  // spending.
  readonly #unplannedSpending = computed<number>(() => {
    const consumedByLine = new Map<string, number>();
    let freeSpending = 0;
    for (const tx of this.transactions()) {
      if (tx.checkedAt == null || tx.kind !== 'expense') continue;
      if (!tx.budgetLineId) {
        freeSpending += tx.amount;
        continue;
      }
      consumedByLine.set(
        tx.budgetLineId,
        (consumedByLine.get(tx.budgetLineId) ?? 0) + tx.amount,
      );
    }
    let overspend = 0;
    for (const line of this.budgetLines()) {
      if (line.kind !== 'expense') continue;
      overspend += Math.max(
        0,
        (consumedByLine.get(line.id) ?? 0) - line.amount,
      );
    }
    return freeSpending + overspend;
  });

  // Read from the plan and not from `totalExpenses`, which already contains the
  // unplanned spending this margin is compared with.
  readonly #plannedMargin = computed<number>(() => {
    let plannedOutflow = 0;
    for (const line of this.budgetLines()) {
      if (isOutflowKind(line.kind)) plannedOutflow += line.amount;
    }
    return this.totalAvailable() - plannedOutflow;
  });

  readonly paceStatus = computed<'on-track' | 'tight' | 'within-plan'>(() => {
    // Nothing beyond the plan is the good answer, not a lack of data.
    const unplanned = this.#unplannedSpending();
    if (moneyDifference(unplanned, 0) === 0) return 'within-plan';
    const margin = this.#plannedMargin();
    if (moneyDifference(margin, 0) <= 0) return 'tight';
    const share = Math.round(Math.min(100, (unplanned / margin) * 100));
    const elapsed = this.timeElapsedPercentage();
    const tolerance =
      PACE_TOLERANCE_FLOOR_PERCENT +
      ((PACE_TOLERANCE_START_PERCENT - PACE_TOLERANCE_FLOOR_PERCENT) *
        (100 - elapsed)) /
        100;
    return share <= elapsed + tolerance ? 'on-track' : 'tight';
  });

  // A plan that asks for more than the month brings is not overspending, so the
  // card has to tell them apart.
  readonly isPlanBeyondAvailable = computed<boolean>(
    () => moneyDifference(this.#plannedMargin(), 0) < 0,
  );

  // Any entry counts, even an income or an expense not pointed yet: the card
  // beside this one lists it.
  readonly hasRecordedActivity = computed<boolean>(
    () =>
      this.transactions().length > 0 ||
      this.budgetLines().some((line) => line.checkedAt != null),
  );

  // PUL-306: a budget and nothing ever recorded on the account. The month's own
  // list is read too, so an entry the tracker never heard of still retires the
  // invitation.
  readonly isAwaitingFirstTransaction = computed<boolean>(
    () =>
      !!this.budget() &&
      this.transactions().length === 0 &&
      this.#firstTransactionTracker.isAwaitingFirstTransaction(),
  );

  readonly movementEffectMonth = this.#month.movementEffectMonth;

  readonly rolloverAmount = computed<number>(
    () => this.budget()?.rollover ?? 0,
  );

  // The pointed side of the month, which is what a bank account can be held
  // against: what came in, what went out (savings included), and the report.
  readonly realizedBalance = computed<number>(() =>
    BudgetFormulas.calculateRealizedBalance(
      this.budgetLines(),
      this.transactions(),
      this.rolloverAmount(),
    ),
  );

  readonly #metrics = computed(() =>
    BudgetFormulas.calculateAllMetrics(
      this.budgetLines(),
      this.transactions(),
      this.rolloverAmount(),
    ),
  );

  readonly totalExpenses = computed<number>(
    () => this.#metrics().totalExpenses,
  );
  readonly totalAvailable = computed<number>(() => this.#metrics().available);
  readonly remaining = computed<number>(() => this.#metrics().remaining);

  // The previous month is closed once this one has a budget. Without a budget
  // in the history there is nothing to recap, as on a first month.
  readonly previousMonthRecap = computed<MonthRecap | null>(() => {
    if (!this.budget()) return null;
    const { month, year } = this.currentBudgetPeriod();
    const previous =
      month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
    const closed = this.#historyResource
      .value()
      ?.find((b) => b.month === previous.month && b.year === previous.year);
    if (!closed) return null;

    // `expenses` is the raw feed, savings inside: the figure the month's
    // result is defined against.
    const endingBalance = moneyDifference(closed.income, closed.expenses);
    return {
      budgetId: closed.id,
      ...previous,
      income: closed.income,
      expenses: closed.expenses,
      endingBalance,
      outcome: monthRecapOutcome(endingBalance),
      carriedOver: this.rolloverAmount(),
      startingAvailable: this.totalAvailable(),
    };
  });

  // A forecast funded by a savings goal is realized by recording the income:
  // the server refuses to check it (422). Deleting the goal clears the column
  // and the line can be pointed again.
  readonly #isPointable = (line: BudgetLine): boolean =>
    (line.recurrence === 'fixed' || line.recurrence === 'one_off') &&
    !line.sourceSavingsGoalId;

  readonly #pointableForecasts = computed<BudgetLine[]>(() =>
    this.budgetLines().filter(this.#isPointable),
  );

  readonly #separatedPointableForecasts = computed<BudgetLine[]>(() =>
    this.separatedAccounts().flatMap((section) =>
      section.budgetLines.filter(this.#isPointable),
    ),
  );

  /** The account each separated forecast belongs to, to group the list under its name. */
  readonly separatedAccountNameByLineId = computed<ReadonlyMap<string, string>>(
    () =>
      new Map(
        this.separatedAccounts().flatMap((section) =>
          section.budgetLines.map((line) => [line.id, section.accountName]),
        ),
      ),
  );

  // The card shows five rows, so the most useful come first: the days learned
  // from past months, then money going out, then the largest amounts, read as
  // the row prints them and not as planned.
  readonly uncheckedForecasts = computed<BudgetLine[]>(() => {
    const consumptions = this.consumptions();
    const days = this.budget()?.checkingDays ?? {};
    const today = this.elapsedDayOfPeriod();
    const remainingOf = (line: BudgetLine): number =>
      Math.max(0, consumptions.get(line.id)?.remaining ?? line.amount);
    const unchecked = (lines: BudgetLine[]) =>
      lines
        .filter((line) => line.checkedAt === null)
        .toSorted(
          (a, b) =>
            checkingPriority(days[a.id], today) -
              checkingPriority(days[b.id], today) ||
            Number(isOutflowKind(b.kind)) - Number(isOutflowKind(a.kind)) ||
            remainingOf(b) - remainingOf(a),
        );
    // The budget's, then each separated account's: the card groups the latter
    // under their account name.
    return [
      ...unchecked(this.#pointableForecasts()),
      ...this.separatedAccounts().flatMap((section) =>
        unchecked(section.budgetLines.filter(this.#isPointable)),
      ),
    ];
  });

  // The total the subtitle needs: « 10 » alone reads as a backlog with no end.
  readonly forecastsTotalCount = computed(
    () =>
      this.#pointableForecasts().length +
      this.#separatedPointableForecasts().length,
  );

  readonly consumptions = computed<Map<string, BudgetLineConsumption>>(() =>
    calculateAllConsumptions(
      this.#month.ledger()?.budgetLines ?? [],
      this.#month.ledger()?.transactions ?? [],
    ),
  );

  // `totalExpenses` contains the savings, and the chart draws both side by
  // side. Subtracted here so that bars, tooltip and spoken sentence agree.
  readonly historyData = computed<HistoryDataPoint[]>(() => {
    const all = this.#historyResource.value() ?? [];
    const current = this.currentBudgetPeriod();
    const currentScore = current.year * 12 + current.month;

    const pastAndPresent = all.filter(
      (b) => b.year * 12 + b.month <= currentScore,
    );
    return pastAndPresent
      .toSorted((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month))
      .slice(0, HISTORY_MONTHS_LIMIT)
      .toReversed()
      .map((b) => ({ ...b, expenses: Math.max(0, b.expenses - b.savings) }));
  });

  readonly upcomingBudgetsData = computed<UpcomingMonthForecast[]>(() => {
    const all = this.#historyResource.value() ?? [];
    const current = this.currentBudgetPeriod();
    const result: UpcomingMonthForecast[] = [];

    let nextMonth = current.month === 12 ? 1 : current.month + 1;
    let nextYear = current.month === 12 ? current.year + 1 : current.year;

    for (let i = 0; i < UPCOMING_MONTHS_LIMIT; i++) {
      const budget = all.find(
        (b) => b.month === nextMonth && b.year === nextYear,
      );
      result.push({
        month: nextMonth,
        year: nextYear,
        hasBudget: !!budget,
        income: budget?.income ?? null,
        expenses: budget?.expenses ?? null,
        savings: budget?.savings ?? null,
      });

      nextMonth++;
      if (nextMonth > 12) {
        nextMonth = 1;
        nextYear++;
      }
    }

    return result;
  });

  readonly totalSavingsPlanned = computed<number>(() =>
    BudgetFormulas.calculateTotalSavings(this.budgetLines(), []),
  );

  // The goal formula skips savings tied to no line, which is right for a goal.
  // This card says « Tu as mis de côté », so they are added back.
  readonly totalSavingsRealized = computed<number>(
    () =>
      BudgetFormulas.calculateRealizedSavings(
        this.budgetLines(),
        this.transactions(),
      ) + this.#freeSavingsRealized(),
  );

  // Counted like the amount beside it: a line is met when it is pointed or when
  // its transactions cover it.
  readonly savingsCheckedCount = computed<number>(() => {
    const consumedByLine = new Map<string, number>();
    for (const tx of this.transactions()) {
      if (tx.kind !== 'saving' || tx.checkedAt == null || !tx.budgetLineId) {
        continue;
      }
      consumedByLine.set(
        tx.budgetLineId,
        (consumedByLine.get(tx.budgetLineId) ?? 0) + tx.amount,
      );
    }
    const shortfalls: number[] = [];
    let met = 0;
    for (const line of this.budgetLines()) {
      if (line.kind !== 'saving') continue;
      const consumed = consumedByLine.get(line.id) ?? 0;
      if (line.checkedAt !== null || consumed >= line.amount) {
        met += 1;
        continue;
      }
      shortfalls.push(line.amount - consumed);
    }
    // The quick-add form cannot tie a saving to a line, so such a transfer
    // fills the smallest shortfalls first, which credits the most of it.
    let unallocated = this.#freeSavingsRealized();
    for (const shortfall of shortfalls.sort((a, b) => a - b)) {
      if (unallocated < shortfall) break;
      unallocated -= shortfall;
      met += 1;
    }
    return met;
  });

  // Stricter than the count above: a line covered by its transactions still
  // waits to be pointed in the list beside this card.
  readonly areSavingsFullyPointed = computed<boolean>(() =>
    this.budgetLines()
      .filter((line) => line.kind === 'saving')
      .every((line) => line.checkedAt !== null),
  );

  readonly savingsTotalCount = computed<number>(
    () => this.budgetLines().filter((line) => line.kind === 'saving').length,
  );

  // ── 5. Mutations ──
  refreshData(): void {
    // Refresh the date first, or « Actualiser » asks again for the outdated
    // month already on screen.
    this.#currentDate.set(this.#clock());
    // Settings first: the other requests wait for them, and the button of the
    // error card ends up here.
    this.#userSettingsStore.reload();
    this.#budgets.reload();
    this.#month.reload();
    this.#historyResource.reload();
  }

  // Shown once the server accepts it, and only in the month it was written to:
  // the page can load another one while the request is out.
  async addTransaction(data: TransactionCreate): Promise<Transaction> {
    const response = await this.#month.write({
      budgetId: data.budgetId,
      request: this.#transactionApi.create$(data),
      saved: saveTransaction,
    });
    return response.data;
  }

  // The reversal behind the confirmation toast: the caller has just promised an
  // undo, so an entry that is no longer here is refused, never skipped.
  async deleteTransaction(id: string): Promise<CheckOutcome> {
    if (!this.#month.findRow({ source: 'transaction', id })) {
      return {
        status: 'failed',
        reason: this.#transloco.translate('currentMonth.undoTransactionError'),
      };
    }
    try {
      await this.#month.write({
        request: this.#transactionApi.remove$(id),
        edit: removeTransaction(id),
      });
      return { status: 'applied' };
    } catch (error) {
      this.#logger.error('Delete transaction failed', {
        transactionId: id,
        error,
      });
      return {
        status: 'failed',
        reason: this.#apiErrorLocalizer.localizeApiError(error),
      };
    }
  }

  async setChecked(
    target: CheckTarget,
    isChecked: boolean,
  ): Promise<CheckOutcome> {
    const outcome = await this.#month.setChecked(target, isChecked, (error) => {
      this.#logger.error(`Toggle ${target.source} check failed`, {
        id: target.id,
        error,
      });
      return this.#apiErrorLocalizer.localizeApiError(error);
    });
    // A forecast is unchecked by an undo the page has just promised: having
    // nothing to undo is an answer to give, unlike a double tap on a check.
    return outcome.status === 'skipped' &&
      !isChecked &&
      target.source === 'budgetLine'
      ? {
          status: 'failed',
          reason: this.#transloco.translate('currentMonth.undoError'),
        }
      : outcome;
  }
}
