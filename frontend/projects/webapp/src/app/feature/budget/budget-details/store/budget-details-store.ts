import {
  computed,
  effect,
  inject,
  Service,
  LOCALE_ID,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { cachedResource } from 'ngx-ziflux';
import {
  addRow,
  BudgetApi,
  budgetDetailsKey,
  calculateAllConsumptions,
  flattenSections,
  injectBudgetListResource,
  injectBudgetMonth,
  isLineEffectivelyChecked,
  patchRow,
  putRow,
  removeTransaction,
  saveLine,
  type CheckOutcome,
  type CheckTarget,
  type MonthEdit,
  type MonthWrite,
} from '@core/budget';
import { MoneyCache } from '@core/cache/money-cache';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { injectSavingsGoalListResource } from '@core/savings-goal/savings-goal-resources';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { isApiError, isTransientStatus } from '@core/api/api-error';
import { Logger } from '@core/logging/logger';
import { formatLocalDate } from '@core/date/format-local-date';
import { StorageService } from '@core/storage/storage.service';
import { STORAGE_KEYS } from '@core/storage/storage-keys';
import { UserSettingsStore } from '@core/user-settings';
import { FirstTransactionTracker } from '@core/transaction/first-transaction-tracker';
import {
  type BudgetDeletionImpact,
  type BudgetLine,
  type BudgetLineCreate,
  type BudgetLineSavingsWithdrawalCreate,
  type BudgetLineSavingsWithdrawalDeleteQuery,
  type BudgetLineSavingsWithdrawalResponse,
  type BudgetLineSpreadCreate,
  type BudgetLineSpreadResponse,
  type BudgetLineUpdate,
  type BudgetPeriod,
  type SpreadFromExistingPeriod,
  type SpreadOccurrence,
  type Transaction,
  type TransactionCreate,
  type TransactionImportDecision,
  type TransactionUpdate,
  API_ERROR_CODES,
  BudgetFormulas,
  compareBudgetPeriods,
  getBudgetPeriodForDate,
  moneyDifference,
} from 'pulpe-shared';
import type {
  SpreadOccurrenceViewModel,
  SpreadTracker,
} from '@ui/spread-occurrences-list';

import { catchError, firstValueFrom, map, throwError } from 'rxjs';
import { v4 as uuidv4 } from 'uuid';
import { normalizeText } from '@core/normalize-text';
import { TransactionApi } from '@core/transaction/transaction-api';
import { offsetMonth } from '../budget-line/create/spread.utils';
import {
  buildSpreadOccurrenceViewModels,
  buildSpreadTracker,
} from '../spread-occurrences/spread-occurrence.view-model';
import { TransactionImportApi } from '../transaction-import/transaction-import-api';
import type { TransactionImportOutcome } from '../transaction-import/transaction-import.view-model';

/**
 * What a write gives back: the server's answer, or the localized reason it was
 * refused. A write with nothing to return says the same thing with a plain
 * `string | null` — `null` meaning it went through.
 *
 * `retryable` says whether replaying the SAME request could land differently.
 * Only the submitters that offer a "Réessayer" action read it; a refusal the
 * server will repeat verbatim must not be offered a button that cannot work.
 */
export interface MutationOutcome<T> {
  data?: T;
  error?: string;
  retryable?: boolean;
}

type SendOutcome<T> =
  | { readonly isAccepted: true; readonly response: T }
  | {
      readonly isAccepted: false;
      readonly error: string;
      readonly retryable: boolean;
    };

/**
 * A refusal the server decided on (any 4xx it will reach again from the same
 * body) is final. A timeout, a rate limit, a 5xx or a transport failure is the
 * request not getting a verdict — that is what replaying is for, and for the
 * idempotent creates it is also what heals a lost post-commit response.
 */
function isRetryableFailure(error: unknown): boolean {
  return !isApiError(error) || isTransientStatus(error.status);
}

const JUST_CHECKED_LISTED_MS = 600;

@Service({ autoProvided: false })
export class BudgetDetailsStore {
  // ── 1. Dependencies ──
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #budgetApi = inject(BudgetApi);
  readonly #transactionApi = inject(TransactionApi);
  readonly #cache = inject(MoneyCache);
  readonly #transactionImportApi = inject(TransactionImportApi);
  readonly #logger = inject(Logger);
  readonly #storage = inject(StorageService);
  readonly #transloco = inject(TranslocoService);
  readonly #monthFormatter = new Intl.DateTimeFormat(inject(LOCALE_ID), {
    month: 'long',
  });
  readonly #userSettings = inject(UserSettingsStore);
  readonly #firstTransactionTracker = inject(FirstTransactionTracker);

  // ── 2. Internal state (private/writable) ──
  readonly #budgetId = signal<string | null>(null);

  readonly #isShowingOnlyUnchecked = signal<boolean>(
    this.#storage.get(STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED) ?? true,
  );
  readonly isShowingOnlyUnchecked = this.#isShowingOnlyUnchecked.asReadonly();

  // A line just pointed stays listed for a moment: without it the "À pointer"
  // filter removes it in the same frame and the pointing reward is never seen.
  readonly #justCheckedIds = signal<ReadonlySet<string>>(new Set());

  readonly #searchText = signal('');
  readonly searchText = this.#searchText.asReadonly();

  // Kept here, not in the section: the grid is rebuilt on each month switch and
  // a category the user folded would otherwise reopen.
  readonly #collapsedSections = signal<ReadonlySet<string>>(new Set());
  readonly collapsedSections = this.#collapsedSections.asReadonly();

  constructor() {
    effect(() => {
      this.#storage.set(
        STORAGE_KEYS.BUDGET_SHOW_ONLY_UNCHECKED,
        this.#isShowingOnlyUnchecked(),
      );
    });

    effect(() => {
      const prevId = this.previousBudgetId();
      const nextId = this.nextBudgetId();
      untracked(() => this.#prefetchMonths(prevId, nextId));
    });
  }

  // ── 3. Data loading (resource) ──
  readonly #netWorth = injectNetWorthResource();
  // Every account of Mon patrimoine by id: a line names the one it pays into.
  readonly linkedAssets = computed(
    () =>
      new Map(
        (this.#netWorth.value()?.assets ?? []).map((asset) => [
          asset.id,
          asset,
        ]),
      ),
  );
  readonly #month = injectBudgetMonth(this.#budgetId);

  readonly #allBudgetsResource = injectBudgetListResource();

  // PUL-12 — savings-goal names, so a saving envelope linked to a goal can show
  // and link to it across the detail surfaces.
  readonly #savingsGoalsResource = injectSavingsGoalListResource();

  // PUL-17 Lot C — cross-month occurrences of a spread group. Suspended (idle)
  // until a `spreadGroupId` is set when the user opens the occurrences panel.
  readonly #spreadGroupId = signal<string | null>(null);
  readonly #spreadOccurrencesResource = cachedResource<
    SpreadOccurrence[],
    { spreadGroupId: string }
  >({
    cache: this.#cache,
    cacheKey: (params) => ['budget', 'spread', params.spreadGroupId],
    params: () => {
      const id = this.#spreadGroupId();
      return id ? { spreadGroupId: id } : undefined;
    },
    loader: ({ params }) =>
      this.#budgetApi.getSpreadOccurrences$(params.spreadGroupId),
  });

  readonly spreadOccurrences = computed(
    () => this.#spreadOccurrencesResource.value() ?? [],
  );
  readonly isSpreadOccurrencesLoading =
    this.#spreadOccurrencesResource.isInitialLoading;
  readonly spreadOccurrencesError = this.#spreadOccurrencesResource.error;

  setSpreadGroupId(spreadGroupId: string | null): void {
    this.#spreadGroupId.set(spreadGroupId);
  }

  // PUL-17 — single source of the spread occurrences derived view, shared by all
  // 5 detail surfaces (was duplicated in each). Pure builders live in the
  // view-model; the store wires them reactively. Reference = the VIEWED budget
  // period (display: dimming/"Ici"); live = today, payDay-aware (realization:
  // "clôturé"). These are intentionally distinct axes.
  readonly #spreadReferencePeriod = computed<BudgetPeriod | null>(() => {
    const budget = this.budgetDetails();
    return budget ? { month: budget.month, year: budget.year } : null;
  });

  readonly #spreadLivePeriod = computed<BudgetPeriod>(() =>
    getBudgetPeriodForDate(new Date(), this.#userSettings.payDayOfMonth()),
  );

  readonly spreadOccurrenceViewModels = computed<SpreadOccurrenceViewModel[]>(
    () => {
      const reference = this.#spreadReferencePeriod();
      if (!reference) return [];
      return buildSpreadOccurrenceViewModels(
        this.spreadOccurrences(),
        reference,
        this.#spreadLivePeriod(),
      );
    },
  );

  readonly spreadTracker = computed<SpreadTracker | null>(() =>
    buildSpreadTracker(this.spreadOccurrenceViewModels()),
  );

  // Pay-day aware: the viewed budget is the one today falls in.
  readonly isViewingCurrentPeriod = computed<boolean>(() => {
    const reference = this.#spreadReferencePeriod();
    if (!reference) return false;
    return compareBudgetPeriods(reference, this.#spreadLivePeriod()) === 0;
  });

  // ── 4. Public selectors (readonly/computed) ──
  /** Both sides in one list. The selectors below read the budget side only. */
  readonly ledger = this.#month.ledger;
  readonly movementEffectMonth = this.#month.movementEffectMonth;
  readonly budgetDetails = this.#month.details;
  readonly isInitialLoading = this.#month.isInitialLoading;
  // The page renders this as a card that REPLACES the whole budget, so it means
  // one thing only: the budget could not be loaded. A refused mutation is not an
  // unloadable budget — it travels back through its own return value instead.
  readonly error = this.#month.error;
  readonly isStale = this.#month.isStale;

  // Goal id → name, for the linked-goal affordance on saving envelopes. Empty
  // (renders nothing) while the list is loading or when an id is stale.
  readonly savingsGoalNameById = computed<Map<string, string>>(() => {
    const goals = this.#savingsGoalsResource.value() ?? [];
    return new Map(goals.map((goal) => [goal.id, goal.name]));
  });

  readonly #budgetsList = computed(() =>
    this.#allBudgetsResource.error()
      ? []
      : (this.#allBudgetsResource.value() ?? []),
  );

  readonly #currentIndex = computed(() => {
    const currentId = this.#budgetId();
    return this.#budgetsList().findIndex((b) => b.id === currentId);
  });

  readonly previousBudgetId = computed(() => {
    const idx = this.#currentIndex();
    const budgets = this.#budgetsList();
    return idx > 0 ? budgets[idx - 1].id : null;
  });

  readonly nextBudgetId = computed(() => {
    const idx = this.#currentIndex();
    const budgets = this.#budgetsList();
    return idx >= 0 && idx < budgets.length - 1 ? budgets[idx + 1].id : null;
  });

  readonly hasPrevious = computed(() => this.previousBudgetId() !== null);
  readonly hasNext = computed(() => this.nextBudgetId() !== null);

  /**
   * Next CALENDAR month relative to the current budget (with year rollover).
   * Distinct from `nextBudgetId`, which is the next budget in the sorted list.
   * Used to gate the "report to next month" action (PUL-22, CA5): postponing
   * requires that the target month's budget already exists.
   */
  readonly #nextCalendarMonth = computed<{
    month: number;
    year: number;
  } | null>(() => {
    const details = this.budgetDetails();
    if (!details) return null;
    return details.month === 12
      ? { month: 1, year: details.year + 1 }
      : { month: details.month + 1, year: details.year };
  });

  readonly hasNextMonthBudget = computed<boolean>(() => {
    const next = this.#nextCalendarMonth();
    if (!next) return false;
    return this.#budgetsList().some(
      (b) => b.month === next.month && b.year === next.year,
    );
  });

  readonly nextMonthLabel = computed<string>(() => {
    const next = this.#nextCalendarMonth();
    if (!next) return '';
    return this.#monthFormatter.format(new Date(next.year, next.month - 1, 1));
  });

  readonly #budgetLines = computed<BudgetLine[]>(
    () => this.budgetDetails()?.budgetLines ?? [],
  );

  readonly previousMonthRollover = computed<number>(() => {
    const details = this.budgetDetails();
    return details?.rollover ?? 0;
  });

  readonly realizedBalance = computed<number>(() => {
    const details = this.budgetDetails();
    if (!details) return 0;
    return BudgetFormulas.calculateRealizedBalance(
      this.#budgetLines(),
      details.transactions,
      this.previousMonthRollover(),
    );
  });

  /** Envelope totals count a movement only under its forecast's kind, as the server does. */
  readonly financialTotals = computed(() => {
    const lines = this.#budgetLines();
    const transactions = this.budgetDetails()?.transactions ?? [];
    // Free movements weigh on `remaining` only, not on the three totals.
    const allocated = transactions.filter((tx) => tx.budgetLineId);

    return {
      income: BudgetFormulas.calculateTotalIncome(lines, allocated),
      expenses: BudgetFormulas.calculateTotalExpenseOnly(lines, allocated),
      savings: BudgetFormulas.calculateTotalSavings(lines, allocated),
      remaining: BudgetFormulas.calculateAllMetrics(
        lines,
        transactions,
        this.previousMonthRollover(),
      ).remaining,
    };
  });

  // PUL-292 — the viewed month is current OR future (payDay-aware). Never a
  // closed/past month: the "piocher dans son épargne" nudge only makes sense
  // for a month you can still act on. Reuses the spread period axes.
  readonly #isViewedMonthCurrentOrFuture = computed<boolean>(() => {
    const reference = this.#spreadReferencePeriod();
    if (!reference) return false;
    return compareBudgetPeriods(reference, this.#spreadLivePeriod()) >= 0;
  });

  // PUL-361 — only a month AFTER the live payday-aware period can be deleted.
  // The server owns the rule (409 otherwise); this only decides whether the
  // action is offered.
  readonly isViewedMonthFuture = computed<boolean>(() => {
    const reference = this.#spreadReferencePeriod();
    if (!reference) return false;
    return compareBudgetPeriods(reference, this.#spreadLivePeriod()) > 0;
  });

  // The recovery action shows whenever the viewed current/future month runs a
  // deficit worth acting on. An existing pioche does not hide it: a month can
  // dip back into deficit after a first withdrawal. Gated on the cent-level
  // deficit rather than raw `remaining`, so float dust cannot open the dialog.
  readonly shouldShowSavingsWithdrawalAction = computed<boolean>(() => {
    if (!this.budgetDetails()) return false;
    if (this.savingsWithdrawalDeficit() <= 0) return false;
    return this.#isViewedMonthCurrentOrFuture();
  });

  // The deficit to display, pre-fill and submit (positive magnitude, 0 when the
  // month is not in deficit). Quantizing once keeps those surfaces identical.
  readonly savingsWithdrawalDeficit = computed<number>(() => {
    const remaining = this.financialTotals().remaining;
    return Math.max(0, moneyDifference(0, remaining));
  });

  // PUL-292 — origin month label (month − 1, with year rollover) shared by every
  // "Remettre sur ton épargne" line of the viewed budget: they all repay a pioche
  // taken the month before.
  readonly savingsWithdrawalOriginLabel = computed<string>(() => {
    const details = this.budgetDetails();
    if (!details) return '';
    const origin = offsetMonth(
      { year: details.year, month: details.month },
      -1,
    );
    return this.#monthFormatter.format(
      new Date(origin.year, origin.month - 1, 1),
    );
  });

  // Separated accounts count too: « Tout est pointé » means every movement.
  readonly checkedItemsCount = computed<number>(() => {
    const ledger = this.ledger();
    if (!ledger) return 0;
    const { budgetLines: lines, transactions } = ledger;
    const consumptionMap = calculateAllConsumptions(lines, transactions);
    return (
      lines.filter((line) => isLineEffectivelyChecked(line, consumptionMap))
        .length +
      transactions.filter((transaction) => transaction.checkedAt != null).length
    );
  });

  readonly totalItemsCount = computed<number>(() => {
    const ledger = this.ledger();
    if (!ledger) return 0;
    return ledger.budgetLines.length + ledger.transactions.length;
  });

  readonly totalBudgetLinesCount = computed<number>(
    () => this.#budgetLines().length,
  );

  readonly filteredBudgetLines = computed<BudgetLine[]>(() =>
    this.#filterLines(
      this.#budgetLines(),
      this.budgetDetails()?.transactions ?? [],
    ),
  );

  readonly filteredTransactions = computed<Transaction[]>(() => {
    const details = this.budgetDetails();
    if (!details) return [];
    return this.#filterTransactions(
      this.filteredBudgetLines(),
      details.transactions,
    );
  });

  /**
   * One section per separated account, with the same checked filter and search
   * as the budget. Totals ignore the filters: they describe the whole month.
   * A section the filters empty is not listed.
   */
  readonly separatedSections = computed(() =>
    (this.budgetDetails()?.separatedAccounts ?? [])
      .map((section) => {
        const budgetLines = this.#filterLines(
          section.budgetLines,
          section.transactions,
        );
        return {
          ...section,
          budgetLines,
          transactions: this.#filterTransactions(
            budgetLines,
            section.transactions,
          ),
          income: BudgetFormulas.calculateTotalIncome(
            section.budgetLines,
            section.transactions,
          ),
          expenses: BudgetFormulas.calculateTotalExpenses(
            section.budgetLines,
            section.transactions,
          ),
        };
      })
      .filter(
        (section) =>
          section.budgetLines.length + section.transactions.length > 0,
      ),
  );

  #filterLines(lines: BudgetLine[], transactions: Transaction[]): BudgetLine[] {
    if (this.#isShowingOnlyUnchecked()) {
      const consumptionMap = calculateAllConsumptions(lines, transactions);
      const justChecked = this.#justCheckedIds();
      lines = lines.filter(
        (line) =>
          justChecked.has(line.id) ||
          !isLineEffectivelyChecked(line, consumptionMap),
      );
    }
    const search = normalizeText(this.#searchText());
    if (!search) return lines;

    const budgetLineIdsWithMatchingTx = new Set(
      transactions
        .filter(
          (tx) =>
            tx.budgetLineId &&
            (normalizeText(tx.name).includes(search) ||
              String(tx.amount).includes(search)),
        )
        .map((tx) => tx.budgetLineId),
    );

    return lines.filter(
      (line) =>
        normalizeText(line.name).includes(search) ||
        String(line.amount).includes(search) ||
        budgetLineIdsWithMatchingTx.has(line.id),
    );
  }

  #filterTransactions(
    visibleLines: BudgetLine[],
    transactions: Transaction[],
  ): Transaction[] {
    const visibleBudgetLineIds = new Set(visibleLines.map((line) => line.id));
    const search = normalizeText(this.#searchText());

    return transactions.filter((tx) => {
      if (tx.budgetLineId) {
        return visibleBudgetLineIds.has(tx.budgetLineId);
      }
      // Free transaction
      const passesCheckedFilter =
        !this.#isShowingOnlyUnchecked() ||
        tx.checkedAt === null ||
        this.#justCheckedIds().has(tx.id);
      if (!passesCheckedFilter) return false;
      if (!search) return true;
      return (
        normalizeText(tx.name).includes(search) ||
        String(tx.amount).includes(search)
      );
    });
  }

  #keepListedBriefly(id: string): void {
    this.#justCheckedIds.update((ids) => new Set(ids).add(id));
    setTimeout(
      () =>
        this.#justCheckedIds.update((ids) => {
          const next = new Set(ids);
          next.delete(id);
          return next;
        }),
      JUST_CHECKED_LISTED_MS,
    );
  }

  setIsShowingOnlyUnchecked(value: boolean): void {
    this.#isShowingOnlyUnchecked.set(value);
  }

  setSectionExpanded(title: string, expanded: boolean): void {
    // The panels emit (opened) on every render of an expanded section: a write
    // that changes nothing would still hand every section a new Set.
    if (this.#collapsedSections().has(title) !== expanded) return;
    this.#collapsedSections.update((current) => {
      const next = new Set(current);
      if (expanded) next.delete(title);
      else next.add(title);
      return next;
    });
  }

  setSearchText(value: string): void {
    this.#searchText.set(value);
  }

  setBudgetId(budgetId: string): void {
    this.#budgetId.set(budgetId);
  }

  // ── 5. Mutations ──

  /** Returns the localized error message on failure, or `null` on success. */
  async createBudgetLine(input: BudgetLineCreate): Promise<string | null> {
    const id = input.id ?? uuidv4();
    const now = new Date().toISOString();
    const created: BudgetLine = {
      ...input,
      id,
      createdAt: now,
      updatedAt: now,
      templateLineId: null,
      savingsGoalId: input.savingsGoalId ?? null,
      assetId: input.assetId ?? null,
      checkedAt: input.checkedAt ?? null,
    };
    return this.#refusal(
      await this.#send('Budget line create failed', {
        request: this.#budgetApi.createBudgetLine$({ ...input, id }),
        edit: (month) => ({
          ...month,
          budgetLines: addRow(month.budgetLines, created),
        }),
        saved: saveLine,
      }),
    );
  }

  // PUL-17 — a spread fans out across N months, possibly created on the way, so
  // there is no edit to show on this one before the refresh.
  async createBudgetLineSpread(
    input: BudgetLineSpreadCreate,
  ): Promise<MutationOutcome<BudgetLineSpreadResponse['data']>> {
    return this.#payload(
      await this.#send('Spread mutation failed', {
        request: this.#budgetApi.createBudgetLineSpread$(input),
      }),
    );
  }

  // PUL-292 — the pioche couple fans out across M and M+1, like the spread.
  async createSavingsWithdrawal(
    input: BudgetLineSavingsWithdrawalCreate,
  ): Promise<MutationOutcome<BudgetLineSavingsWithdrawalResponse['data']>> {
    return this.#payload(
      await this.#send('Savings withdrawal mutation failed', {
        request: this.#budgetApi.createSavingsWithdrawal$(input),
      }),
    );
  }

  // PUL-25 — a bank-statement import creates N free Réels server-side, all or
  // nothing. The caller needs the refusal code (a stale preview is recovered
  // differently from a plain failure), so this one keeps it.
  async importTransactions(
    budgetId: string,
    file: File,
    decisions: readonly TransactionImportDecision[] = [],
  ): Promise<TransactionImportOutcome> {
    const result = await this.#month.write({
      request: this.#transactionImportApi.import$(budgetId, file, decisions),
    });
    if (result.isAccepted) {
      this.#prefetchMonths(this.nextBudgetId());
      return { status: 'imported', result: result.response.data };
    }

    const { error } = result;
    const message = this.#apiErrorLocalizer.localizeApiError(error);
    // The Réels are committed and only the balances lag: the month is read again,
    // and the server already reported the late balances as critical.
    if (isImportRecalculationFailure(error)) {
      this.#cache.written();
      return { status: 'importedWithWarning', warning: message };
    }
    this.#logUnexpectedFailure('Transaction import failed', error);
    return {
      status: 'failed',
      message,
      code: isApiError(error) ? (error.code ?? null) : null,
    };
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async deleteSavingsWithdrawal(
    groupId: string,
    scope: BudgetLineSavingsWithdrawalDeleteQuery['scope'],
  ): Promise<string | null> {
    return this.#refusal(
      await this.#send('Savings withdrawal delete failed', {
        request: this.#budgetApi.deleteSavingsWithdrawal$(groupId, scope),
      }),
    );
  }

  // PUL-17 v1.1 — the server redistributes the total of an EXISTING prévision or
  // free transaction over N months, then DELETES the source.
  async spreadExistingBudgetLine(
    id: string,
    periods: SpreadFromExistingPeriod[],
  ): Promise<MutationOutcome<BudgetLineSpreadResponse['data']>> {
    return this.#payload(
      await this.#send('Spread mutation failed', {
        request: this.#budgetApi.spreadExistingBudgetLine$(id, periods),
      }),
    );
  }

  async spreadExistingTransaction(
    id: string,
    periods: SpreadFromExistingPeriod[],
  ): Promise<MutationOutcome<BudgetLineSpreadResponse['data']>> {
    return this.#payload(
      await this.#send('Spread mutation failed', {
        request: this.#budgetApi.spreadExistingTransaction$(id, periods),
      }),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async updateBudgetLine(data: BudgetLineUpdate): Promise<string | null> {
    const updatedAt = new Date().toISOString();
    return this.#refusal(
      await this.#send('Budget line update failed', {
        request: this.#budgetApi.updateBudgetLine$(data.id, data),
        edit: (month) => {
          // The database moves a forecast's movements only when its kind changes.
          const newKind = month.budgetLines.some(
            (line) => line.id === data.id && line.kind !== data.kind,
          )
            ? data.kind
            : undefined;
          return {
            ...month,
            budgetLines: patchRow(month.budgetLines, data.id, {
              ...data,
              updatedAt,
            }),
            transactions: month.transactions.map((tx) =>
              newKind && tx.budgetLineId === data.id
                ? { ...tx, kind: newKind }
                : tx,
            ),
          };
        },
      }),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async updateTransaction(
    id: string,
    data: TransactionUpdate,
  ): Promise<string | null> {
    const patch = { ...data, updatedAt: new Date().toISOString() };
    return this.#refusal(
      await this.#send('Transaction update failed', {
        request: this.#transactionApi.update$(id, data),
        edit: (month) => ({
          ...month,
          transactions: patchRow(month.transactions, id, patch),
        }),
      }),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async deleteBudgetLine(id: string): Promise<string | null> {
    return this.#refusal(
      await this.#send(
        'Budget line delete failed',
        {
          request: this.#budgetApi.deleteBudgetLine$(id),
          edit: (month) => {
            // Freed movements keep the account of the prévision they leave (CA46).
            const accountId =
              month.budgetLines.find((line) => line.id === id)?.accountId ??
              null;
            return {
              ...month,
              budgetLines: month.budgetLines.filter((line) => line.id !== id),
              transactions: month.transactions.map((tx) =>
                tx.budgetLineId === id
                  ? { ...tx, budgetLineId: null, accountId }
                  : tx,
              ),
            };
          },
        },
        'budget.forecastDeleteError',
      ),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async deleteTransaction(id: string): Promise<string | null> {
    return this.#refusal(
      await this.#send('Transaction delete failed', {
        request: this.#transactionApi.remove$(id),
        edit: removeTransaction(id),
      }),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async createAllocatedTransaction(
    transactionData: TransactionCreate,
  ): Promise<string | null> {
    const id = transactionData.id ?? uuidv4();
    const data = { ...transactionData, id };
    const now = new Date().toISOString();
    const created: Transaction = {
      ...data,
      budgetLineId: data.budgetLineId ?? null,
      transactionDate: data.transactionDate ?? formatLocalDate(new Date()),
      createdAt: now,
      updatedAt: now,
      checkedAt: data.checkedAt ?? null,
    };
    const outcome = await this.#send('Allocated transaction create failed', {
      request: this.#transactionApi.create$(data).pipe(
        // A lost response or failed recalculation can follow a committed insert.
        catchError((error) =>
          this.#budgetApi.getBudgetWithDetails$(data.budgetId).pipe(
            map((month) => {
              const written = flattenSections(month).transactions.find(
                (tx) => tx.id === data.id,
              );
              if (
                !written ||
                written.name !== data.name ||
                written.amount !== data.amount ||
                written.kind !== data.kind ||
                written.budgetLineId !== (data.budgetLineId ?? null) ||
                (written.checkedAt !== null) !== (data.checkedAt != null)
              )
                throw error;
              return { data: written };
            }),
            catchError(() => throwError(() => error)),
          ),
        ),
      ),
      edit: (month) => ({
        ...month,
        transactions: addRow(month.transactions, created),
      }),
      saved: (response) => (month) => {
        // Checked while this request was out: that answer is the newer one.
        const checkedAt =
          month.transactions.find((tx) => tx.id === id)?.checkedAt ??
          response.data.checkedAt;
        return {
          ...month,
          transactions: putRow(month.transactions, {
            ...response.data,
            checkedAt,
          }),
        };
      },
    });
    if (outcome.isAccepted) {
      this.#firstTransactionTracker.recordCreated(
        outcome.response.data.kind,
        'budget_details',
      );
    } else {
      this.reloadBudgetDetails();
    }
    return this.#refusal(outcome);
  }

  /**
   * Returns the localized error message on failure, or `null` on success.
   * A tap on a row already being written also returns `null`: the gesture was a
   * duplicate, so there is nothing to tell the user about.
   */
  async resetBudgetLineFromTemplate(id: string): Promise<string | null> {
    return this.#refusal(
      await this.#month.once(id, () =>
        this.#send('Error resetting budget line from template', {
          request: this.#budgetApi.resetBudgetLineFromTemplate$(id),
          saved: saveLine,
        }),
      ),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async postponeBudgetLine(id: string): Promise<string | null> {
    return this.#refusal(
      await this.#month.once(id, () =>
        this.#send('Error postponing item to next month', {
          request: this.#budgetApi.postponeBudgetLine$(id),
          edit: (month) => ({
            ...month,
            budgetLines: month.budgetLines.filter((line) => line.id !== id),
          }),
        }),
      ),
    );
  }

  /** Returns the localized error message on failure, or `null` on success. */
  async postponeTransaction(id: string): Promise<string | null> {
    return this.#refusal(
      await this.#month.once(id, () =>
        this.#send('Error postponing item to next month', {
          request: this.#transactionApi.postpone$(id),
          edit: removeTransaction(id),
        }),
      ),
    );
  }

  async toggleCheck(id: string): Promise<CheckOutcome> {
    return this.#toggle(
      { source: 'budgetLine', id },
      'Budget line check toggle failed',
      'budget.forecastToggleError',
    );
  }

  async toggleTransactionCheck(id: string): Promise<CheckOutcome> {
    return this.#toggle(
      { source: 'transaction', id },
      'Transaction check toggle failed',
      'budget.transactionToggleError',
    );
  }

  async checkAllAllocatedTransactions(
    budgetLineId: string,
  ): Promise<CheckOutcome> {
    const isLeftToCheck = (tx: Transaction) =>
      tx.budgetLineId === budgetLineId && tx.checkedAt === null;
    if (!this.ledger()?.transactions.some(isLeftToCheck)) {
      return { status: 'skipped' };
    }
    const now = new Date().toISOString();
    const checkAll: MonthEdit = (month) => ({
      ...month,
      budgetLines: month.budgetLines.map((line) =>
        line.id === budgetLineId
          ? { ...line, checkedAt: line.checkedAt ?? now, updatedAt: now }
          : line,
      ),
      transactions: month.transactions.map((tx) =>
        isLeftToCheck(tx) ? { ...tx, checkedAt: now } : tx,
      ),
    });
    const outcome = await this.#month.once(budgetLineId, () =>
      this.#send(
        'Bulk check-all failed',
        {
          request: this.#budgetApi.checkBudgetLineTransactions$(budgetLineId),
          edit: checkAll,
          saved: ({ data }) => {
            const checkedAtById = new Map(
              data.map(({ id, checkedAt }) => [id, checkedAt]),
            );
            return (month) => {
              const checked = checkAll(month);
              return {
                ...checked,
                transactions: checked.transactions.map((tx) => ({
                  ...tx,
                  checkedAt: checkedAtById.get(tx.id) ?? tx.checkedAt,
                })),
              };
            };
          },
          isCheck: true,
        },
        'budget.checkAllError',
      ),
    );
    if (!outcome) return { status: 'skipped' };
    return outcome.isAccepted
      ? { status: 'applied' }
      : { status: 'failed', reason: outcome.error };
  }

  /** What deleting month `id` takes with it, or `null` when unreadable. */
  async deletionImpact(id: string): Promise<BudgetDeletionImpact | null> {
    try {
      return await firstValueFrom(this.#budgetApi.getDeletionImpact$(id));
    } catch (error) {
      this.#logUnexpectedFailure('Budget deletion impact failed', error);
      return null;
    }
  }

  /**
   * Deletes month `id`, hands the page to `leave`, and only then invalidates.
   * The caller names the month: reading the viewed one here would delete
   * whichever month the user navigated to while the confirmation was open.
   * `false` means the server refused or never answered: nothing was deleted
   * and nothing was invalidated.
   */
  async deleteMonth(
    id: string,
    confirmLinks: boolean,
    leave: () => Promise<unknown>,
  ): Promise<boolean> {
    try {
      await firstValueFrom(this.#budgetApi.deleteBudget$(id, confirmLinks));
    } catch (error) {
      this.#logUnexpectedFailure('Budget month delete failed', error);
      return false;
    }

    // Invalidation only marks the list stale: the list page would first paint
    // the deleted month from it, then drop it. Write the month out of it first;
    // `set` reruns no loader.
    const budgets = this.#allBudgetsResource.value();
    if (budgets) {
      this.#allBudgetsResource.set(
        budgets.filter((budget) => budget.id !== id),
      );
    }
    // Any invalidation bumps the cache version, so every mounted resource
    // reruns its loader: one older than staleTime would refetch the deleted
    // id and flash a 404 on this page. Leave first, invalidate after.
    try {
      await leave();
    } finally {
      this.#cache.written();
    }
    return true;
  }

  reloadBudgetDetails(): void {
    this.#month.reload();
  }

  // ── 6. Private utility methods ──

  /** One write and, on a refusal, the reason to show: the server's own, unless `refusedKey` names a fixed one. */
  async #send<T>(
    logLabel: string,
    write: MonthWrite<T>,
    refusedKey?: string,
  ): Promise<SendOutcome<T>> {
    const result = await this.#month.write(write);
    if (result.isAccepted) {
      // A check moves no amount, so the next month's carry-over stands.
      if (!write.isCheck) this.#prefetchMonths(this.nextBudgetId());
      return result;
    }
    this.#logUnexpectedFailure(logLabel, result.error);
    return {
      isAccepted: false,
      error: refusedKey
        ? this.#transloco.translate(refusedKey)
        : this.#apiErrorLocalizer.localizeApiError(result.error),
      retryable: isRetryableFailure(result.error),
    };
  }

  #refusal(outcome: SendOutcome<unknown> | undefined): string | null {
    return outcome && !outcome.isAccepted ? outcome.error : null;
  }

  #payload<T>(outcome: SendOutcome<{ data: T }>): MutationOutcome<T> {
    return outcome.isAccepted
      ? { data: outcome.response.data }
      : { error: outcome.error, retryable: outcome.retryable };
  }

  async #toggle(
    target: CheckTarget,
    logLabel: string,
    refusedKey: string,
  ): Promise<CheckOutcome> {
    const row = this.#month.findRow(target);
    if (!row) return { status: 'skipped' };
    this.#keepListedBriefly(target.id);
    return this.#month.setChecked(target, row.checkedAt === null, (error) => {
      this.#logUnexpectedFailure(logLabel, error);
      return this.#transloco.translate(refusedKey);
    });
  }

  // A 4xx is the server's verdict on this exact body — a business refusal the
  // user already reads in a toast, and an ERROR log the on-call would page on
  // for nothing. Only a failure that never reached a verdict is worth logging,
  // which is the same partition `isRetryableFailure` already draws.
  #logUnexpectedFailure(message: string, error: unknown): void {
    if (isRetryableFailure(error)) this.#logger.error(message, error);
  }

  #prefetchMonths(...ids: (string | null)[]): void {
    for (const id of ids) {
      if (!id) continue;
      this.#cache
        .prefetch(budgetDetailsKey(id), () =>
          firstValueFrom(this.#budgetApi.getBudgetWithDetails$(id)),
        )
        .catch((error) => {
          this.#logger.warn(
            `[BudgetDetailsStore] Failed to prefetch budget ${id}`,
            error,
          );
        });
    }
  }
}

function isImportRecalculationFailure(error: unknown): boolean {
  return (
    isApiError(error) &&
    error.code === API_ERROR_CODES.TRANSACTION_IMPORT_RECALCULATION_FAILED
  );
}
