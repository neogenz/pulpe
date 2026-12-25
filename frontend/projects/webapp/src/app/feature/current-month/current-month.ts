import { format } from 'date-fns';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { TOP_TOAST, Toasts } from '@core/toasts/toasts';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { formatLocalDate } from '@core/date/format-local-date';
import { trackLoading } from '@core/loading/loading-indicator';
import { ROUTES } from '@core/routing/routes-constants';
import {
  ProductTourService,
  TOUR_START_DELAY,
} from '@core/product-tour/product-tour.service';
import { BaseLoading } from '@ui/loading';
import { ResponsiveSheet } from '@ui/dialogs/responsive-sheet';
import { StateCard } from '@ui/state-card/state-card';
import {
  AddTransactionDialog,
  type AddTransactionDialogData,
} from './components/add-transaction-dialog';
import type { TransactionFormData } from './components/add-transaction-form';
import { transactionCreateSchema, type Transaction } from 'pulpe-shared';
import {
  FirstTransactionTracker,
  type FirstTransactionSource,
} from '@core/transaction';
import type { ReconciliationAdjustment } from '@pattern/reconcile-accounts/reconcile-accounts-dialog';
import { ReconcileAccountsDialogService } from '@pattern/reconcile-accounts/reconcile-accounts-dialog.service';
import { DashboardStore } from './services/dashboard-store';

import { DashboardHero } from '@ui/dashboard-hero/dashboard-hero';
import { DashboardUncheckedForecasts } from './components/dashboard-unchecked-forecasts';
import { DashboardHistoryChart } from './components/dashboard-history-chart';
import { DashboardFutureProjectionChart } from './components/dashboard-future-projection-chart';
import { DashboardRecentTransactions } from './components/dashboard-recent-transactions';
import { DashboardSavingsSummary } from './components/dashboard-savings-summary';
import { DashboardNextMonth } from './components/dashboard-next-month';
import { DashboardMonthRecap } from './components/dashboard-month-recap';
import { AndroidBetaInvite } from './components/android-beta-invite';
import {
  MonthRecapDialog,
  type MonthRecapDialogData,
  type MonthRecapDialogResult,
} from './components/month-recap-dialog';
import type { MonthRecap } from './services/dashboard-state';
import { UserSettingsStore } from '@core/user-settings';
import { dateFnsLocaleFor } from '@core/locale';
import { StorageService, STORAGE_KEYS } from '@core/storage';

import { firstValueFrom } from 'rxjs';

// Long enough to notice the mistake and travel to the button.
export const UNDO_WINDOW_MS = 6000;

// These toasts quote what the user typed: `ph-no-capture` keeps it out of
// session replays, and `amounts-visible` stops the hide-amounts blur, which
// shares that class, from disabling the Undo button.
const NAMED_TOAST_PANEL_CLASS = ['ph-no-capture', 'amounts-visible'];

// Which control on this page opened the add sheet.
type AddTransactionSource = Extract<
  FirstTransactionSource,
  'activation_prompt' | 'add_button'
>;

const monthRecapKey = ({ month, year }: MonthRecap): string =>
  `${year}-${String(month).padStart(2, '0')}`;

// The two things this page writes, and the two ways it takes them back.
type UndoableAction =
  | { readonly kind: 'check'; readonly id: string; readonly name: string }
  | {
      readonly kind: 'transaction';
      readonly id: string;
      readonly name: string;
    };

@Component({
  selector: 'pulpe-dashboard',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    BaseLoading,
    StateCard,
    TranslocoPipe,
    DashboardHero,
    DashboardUncheckedForecasts,
    DashboardRecentTransactions,
    DashboardSavingsSummary,
    DashboardNextMonth,
    DashboardHistoryChart,
    DashboardFutureProjectionChart,
    DashboardMonthRecap,
    AndroidBetaInvite,
  ],
  template: `
    <div class="flex flex-col gap-4 min-w-0" data-testid="dashboard-page">
      <header class="pulpe-page-header" data-testid="page-header">
        <h1
          class="page-title truncate min-w-0 shrink pb-0"
          data-testid="page-title"
        >
          {{ 'currentMonth.pageTitle' | transloco }}
        </h1>
        <div class="flex gap-2 items-center shrink-0 ml-auto">
          <!-- The tour explains « Engagé » and « Pointer », words this page
               uses everywhere, so it can be reopened from here. -->
          <button
            matIconButton
            (click)="openPageHelp($event)"
            [matTooltip]="'navigation.discoverPage' | transloco"
            [attr.aria-label]="'navigation.discoverPage' | transloco"
            data-testid="page-help-button"
          >
            <mat-icon aria-hidden="true">help_outline</mat-icon>
          </button>
          <!-- disabledInteractive keeps the focus on the button: with the
               native attribute, a keyboard user is sent back to the top of the
               page on every refresh. -->
          <button
            matIconButton
            (click)="refresh()"
            [disabled]="store.isLoading()"
            [disabledInteractive]="true"
            [matTooltip]="'currentMonth.refresh' | transloco"
            [attr.aria-label]="'currentMonth.refresh' | transloco"
            data-testid="refresh-button"
          >
            <mat-icon aria-hidden="true">refresh</mat-icon>
          </button>
        </div>
      </header>

      @if (store.isInitialLoading()) {
        <pulpe-base-loading
          [message]="'currentMonth.loadingMessage' | transloco"
          size="large"
          testId="dashboard-loading"
        />
      } @else if (store.budget()) {
        <div class="flex flex-col gap-8">
          @if (monthRecap(); as recap) {
            <pulpe-dashboard-month-recap
              [recap]="recap"
              [currency]="currency()"
              (openDetails)="openMonthRecap(recap)"
              (dismiss)="dismissMonthRecap(recap)"
              data-testid="dashboard-block-month-recap"
            />
          }

          <pulpe-android-beta-invite />

          <!-- Hero "Disponible à dépenser" -->
          <pulpe-dashboard-hero
            [expenses]="store.totalExpenses()"
            [available]="store.totalAvailable()"
            [remaining]="store.remaining()"
            [budgetConsumedPercentage]="store.budgetConsumedPercentage()"
            [realizedExpenses]="store.realizedExpenses()"
            [realizedSavings]="store.totalSavingsRealized()"
            [realizedPercentage]="store.realizedPercentage()"
            [periodDates]="store.periodDates()"
            [period]="store.currentBudgetPeriod()"
            [rolloverAmount]="store.rolloverAmount()"
            [elapsedDayOfPeriod]="store.elapsedDayOfPeriod()"
            [paceStatus]="store.paceStatus()"
            [planExceedsAvailable]="store.isPlanBeyondAvailable()"
            [hasRecordedActivity]="store.hasRecordedActivity()"
            [showEngagedHint]="showPointingHints()"
            [currency]="currency()"
            (heroClick)="navigateToBudgetDetails()"
            (reconcileClick)="openReconcileAccounts()"
            data-testid="dashboard-block-hero"
            data-tour="dashboard-hero"
          />

          <!-- PUL-306: says why recording the first expense matters, right
               under the figure it keeps true. The first entry retires it. -->
          @if (showFirstExpenseInvite()) {
            <pulpe-state-card
              class="bg-surface-container-low rounded-3xl"
              variant="empty"
              [compact]="true"
              [title]="'currentMonth.firstExpenseInvite.title' | transloco"
              [message]="'currentMonth.firstExpenseInvite.message' | transloco"
              testId="first-expense-invite"
            >
              <!-- Tonal: the FAB below keeps the one filled primary on this
                   page, and the same label teaches that both open one sheet. -->
              <button
                matButton="tonal"
                class="mt-4"
                data-testid="first-expense-invite-button"
                (click)="openAddTransaction('activation_prompt')"
              >
                <mat-icon aria-hidden="true">add</mat-icon>
                {{ 'currentMonth.addTransactionFab' | transloco }}
              </button>
            </pulpe-state-card>
          }

          <!-- Fixed on screen, so its place in the markup only sets the tab
               order: right after the month's verdict, before the rows of every
               list. -->
          <button
            matFab
            extended
            (click)="openAddTransaction()"
            class="pulpe-fab"
            data-testid="add-transaction-fab"
            data-tour="add-transaction-fab"
          >
            <mat-icon aria-hidden="true">add</mat-icon>
            {{ 'currentMonth.addTransactionFab' | transloco }}
          </button>

          <!-- The list with an action on every row comes first in the markup
               too, so the tab order matches the reading order. -->
          <div
            class="dashboard-action-lists grid grid-cols-1 lg:grid-cols-2 gap-6"
            data-tour="dashboard-lists"
          >
            <pulpe-dashboard-unchecked-forecasts
              [forecasts]="store.uncheckedForecasts()"
              [separatedAccountNameByLineId]="
                store.separatedAccountNameByLineId()
              "
              [totalCount]="store.forecastsTotalCount()"
              [showPointerHint]="showPointingHints()"
              [consumptions]="store.consumptions()"
              [currency]="currency()"
              (toggleCheck)="checkBudgetLine($event)"
              (viewBudget)="navigateToBudgetDetails()"
              data-testid="dashboard-block-forecasts"
            />

            <pulpe-dashboard-recent-transactions
              [transactions]="store.recentTransactions()"
              [totalCount]="store.transactions().length"
              (viewBudget)="navigateToBudgetDetails()"
              (addTransaction)="openAddTransaction()"
              data-testid="dashboard-block-recent-transactions"
            />
          </div>
        </div>

        <!-- Read, not acted on, so folded by default: the daily visit ends
             above. Closed, the charts inside do not load. -->
        <!-- Outside the summary, because a summary is a button and a heading
             inside a button is not announced as one. -->
        <h2 class="sr-only">{{ 'currentMonth.outlookTitle' | transloco }}</h2>
        <details
          #outlookDetails
          class="dashboard-outlook"
          [open]="isOutlookExpanded()"
          (toggle)="syncOutlookExpanded(outlookDetails.open)"
        >
          <summary
            class="outlook-summary"
            data-testid="dashboard-outlook-summary"
          >
            <div class="min-w-0">
              <p
                class="text-title-medium font-bold text-on-surface leading-tight"
              >
                {{ 'currentMonth.outlookTitle' | transloco }}
              </p>
              <p
                class="text-body-small text-on-surface-variant font-medium mt-0.5"
              >
                {{ 'currentMonth.outlookHint' | transloco }}
              </p>
            </div>
            <mat-icon class="outlook-chevron shrink-0" aria-hidden="true"
              >expand_more</mat-icon
            >
          </summary>

          <div class="flex flex-col gap-6 pt-6">
            <!-- Future Projection Chart -->
            @defer (on viewport; prefetch on idle) {
              <pulpe-dashboard-future-projection-chart
                [forecasts]="store.upcomingBudgetsData()"
                [hasError]="store.historyError() !== undefined"
                (createMissingBudgets)="navigateToBudgetList()"
                (retry)="store.refreshData()"
                data-testid="dashboard-block-projection"
              />
            } @placeholder {
              <div
                class="bg-surface-container-low rounded-3xl min-h-[300px]"
              ></div>
            } @loading (after 100ms; minimum 300ms) {
              <div
                class="bg-surface-container-low rounded-3xl min-h-[300px] flex items-center justify-center"
              >
                <pulpe-base-loading
                  [message]="'currentMonth.chartLoading' | transloco"
                  size="medium"
                  testId="projection-chart-loading"
                />
              </div>
            }

            <!-- Paired metrics: Savings Summary + Next Month -->
            <div class="grid grid-cols-1 lg:grid-cols-2 lg:items-start gap-6">
              <pulpe-dashboard-savings-summary
                [totalPlanned]="store.totalSavingsPlanned()"
                [totalRealized]="store.totalSavingsRealized()"
                [checkedCount]="store.savingsCheckedCount()"
                [totalCount]="store.savingsTotalCount()"
                [allLinesPointed]="store.areSavingsFullyPointed()"
                [currency]="currency()"
                (viewSavingsGoals)="navigateToSavingsGoals()"
                data-testid="dashboard-block-savings"
              />

              <!-- The card is told that the request failed: the empty months it
                   receives would otherwise read as « no budget » and invite the
                   user to create one that exists. -->
              <pulpe-dashboard-next-month
                [forecast]="store.upcomingBudgetsData()[0]"
                [estimatedRollover]="store.remaining()"
                [hasError]="store.historyError() !== undefined"
                [currency]="currency()"
                (navigateToBudgets)="navigateToBudgetList()"
                (retry)="store.refreshData()"
                data-testid="dashboard-block-next-month"
              />
            </div>

            <!-- History Chart -->
            @defer (on viewport; prefetch on idle) {
              <pulpe-dashboard-history-chart
                [history]="store.historyData()"
                [hasError]="store.historyError() !== undefined"
                (retry)="store.refreshData()"
                data-testid="dashboard-block-history"
              />
            } @placeholder {
              <div
                class="bg-surface-container-low rounded-3xl min-h-[300px]"
              ></div>
            } @loading (after 100ms; minimum 300ms) {
              <div
                class="bg-surface-container-low rounded-3xl min-h-[300px] flex items-center justify-center"
              >
                <pulpe-base-loading
                  [message]="'currentMonth.chartLoading' | transloco"
                  size="medium"
                  testId="history-chart-loading"
                />
              </div>
            }
          </div>
        </details>
      } @else if (store.error() && !store.isBudgetMissing()) {
        <!-- Comes after the loaded page, so a failed reload keeps the figures
             on screen and only the refresh toast reports it. A loaded month
             without a budget is not an error: it goes to the card below. Any
             request counts, not only the month's: without the settings the
             month is never asked for, and the card below would offer to create
             a budget that already exists. -->
        <pulpe-state-card
          variant="error"
          testId="dashboard-error-container"
          data-testid="dashboard-error"
          [title]="'currentMonth.loadErrorTitle' | transloco"
          [message]="store.loadErrorMessage()"
          [actionLabel]="'common.retry' | transloco"
          (action)="store.refreshData()"
        />
      } @else {
        <pulpe-state-card
          variant="empty"
          testId="empty-state"
          [title]="
            'currentMonth.noBudgetTitle'
              | transloco: { period: budgetPeriodDisplayName() }
          "
          [message]="'currentMonth.noBudgetMessage' | transloco"
          [actionLabel]="'currentMonth.viewBudgets' | transloco"
          (action)="navigateToBudgetList()"
        />
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      position: relative;
      padding-bottom: 100px;
    }

    /* A rule and a wider gap mark where the month's summary ends and the
       work left to do begins. */
    .dashboard-action-lists {
      padding-top: var(--pulpe-section-gap-md);
      border-top: var(--pulpe-surface-border-subtle);
    }

    /* Every gap on this page is 24 or 32px, so a gap alone would not show
       the change of subject. */
    .dashboard-outlook {
      margin-top: var(--pulpe-section-gap-lg);
      padding-top: var(--pulpe-section-gap-lg);
      border-top: var(--pulpe-surface-border-subtle);
    }

    /* <details> already handles the keyboard, the expanded state and its
       announcement. */
    .outlook-summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      min-height: 64px;
      padding: 14px 16px;
      border-radius: var(--pulpe-surface-radius-card);
      cursor: pointer;
      list-style: none;
    }

    .outlook-summary::-webkit-details-marker {
      display: none;
    }

    /* Shows that this heading answers a click: it opens four of the page's
       blocks. */
    @media (hover: hover) {
      .outlook-summary:hover {
        background: color-mix(
          in srgb,
          var(--mat-sys-on-surface) 8%,
          transparent
        );
      }
    }

    .outlook-summary:active {
      background: color-mix(
        in srgb,
        var(--mat-sys-on-surface) 12%,
        transparent
      );
    }

    .outlook-summary:focus-visible {
      outline: 3px solid var(--mat-sys-primary);
      outline-offset: 2px;
    }

    .outlook-chevron {
      color: var(--mat-sys-on-surface-variant);
    }

    .dashboard-outlook[open] .outlook-chevron {
      transform: rotate(180deg);
    }

    /* The four blocks open and close by height instead of appearing in one
       frame. Without interpolate-size support, <details> keeps its instant toggle. */
    @media (prefers-reduced-motion: no-preference) {
      @supports (interpolate-size: allow-keywords) and
        selector(::details-content) {
        .dashboard-outlook {
          interpolate-size: allow-keywords;
        }

        .dashboard-outlook::details-content {
          block-size: 0;
          opacity: 0;
          overflow: clip;
          transition:
            block-size var(--pulpe-motion-slow) var(--pulpe-ease-standard),
            opacity var(--pulpe-motion-base) var(--pulpe-ease-standard),
            content-visibility var(--pulpe-motion-slow) allow-discrete;
        }

        .dashboard-outlook[open]::details-content {
          block-size: auto;
          opacity: 1;
        }
      }

      .outlook-chevron {
        transition: transform var(--pulpe-motion-base)
          var(--pulpe-ease-standard);
      }
    }
  `,
})
export default class Dashboard {
  protected readonly store = inject(DashboardStore);
  protected readonly currency = inject(UserSettingsStore).currency;
  protected readonly locale = inject(UserSettingsStore).locale;
  readonly #productTourService = inject(ProductTourService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #sheet = inject(ResponsiveSheet);
  readonly #router = inject(Router);
  readonly #toasts = inject(Toasts);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);
  readonly #storage = inject(StorageService);
  readonly #dialog = inject(MatDialog);
  readonly #reconcileAccountsDialog = inject(ReconcileAccountsDialogService);
  readonly #firstTransactionTracker = inject(FirstTransactionTracker);
  readonly #refreshPhase = signal<'idle' | 'requested' | 'running'>('idle');

  // Folded by default for the daily visit; opening it is remembered.
  readonly #outlookExpanded = signal(
    this.#storage.get(STORAGE_KEYS.DASHBOARD_OUTLOOK_EXPANDED) ?? false,
  );
  protected readonly isOutlookExpanded = this.#outlookExpanded.asReadonly();

  // The template passes the state of its own <details>, which spares a cast of
  // `Event.target` or a view query. Stored, because this page is destroyed on
  // every navigation.
  protected syncOutlookExpanded(isExpanded: boolean): void {
    this.#outlookExpanded.set(isExpanded);
    this.#storage.set(STORAGE_KEYS.DASHBOARD_OUTLOOK_EXPANDED, isExpanded);
  }

  // One closed month at a time: the key moves forward with the calendar, so a
  // recap dismissed in October cannot hide November's.
  readonly #seenMonthRecap = signal(
    this.#storage.get(STORAGE_KEYS.DASHBOARD_MONTH_RECAP_SEEN),
  );
  protected readonly monthRecap = computed(() => {
    const recap = this.store.previousMonthRecap();
    return recap && monthRecapKey(recap) !== this.#seenMonthRecap()
      ? recap
      : null;
  });

  protected dismissMonthRecap(recap: MonthRecap): void {
    const key = monthRecapKey(recap);
    this.#seenMonthRecap.set(key);
    this.#storage.set(STORAGE_KEYS.DASHBOARD_MONTH_RECAP_SEEN, key);
  }

  protected async openMonthRecap(recap: MonthRecap): Promise<void> {
    const { month, year } = this.store.currentBudgetPeriod();
    const dialogRef = this.#dialog.open<
      MonthRecapDialog,
      MonthRecapDialogData,
      MonthRecapDialogResult
    >(MonthRecapDialog, {
      data: {
        recap,
        currentMonth: month,
        currentYear: year,
        currency: this.currency(),
      },
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    if (result === 'acknowledged') this.dismissMonthRecap(recap);
    if (result === 'details') {
      this.#router.navigate(['/budget', recap.budgetId]);
    }
  }

  // The definitions of « Engagé » and « Pointer » stay on their cards until the
  // user has pointed a line once.
  readonly #pointingLearned = signal(
    this.#storage.get(STORAGE_KEYS.DASHBOARD_POINTING_LEARNED) ?? false,
  );
  protected readonly showPointingHints = computed(
    () => !this.#pointingLearned(),
  );

  protected readonly showFirstExpenseInvite =
    this.store.isAwaitingFirstTransaction;

  #recordPointingLearned(): void {
    if (this.#pointingLearned()) return;
    this.#pointingLearned.set(true);
    this.#storage.set(STORAGE_KEYS.DASHBOARD_POINTING_LEARNED, true);
  }
  // Everything the toast on screen can take back. One list for checks and
  // recorded transactions, because Material shows a single snackbar: with two
  // lists, the second action would remove the way back to the first.
  #undoableActions: UndoableAction[] = [];
  #undoWindowTimeout: ReturnType<typeof setTimeout> | null = null;

  // In the user's own locale, like every other month name on this page.
  protected readonly budgetPeriodDisplayName = computed(() => {
    const period = this.store.currentBudgetPeriod();
    return format(new Date(period.year, period.month - 1, 1), 'MMMM yyyy', {
      locale: dateFnsLocaleFor(this.locale(), this.currency()),
    });
  });

  constructor() {
    trackLoading(this.store.isRefreshing);

    // Figures that come back unchanged show nothing, so a refresh confirms
    // itself. Two phases, because confirming on the first quiet tick would come
    // before the reload starts.
    effect(() => {
      // The verdict below reads `historyError()` and `store.isLoading()` leaves
      // history out, so wait for it too when its cards are open.
      const isLoading =
        this.store.isLoading() ||
        (this.isOutlookExpanded() && this.store.isHistoryLoading());
      const phase = untracked(this.#refreshPhase);
      if (phase === 'idle') return;
      if (isLoading) {
        this.#refreshPhase.set('running');
        return;
      }
      if (phase === 'running') {
        this.#refreshPhase.set('idle');
        // isLoading() falls on failure as on success, so the error is asked
        // for. History counts only while the fold is open: closed, nothing on
        // screen shows what failed.
        const failed =
          !!this.store.error() ||
          (this.isOutlookExpanded() && !!this.store.historyError());
        this.#notify(
          this.#transloco.translate(
            failed ? 'currentMonth.refreshFailed' : 'currentMonth.refreshed',
          ),
        );
      }
    });

    this.#destroyRef.onDestroy(() => this.#closeUndoWindow());

    afterNextRender(() => {
      const tourTimeout = setTimeout(
        () => this.#productTourService.startFirstRunTour(),
        TOUR_START_DELAY,
      );
      this.#destroyRef.onDestroy(() => clearTimeout(tourTimeout));
    });
  }

  // `disabledInteractive` keeps the greyed button clickable, so the guard is
  // here. It reads `isLoading` and not the phase: `reload()` does nothing while
  // a load is running, so the phase would wait for a reload that never starts
  // and leave the button dead for the rest of the visit.
  protected refresh(): void {
    // A press during a reload still gets an answer.
    if (this.store.isLoading()) {
      this.#notify(
        this.#transloco.translate('currentMonth.refreshAlreadyRunning'),
      );
      return;
    }
    this.#refreshPhase.set('requested');
    this.store.refreshData();
  }

  protected openPageHelp(event: Event): void {
    const trigger =
      event.currentTarget instanceof HTMLElement
        ? event.currentTarget
        : undefined;
    this.#productTourService.startPageTour('dashboard', trigger);
  }

  protected navigateToBudgetDetails(): void {
    const budgetId = this.store.budget()?.id;
    if (budgetId) {
      this.#router.navigate(['/budget', budgetId]);
    }
  }

  protected navigateToBudgetList(): void {
    this.#router.navigate(['/', ROUTES.BUDGET]);
  }

  protected navigateToSavingsGoals(): void {
    this.#router.navigate(['/', ROUTES.SAVINGS_GOALS]);
  }

  protected async checkBudgetLine(budgetLineId: string): Promise<void> {
    // Read before the mutation: a pointed line leaves `uncheckedForecasts`, so
    // afterwards there is no name left to put in the message.
    const name = this.store
      .uncheckedForecasts()
      .find((line) => line.id === budgetLineId)?.name;

    const outcome = await this.store.setChecked(
      { source: 'budgetLine', id: budgetLineId },
      true,
    );
    if (outcome.status === 'failed') {
      this.#notify(outcome.reason);
      return;
    }
    // A second tap on a line already gone: nothing happened, so nothing is
    // confirmed or undone.
    if (outcome.status === 'skipped' || name === undefined) return;

    this.#confirmWithUndo({ kind: 'check', id: budgetLineId, name });
  }

  // The toast confirms the write and carries the only way back from this page.
  // Each write restarts the window, and the undo then covers them all.
  #confirmWithUndo(action: UndoableAction): void {
    this.#undoableActions = [...this.#undoableActions, action];
    const actions = this.#undoableActions;

    const ref = this.#toasts.show(this.#undoWindowMessage(actions), {
      action:
        // Undoes everything in the window, so the label says how many once
        // there is more than one.
        actions.length === 1
          ? this.#transloco.translate('common.undo')
          : this.#transloco.translate('currentMonth.undoAll', {
              count: actions.length,
            }),
      duration: UNDO_WINDOW_MS,
      politeness: 'polite',
      panelClass: NAMED_TOAST_PANEL_CLASS,
    });
    ref.onAction().subscribe(() => {
      this.#closeUndoWindow();
      void this.#undoActions(actions);
    });

    // A timer of its own, because a toast closed by the undo and one closed by
    // another toast look the same. The definitions retire only when the window
    // ends: an undone check has taught nothing, and a card losing its text
    // would move the rows under the finger.
    if (this.#undoWindowTimeout) clearTimeout(this.#undoWindowTimeout);
    this.#undoWindowTimeout = setTimeout(
      () => this.#settleUndoWindow(),
      UNDO_WINDOW_MS,
    );
  }

  // The window is over and what it covered is now a fact. Time is one way to
  // get here; losing the snackbar to another message is the other.
  #settleUndoWindow(): void {
    if (this.#undoableActions.some((entry) => entry.kind === 'check'))
      this.#recordPointingLearned();
    this.#closeUndoWindow();
  }

  // « Pointé : Loyer » says what moved; a window holding both kinds can only
  // count them.
  #undoWindowMessage(actions: readonly UndoableAction[]): string {
    const checks = actions.filter((entry) => entry.kind === 'check');
    const message = this.#undoWindowHeadline(actions, checks.length);
    if (checks.length === 0) return message;

    // Says how many forecasts are left, not the money: « Disponible » counts
    // the plan whether or not it is pointed, so pointing never moves it.
    const left = this.store.uncheckedForecasts().length;
    if (left === 0) return message;
    return `${message} — ${this.#transloco.translate('currentMonth.uncheckedForecasts.stillToCheck', { count: left })}`;
  }

  #undoWindowHeadline(
    actions: readonly UndoableAction[],
    checkCount: number,
  ): string {
    if (actions.length === 1) {
      const [only] = actions;
      return this.#transloco.translate(
        only.kind === 'check'
          ? 'currentMonth.uncheckedForecasts.checked'
          : 'currentMonth.transactionAdded',
        { name: only.name },
      );
    }
    if (checkCount === actions.length)
      return this.#transloco.translate(
        'currentMonth.uncheckedForecasts.checkedMany',
        { count: actions.length },
      );
    if (checkCount === 0)
      return this.#transloco.translate('currentMonth.transactionAddedMany', {
        count: actions.length,
      });
    return this.#transloco.translate('currentMonth.undoWindowMixed', {
      count: actions.length,
    });
  }

  #closeUndoWindow(): void {
    this.#undoableActions = [];
    if (this.#undoWindowTimeout) {
      clearTimeout(this.#undoWindowTimeout);
      this.#undoWindowTimeout = null;
    }
  }

  // One at a time and in reverse, because each reversal recomputes the month on
  // the server. A refused one does not stop the others, and the report counts
  // the refusals.
  async #undoActions(actions: readonly UndoableAction[]): Promise<void> {
    let firstRefusal = '';
    let refusedCount = 0;
    for (const action of [...actions].reverse()) {
      const outcome =
        action.kind === 'check'
          ? await this.store.setChecked(
              { source: 'budgetLine', id: action.id },
              false,
            )
          : await this.store.deleteTransaction(action.id);
      if (outcome.status !== 'failed') continue;
      refusedCount += 1;
      if (!firstRefusal) firstRefusal = outcome.reason;
    }
    if (refusedCount === 0) return;
    this.#notify(
      refusedCount === 1
        ? firstRefusal
        : this.#transloco.translate('currentMonth.undoPartialFailure', {
            count: refusedCount,
          }),
    );
  }

  // Material shows a single snackbar, so this message takes the undo button
  // away and the undo window has to end with it.
  #notify(message: string, options?: typeof TOP_TOAST): void {
    this.#settleUndoWindow();
    this.#toasts.show(message, options);
  }

  // The dialog keeps the month it opened on. A refresh of that month moves the
  // figures; another month, or none, leaves it nothing to compare with or write
  // to.
  protected openReconcileAccounts(): void {
    const budget = this.store.budget();
    if (!budget) return;
    const budgetId = budget.id;
    void this.#reconcileAccountsDialog.open({
      realized: computed(() =>
        !this.#destroyRef.destroyed && this.store.budget()?.id === budgetId
          ? {
              balance: this.store.realizedBalance(),
              available: this.store.remaining(),
            }
          : null,
      ),
      ledger: computed(() => {
        const month = this.store.budget();
        return month?.id === budgetId ? month : null;
      }),
      setChecked: async (target, isChecked) => {
        const outcome = await this.store.setChecked(target, isChecked);
        // Top, so the toast stays clear of the full-height dialog's actions.
        if (outcome.status === 'failed') {
          this.#notify(outcome.reason, TOP_TOAST);
        }
        return outcome;
      },
      currency: this.currency,
      budgetId,
      period: { month: budget.month, year: budget.year },
      recordAdjustment: (adjustment) =>
        this.#recordAdjustment(budgetId, adjustment),
    });
  }

  // Writes one checked, free entry, and only while the page still holds the
  // month the dialog opened on: the amount was computed against its balance.
  // `false` keeps the dialog open with the label as typed.
  async #recordAdjustment(
    budgetId: string,
    adjustment: ReconciliationAdjustment,
  ): Promise<boolean> {
    if (this.store.budget()?.id !== budgetId) {
      this.#notify(
        this.#transloco.translate('currentMonth.addTransactionNoBudget'),
        TOP_TOAST,
      );
      return false;
    }
    const now = new Date();
    let added: Transaction;
    try {
      added = await this.store.addTransaction(
        transactionCreateSchema.parse({
          budgetId,
          name: adjustment.name,
          amount: adjustment.amount,
          kind: adjustment.kind,
          transactionDate: formatLocalDate(now),
          checkedAt: now.toISOString(),
        }),
      );
    } catch (error) {
      // Keep the retry and Back actions reachable inside the full-height dialog.
      this.#notify(this.#errorLocalizer.localizeApiError(error), TOP_TOAST);
      return false;
    }
    this.#firstTransactionTracker.recordCreated(
      adjustment.kind,
      'reconciliation',
    );
    this.#confirmWithUndo({
      kind: 'transaction',
      id: added.id,
      name: adjustment.name,
    });
    return true;
  }

  protected async openAddTransaction(
    source: AddTransactionSource = 'add_button',
  ): Promise<void> {
    await this.#sheet.open(AddTransactionDialog, {
      data: {
        persist: (transaction) => this.#addTransaction(transaction, source),
        effectMonth: () => this.store.movementEffectMonth(),
      } satisfies AddTransactionDialogData,
      dialogSize: { width: '720px' },
      panelClass: 'add-transaction-dialog',
      autoFocus: '[inputmode="decimal"]',
      // The dialog asks before dropping an entry, which it can only do if
      // Material does not close first.
      disableClose: true,
    });
  }

  // Returns the reason of a refusal, or null. The form waits for it before
  // closing, because it holds the only copy of what was typed.
  async #addTransaction(
    transaction: TransactionFormData,
    source: AddTransactionSource,
  ): Promise<string | null> {
    const budgetId = this.store.budget()?.id;
    // The form can outlive the month: coming back to the tab may load the next
    // one, and this is null until it arrives.
    if (!budgetId) {
      return this.#transloco.translate('currentMonth.addTransactionNoBudget');
    }
    const transactionCreate = {
      ...transaction,
      budgetId,
      transactionDate: formatLocalDate(new Date()),
    };
    let added: Transaction;
    try {
      added = await this.store.addTransaction(transactionCreate);
    } catch (error) {
      return this.#errorLocalizer.localizeApiError(error);
    }

    this.#firstTransactionTracker.recordCreated(transactionCreate.kind, source);

    this.#confirmWithUndo({
      kind: 'transaction',
      id: added.id,
      name: transactionCreate.name,
    });
    return null;
  }
}
