import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  linkedSignal,
  LOCALE_ID,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SearchBar } from '@ui/index';
import { StateCard } from '@ui/state-card/state-card';
import {
  calculateAllEnrichedConsumptions,
  calculateBudgetLineConsumption,
  type BudgetLineConsumption,
} from '@core/budget';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import {
  FEATURE_FLAGS,
  type BudgetLine,
  type BudgetLineSpreadResponse,
  type BudgetLineUpdate,
  type BudgetPeriod,
  type SupportedCurrency,
  type Transaction,
} from 'pulpe-shared';
import { UserSettingsStore } from '@core/user-settings';
import { AppCurrencyPipe, CURRENCY_CONFIG } from '@core/currency';
import { TagStore } from '@core/tag';
import { Logger } from '@core/logging/logger';
import { formatLocalDate } from '@core/date/format-local-date';
import { PostHogService } from '@core/analytics';
import { map } from 'rxjs/operators';
import { BudgetGrid } from './budget-grid';
import { BudgetTable } from './budget-table/budget-table';
import { SeparatedAccountSection } from './separated-account-section';
import { offsetMonth } from '../budget-line/create/spread.utils';
import type {
  BudgetLineTableItem,
  TransactionTableItem,
} from '../view-models/table-items.view-model';
import type { BudgetViewMode } from '../view-models/budget-view-mode';
import { BudgetItemDataProvider } from '../view-models/budget-item-data-provider';
import {
  collectPresentTagIds,
  filterTableRowsByTags,
} from '../view-models/tag-filter.util';
import { BudgetViewToggle } from './budget-view-toggle';
import { BudgetTableCheckedFilter } from './budget-table/budget-table-checked-filter';
import { BudgetTagFilter } from './budget-table/budget-tag-filter';
import { BudgetDetailsDialogService } from '../budget-details-dialog.service';
import { type WithdrawalRealizationContext } from '../allocated-transactions/create-dialog/form';
import { computeBudgetPeriodDateConstraints } from '../allocated-transactions/create-dialog/budget-period-date-constraints';
import { transactionCreateFromFormSchema } from './edit-transaction-form';
import {
  BudgetDetailsStore,
  type MutationOutcome,
} from '../store/budget-details-store';
import { determineCheckBehavior } from '../store/budget-details-check.utils';
import {
  computeEnvelopeSnackbarMessage,
  computeSpreadSnackbarMessage,
  computeTransactionSnackbarMessage,
  openMutationErrorSnackbar,
  spreadCreateEcho,
  submitSavingsWithdrawalWithRetry,
  submitSpreadWithRetry,
} from '../utils/budget-details-snackbar.utils';
import {
  TransactionImportDialog,
  type TransactionImportDialogData,
} from '../transaction-import/transaction-import-dialog';
import {
  importSuccessKey,
  type TransactionImportDialogResult,
} from '../transaction-import/transaction-import.view-model';

/**
 * Unified container component for displaying budget items.
 * Orchestrates between grid view (cards) and table view (mat-table).
 */
@Component({
  selector: 'pulpe-budget-items',
  imports: [
    AppCurrencyPipe,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslocoPipe,
    SearchBar,
    BudgetGrid,
    NgTemplateOutlet,
    SeparatedAccountSection,
    BudgetTable,
    BudgetViewToggle,
    BudgetTableCheckedFilter,
    BudgetTagFilter,
    StateCard,
  ],
  providers: [BudgetItemDataProvider],
  template: `
    <div class="flex flex-col gap-4">
      <!-- Header and monthly checking status -->
      <div
        class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"
      >
        <div class="min-w-0 flex-1">
          <!-- Focused from « Voir les autres à cocher » of the comparison;
               the scroll margin clears the phone's sticky toolbar and breadcrumb. -->
          <h2
            #itemsTitle
            id="budget-items-title"
            tabindex="-1"
            class="scroll-mt-32 text-title-large font-medium focus:outline-none"
          >
            {{ 'budget.envelopes' | transloco }}
          </h2>

          @if (store.checkedItemsCount() > 0) {
            <p
              class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-medium text-on-surface-variant"
              data-testid="budget-items-checking-summary"
              role="status"
              aria-live="polite"
            >
              <span>
                {{
                  'budget.forecastsThisMonth'
                    | transloco: { count: store.totalBudgetLinesCount() }
                }}
              </span>
              <span aria-hidden="true">·</span>
              @if (isAllChecked()) {
                <span class="font-medium text-primary">
                  {{ 'budget.allChecked' | transloco }}
                </span>
              } @else {
                <span class="tabular-nums">
                  {{
                    'budget.checkedSummary'
                      | transloco
                        : {
                            checked: store.checkedItemsCount(),
                            total: store.totalItemsCount(),
                          }
                  }}
                </span>
              }
              <span aria-hidden="true">·</span>
              <span class="inline-flex items-center gap-1">
                {{ 'budget.accountBalanceLabel' | transloco }}
                <strong
                  class="ph-no-capture font-medium tabular-nums text-on-surface"
                >
                  {{
                    'budget.accountBalance'
                      | transloco
                        : {
                            amount:
                              (store.realizedBalance()
                              | appCurrency: currency() : '1.0-0'),
                          }
                  }}
                </strong>
                <mat-icon
                  [matTooltip]="'budget.estimatedBalanceTooltip' | transloco"
                  matTooltipPosition="above"
                  matTooltipTouchGestures="auto"
                  [attr.aria-label]="'budget.estimatedBalanceInfo' | transloco"
                  role="img"
                  tabindex="0"
                  class="mat-icon-sm shrink-0 cursor-help text-on-surface-variant/60"
                  >info</mat-icon
                >
              </span>
            </p>
          } @else {
            <p class="mt-1 text-body-medium text-on-surface-variant">
              {{
                'budget.forecastsThisMonth'
                  | transloco: { count: store.totalBudgetLinesCount() }
              }}
            </p>
          }
        </div>
        @if (!isMobile()) {
          <pulpe-budget-view-toggle class="shrink-0" [(viewMode)]="viewMode" />
        }
      </div>

      <!-- Search -->
      <pulpe-search-bar
        [placeholder]="'budget.searchPlaceholder' | transloco"
        [value]="store.searchText()"
        (valueChange)="store.setSearchText($event)"
      />

      <!-- Filters and their related history action -->
      <div
        class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
          <pulpe-budget-table-checked-filter
            [isShowingOnlyUnchecked]="store.isShowingOnlyUnchecked()"
            (isShowingOnlyUncheckedChange)="
              store.setIsShowingOnlyUnchecked($event)
            "
          />

          <!-- PUL-18 — hidden when the budget has no tagged items -->
          @if (availableTags().length > 0) {
            <pulpe-budget-tag-filter
              [tags]="availableTags()"
              [isMobile]="isMobile()"
              [selectedTagIds]="selectedTagIds()"
              (selectedTagIdsChange)="selectedTagIds.set($event)"
            />
          }
        </div>

        <div class="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <!-- PUL-25 — secondary, text-weight: the FAB stays the one primary action -->
          @if (isTransactionImportEnabled()) {
            <button
              matButton
              (click)="openTransactionImportDialog()"
              data-testid="import-statement-button"
            >
              <mat-icon>upload_file</mat-icon>
              {{ 'transactionImport.open' | transloco }}
            </button>
          }
          @if (allUserTags().length > 0) {
            <button
              matButton
              (click)="openTagHistoryDialog()"
              [attr.aria-label]="'tagHistory.openAriaLabel' | transloco"
              data-testid="tag-history-open"
            >
              <mat-icon>insights</mat-icon>
              {{ 'tagHistory.open' | transloco }}
            </button>
          }
        </div>
      </div>

      <!-- Recreated per budget so a month switch swaps the cards in one frame instead of folding the old ones -->
      @for (id of [loadedBudgetId()]; track id) {
        <div class="budget-items-view-transition">
          <!-- Content -->
          @if (
            budgetTableData().length === 0 &&
            (store.searchText() || selectedTagIds().length > 0)
          ) {
            @if (!hasSeparatedRows()) {
              <pulpe-state-card
                variant="empty"
                [compact]="true"
                [title]="'budget.noForecastFound' | transloco"
                [actionLabel]="'common.clearSearch' | transloco"
                (action)="clearSearchAndTags()"
                testId="budget-no-forecast-found"
              />
            }
          } @else if (
            budgetTableData().length === 0 &&
            store.isShowingOnlyUnchecked() &&
            store.totalBudgetLinesCount() > 0
          ) {
            @if (!hasSeparatedRows()) {
              <pulpe-state-card
                variant="empty"
                [compact]="true"
                [title]="'budget.allCheckedFilterEmpty' | transloco"
                [message]="'budget.allCheckedFilterDescription' | transloco"
                [actionLabel]="'budget.showAllForecasts' | transloco"
                (action)="store.setIsShowingOnlyUnchecked(false)"
                testId="budget-all-checked"
              />
            }
          } @else if (isMobile() || viewMode() === 'envelopes') {
            <ng-container
              [ngTemplateOutlet]="gridTemplate"
              [ngTemplateOutletContext]="{
                lines: budgetLineItems(),
                transactionItems: transactionItems(),
                transactions: store.filteredTransactions(),
                foldScope: 'shared',
              }"
            />
          } @else {
            <pulpe-budget-table
              [tableData]="budgetTableData()"
              [savingsGoalNameById]="store.savingsGoalNameById()"
              [budgetPeriod]="budgetPeriod()"
              (update)="handleUpdateBudgetLine($event)"
              (delete)="handleDeleteItem($event)"
              (add)="openAddBudgetLineDialog()"
              (addTransaction)="openCreateAllocatedTransactionDialog($event)"
              (viewTransactions)="onViewTransactions($event)"
              (spread)="handleSpreadBudgetLine($event)"
              (spreadTransaction)="handleSpreadTransaction($event)"
              (resetFromTemplate)="handleResetFromTemplate($event)"
              (postpone)="handlePostponeItem($event)"
              (toggleCheck)="handleToggleCheck($event)"
              (toggleTransactionCheck)="handleToggleTransactionCheck($event)"
            />
          }
        </div>

        <ng-template
          #gridTemplate
          let-lines="lines"
          let-transactionItems="transactionItems"
          let-transactions="transactions"
          let-foldScope="foldScope"
        >
          <pulpe-budget-grid
            [foldScope]="foldScope"
            [currency]="currency()"
            [budgetLineItems]="lines"
            [savingsGoalNameById]="store.savingsGoalNameById()"
            [transactionItems]="transactionItems"
            [transactions]="transactions"
            [isMobile]="isMobile()"
            [hasNextMonthBudget]="store.hasNextMonthBudget()"
            [nextMonthLabel]="store.nextMonthLabel()"
            (edit)="startEditBudgetLine($event)"
            (delete)="handleDeleteItem($event)"
            (deleteTransaction)="handleDeleteItem($event)"
            (editTransaction)="handleEditAllocatedTransaction($event)"
            (add)="openAddBudgetLineDialog()"
            (addTransaction)="openCreateAllocatedTransactionDialog($event)"
            (spread)="handleSpreadBudgetLine($event)"
            (spreadTransaction)="handleSpreadTransaction($event)"
            (resetFromTemplate)="onResetFromTemplateClick($event)"
            (postpone)="handlePostponeBudgetLine($event)"
            (postponeTransaction)="handlePostponeTransaction($event)"
            (toggleCheck)="handleToggleCheck($event)"
            (toggleTransactionCheck)="handleToggleTransactionCheck($event)"
          />
        </ng-template>

        @for (row of separatedSectionRows(); track row.section.accountId) {
          <pulpe-separated-account-section
            [accountId]="row.section.accountId"
            [accountName]="row.section.accountName"
            [income]="row.section.income"
            [expenses]="row.section.expenses"
            [currency]="currency()"
          >
            <ng-container
              [ngTemplateOutlet]="gridTemplate"
              [ngTemplateOutletContext]="{
                lines: row.lines,
                transactionItems: row.transactionItems,
                transactions: row.section.transactions,
                foldScope: row.section.accountId,
              }"
            />
          </pulpe-separated-account-section>
        }
      }

      <!-- Footer -->
      @if (budgetTableData().length > 0) {
        <div class="flex justify-center pt-2">
          <button
            matButton
            (click)="openAddBudgetLineDialog()"
            data-testid="budget-items-add-line-button"
            data-tour="add-budget-line"
            class="gap-2 !h-11 !rounded-full !px-6"
          >
            <mat-icon>add</mat-icon>
            {{ 'budget.addEnvelope' | transloco }}
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .budget-items-view-transition > pulpe-budget-grid,
    .budget-items-view-transition > pulpe-budget-table {
      animation: budget-view-reveal var(--pulpe-motion-base)
        var(--pulpe-ease-emphasized);
    }

    @keyframes budget-view-reveal {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .budget-items-view-transition > pulpe-budget-grid,
      .budget-items-view-transition > pulpe-budget-table {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetItemsContainer {
  readonly #breakpointObserver = inject(BreakpointObserver);
  readonly #budgetItemDataProvider = inject(BudgetItemDataProvider);
  readonly #dialogService = inject(BudgetDetailsDialogService);
  readonly #storageService = inject(StorageService);
  protected readonly store = inject(BudgetDetailsStore);
  readonly #destroyRef = inject(DestroyRef);
  readonly #snackBar = inject(MatSnackBar);
  readonly #dialog = inject(MatDialog);
  readonly #injector = inject(Injector);
  readonly #transloco = inject(TranslocoService);
  readonly #logger = inject(Logger);
  readonly #userSettings = inject(UserSettingsStore);
  readonly #tagStore = inject(TagStore);
  readonly #postHog = inject(PostHogService);
  readonly #currencyPipe = new AppCurrencyPipe();
  readonly #monthFormatter = new Intl.DateTimeFormat(inject(LOCALE_ID), {
    month: 'long',
  });

  protected readonly currency = this.#userSettings.currency;
  protected readonly isTransactionImportEnabled = computed(() => {
    // Re-evaluates when PostHog resolves or refreshes its flags.
    this.#postHog.flagsVersion();
    return this.#postHog.isFeatureEnabled(FEATURE_FLAGS.TRANSACTION_IMPORT);
  });

  // Tag filter (PUL-18) — local UI state; applied on the built rows so the
  // consumption figures baked into each row stay correct.
  readonly #lastLoadedBudgetId = linkedSignal<
    string | undefined,
    string | undefined
  >({
    source: () => this.store.budgetDetails()?.id,
    computation: (budgetId, previous) => budgetId ?? previous?.value,
  });
  protected readonly loadedBudgetId = this.#lastLoadedBudgetId.asReadonly();
  readonly selectedTagIds = linkedSignal<string | undefined, string[]>({
    source: this.#lastLoadedBudgetId,
    computation: () => [],
  });
  readonly #selectedTagIdSet = computed(() => new Set(this.selectedTagIds()));
  private readonly itemsTitle =
    viewChild.required<ElementRef<HTMLElement>>('itemsTitle');

  /**
   * « Voir les autres à cocher » of the comparison: every item still to check,
   * whatever the search or the tags hid, with the list title in view and focused.
   */
  revealItemsToCheck(): void {
    this.store.setIsShowingOnlyUnchecked(true);
    this.clearSearchAndTags();
    const title = this.itemsTitle().nativeElement;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  }

  protected clearSearchAndTags(): void {
    this.store.setSearchText('');
    this.selectedTagIds.set([]);
  }

  readonly allUserTags = computed(() =>
    [...(this.#tagStore.tags.value() ?? [])].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
  );

  readonly availableTags = computed(() => {
    const details = this.store.budgetDetails();
    if (!details) return [];
    const presentIds = collectPresentTagIds([
      ...details.budgetLines,
      ...(details.transactions ?? []),
      ...(details.separatedAccounts ?? []).flatMap((section) => [
        ...section.budgetLines,
        ...section.transactions,
      ]),
    ]);
    const nameById = this.#tagStore.tagNameById();
    return [...presentIds]
      .map((id) => ({ id, name: nameById.get(id) ?? id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly locale = computed(
    () => CURRENCY_CONFIG[this.currency()].numberLocale,
  );

  protected readonly isAllChecked = computed(
    () =>
      this.store.totalItemsCount() > 0 &&
      this.store.checkedItemsCount() === this.store.totalItemsCount(),
  );

  // View mode toggle state (persisted in localStorage for desktop)
  readonly viewMode = signal<BudgetViewMode>(this.#getInitialViewMode());

  // Responsive
  readonly isMobile = toSignal(
    this.#breakpointObserver
      .observe(Breakpoints.Handset)
      .pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  // Full consumption data
  readonly #consumptions = computed(() =>
    calculateAllEnrichedConsumptions(
      this.store.filteredBudgetLines(),
      this.store.filteredTransactions(),
    ),
  );

  // View Model with pre-computed values (before the tag filter)
  readonly #tableRows = computed(() =>
    this.#budgetItemDataProvider.provideTableData({
      budgetLines: this.store.filteredBudgetLines(),
      transactions: this.store.filteredTransactions(),
      openingBalance: this.store.previousMonthRollover(),
      viewMode: this.viewMode(),
      searchText: this.store.searchText(),
      postpone: {
        hasNextMonthBudget: this.store.hasNextMonthBudget(),
        nextMonthLabel: this.store.nextMonthLabel(),
      },
      savingsWithdrawalOriginLabel: this.store.savingsWithdrawalOriginLabel(),
    }),
  );

  // Period of the displayed budget. Before it loads there is no table to edit
  // from, so the current period is a harmless stand-in rather than a null case
  // every consumer would have to carry.
  readonly budgetPeriod = computed<BudgetPeriod>(() => {
    const budget = this.store.budgetDetails();
    const now = new Date();
    return budget
      ? { month: budget.month, year: budget.year }
      : { month: now.getMonth() + 1, year: now.getFullYear() };
  });

  readonly budgetTableData = computed(() =>
    filterTableRowsByTags(
      this.#tableRows(),
      this.#selectedTagIdSet(),
      this.store.filteredTransactions(),
    ),
  );

  // Separated accounts: same rows as the budget, always as cards.
  protected readonly separatedSectionRows = computed(() =>
    this.store.separatedSections().flatMap((section) => {
      const rows = filterTableRowsByTags(
        this.#budgetItemDataProvider.provideTableData({
          budgetLines: section.budgetLines,
          transactions: section.transactions,
          searchText: this.store.searchText(),
          postpone: {
            hasNextMonthBudget: this.store.hasNextMonthBudget(),
            nextMonthLabel: this.store.nextMonthLabel(),
          },
        }),
        this.#selectedTagIdSet(),
        section.transactions,
      );
      const lines = rows.filter(
        (item): item is BudgetLineTableItem =>
          item.metadata.itemType === 'budget_line',
      );
      const transactionItems = rows.filter(
        (item): item is TransactionTableItem =>
          item.metadata.itemType === 'transaction',
      );
      // A tag filter that matches nothing of this account hides its section.
      return this.#selectedTagIdSet().size > 0 &&
        lines.length + transactionItems.length === 0
        ? []
        : [{ section, lines, transactionItems }];
    }),
  );

  /** A separated card lists something: « Tout est pointé » would be false. */
  protected readonly hasSeparatedRows = computed(() =>
    this.separatedSectionRows().some(
      (row) => row.lines.length + row.transactionItems.length > 0,
    ),
  );

  // Filtered items for grid view
  readonly budgetLineItems = computed(() =>
    this.budgetTableData().filter(
      (item): item is BudgetLineTableItem =>
        item.metadata.itemType === 'budget_line',
    ),
  );

  readonly transactionItems = computed(() =>
    this.budgetTableData().filter(
      (item): item is TransactionTableItem =>
        item.metadata.itemType === 'transaction',
    ),
  );

  constructor() {
    // Persist view mode changes to localStorage (desktop only)
    effect(() => {
      const mode = this.viewMode();
      const mobile = this.isMobile();
      if (!mobile) {
        this.#storageService.setString(STORAGE_KEYS.BUDGET_DESKTOP_VIEW, mode);
      }
    });
  }

  #getInitialViewMode(): BudgetViewMode {
    const stored = this.#storageService.getString(
      STORAGE_KEYS.BUDGET_DESKTOP_VIEW,
    );
    if (stored === 'table') {
      return 'table';
    }
    return 'envelopes';
  }

  protected async startEditBudgetLine(
    item: BudgetLineTableItem,
  ): Promise<void> {
    const result = await this.#dialogService.openEditBudgetLineDialog(
      item.data,
      this.budgetPeriod(),
    );
    if (result) {
      await this.handleUpdateBudgetLine(result);
    }
  }

  protected async handleUpdateBudgetLine(
    data: BudgetLineUpdate,
  ): Promise<void> {
    const error = await this.store.updateBudgetLine(data);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }
    this.#snackBar.open(
      this.#transloco.translate('budget.modificationSaved'),
      this.#transloco.translate('common.close'),
    );
  }

  protected async onViewTransactions(item: BudgetLineTableItem): Promise<void> {
    const consumption = this.#consumptions().get(item.data.id);
    if (!consumption) return;
    // PUL-17 — load the spread group so the detail dialog can show the
    // cross-month occurrences section; null clears it for non-spread lines.
    this.store.setSpreadGroupId(item.data.spreadGroupId ?? null);
    await this.openAllocatedTransactionsDialog({
      budgetLine: item.data,
      consumption,
    });
  }

  protected async handleSpreadBudgetLine(
    item: BudgetLineTableItem,
  ): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;

    const result = await this.#dialogService.openSpreadExisting({
      source: 'forecast',
      total: item.data.amount,
      month: budget.month,
      year: budget.year,
    });
    if (!result) return;

    const outcome = await this.#dialogService.runSpreadProcessing(
      () => this.store.spreadExistingBudgetLine(item.data.id, result.periods),
      {
        amount: item.data.amount,
        monthCount: result.periods.length,
        currency: this.currency(),
      },
    );
    this.#notifySpread(outcome);
  }

  protected async handleSpreadTransaction(item: Transaction): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;

    const result = await this.#dialogService.openSpreadExisting({
      source: 'transaction',
      total: item.amount,
      month: budget.month,
      year: budget.year,
    });
    if (!result) return;

    const outcome = await this.#dialogService.runSpreadProcessing(
      () => this.store.spreadExistingTransaction(item.id, result.periods),
      {
        amount: item.amount,
        monthCount: result.periods.length,
        currency: this.currency(),
      },
    );
    this.#notifySpread(outcome);
  }

  #notifySpread(
    outcome: MutationOutcome<BudgetLineSpreadResponse['data']>,
  ): void {
    if (outcome.error) {
      openMutationErrorSnackbar(outcome.error, this.#snackBar, this.#transloco);
      return;
    }
    const spread = outcome.data;
    if (!spread) return;
    const snackbarRef = this.#snackBar.open(
      computeSpreadSnackbarMessage(spread, this.#transloco),
      this.#transloco.translate('budgetLine.spread.successAction'),
      { duration: 6000 },
    );
    snackbarRef
      .onAction()
      .pipe(takeUntilDestroyed(this.#destroyRef))
      .subscribe(() => {
        this.store.setSpreadGroupId(spread.spreadGroupId);
        this.#dialogService.openSpreadOccurrences(this.isMobile());
      });
  }

  protected async openAllocatedTransactionsDialog(event: {
    budgetLine: BudgetLine;
    consumption: BudgetLineConsumption;
  }): Promise<void> {
    const result = await this.#dialogService.openAllocatedTransactionsDialog(
      event,
      this.isMobile(),
      {
        onToggleTransactionCheck: (id) => this.handleToggleTransactionCheck(id),
      },
    );

    if (!result) return;

    if (result.action === 'add') {
      await this.openCreateAllocatedTransactionDialog(event.budgetLine);
    } else if (result.action === 'delete' && result.transaction) {
      await this.handleDeleteTransaction(result.transaction);
    } else if (result.action === 'edit' && result.transaction) {
      await this.handleEditAllocatedTransaction(result.transaction);
    }
  }

  protected async openCreateAllocatedTransactionDialog(
    budgetLine: BudgetLine,
  ): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) {
      this.#logger.warn(
        'Cannot open create transaction dialog: budget not loaded',
      );
      return;
    }

    // PUL-329 v2 — la boîte soumet elle-même : un refus de solde y reste
    // affiché avec la saisie intacte, et seule une création acceptée la ferme.
    const transaction =
      await this.#dialogService.openCreateAllocatedTransactionDialog(
        budgetLine,
        this.isMobile(),
        {
          budgetMonth: budget.month,
          budgetYear: budget.year,
          payDayOfMonth: this.#userSettings.payDayOfMonth(),
        },
        (tx) => this.store.createAllocatedTransaction(tx),
        this.#withdrawalRealizationContext(budgetLine),
      );

    if (!transaction) return;

    this.#snackBar.open(
      this.#transloco.translate('budget.transactionAdded'),
      this.#transloco.translate('common.close'),
      { duration: 3000 },
    );
  }

  // PUL-329 QA fix — the dialog now owns submission (it awaits the store
  // mutation itself and only closes on success). This caller just supplies
  // that mutation and keeps the success toast for after closure.
  protected async handleEditAllocatedTransaction(
    transaction: Transaction,
  ): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;
    const updated =
      await this.#dialogService.openEditAllocatedTransactionDialog(
        transaction,
        {
          budgetMonth: budget.month,
          budgetYear: budget.year,
          payDayOfMonth: this.#userSettings.payDayOfMonth(),
        },
        (update) => this.store.updateTransaction(transaction.id, update),
      );
    if (!updated) return;
    this.#snackBar.open(
      this.#transloco.translate('budget.modificationSaved'),
      this.#transloco.translate('common.close'),
    );
  }

  protected async handleDeleteTransaction(
    transaction: Transaction,
  ): Promise<void> {
    const confirmed = await this.#dialogService.confirmDelete({
      title: this.#transloco.translate('budget.deleteTransaction', {
        name: transaction.name,
      }),
      message: this.#transloco.translate('budget.irreversibleAction'),
    });

    if (!confirmed) return;

    const error = await this.store.deleteTransaction(transaction.id);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }
    this.#snackBar.open(
      this.#transloco.translate('transaction.deleted'),
      this.#transloco.translate('common.close'),
      { duration: 3000 },
    );
  }

  /**
   * PUL-329 v2 — reste à sortir d'un retrait annoncé, `null` pour toute autre
   * ligne. Le nom survit à l'objectif, l'identifiant non : lui seul dit qu'un
   * débit est encore possible. Une source orpheline reste une prévision
   * ordinaire et ne propose aucune réalisation liée.
   */
  #withdrawalRealizationContext(
    budgetLine: BudgetLine,
  ): WithdrawalRealizationContext | null {
    const { sourceSavingsGoalId, sourceSavingsGoalName } = budgetLine;
    if (!sourceSavingsGoalId || !sourceSavingsGoalName) return null;
    const details = this.store.ledger();
    const { remaining } = calculateBudgetLineConsumption(
      budgetLine,
      details?.transactions ?? [],
    );
    return {
      goalId: sourceSavingsGoalId,
      goalName: sourceSavingsGoalName,
      remainingAmount: Math.max(0, remaining),
    };
  }

  protected async handleToggleCheck(budgetLineId: string): Promise<void> {
    const details = this.store.ledger();
    if (!details) return;

    const sourceLine = details.budgetLines.find(
      (line) => line.id === budgetLineId && line.sourceSavingsGoalId,
    );
    if (sourceLine) {
      await this.#toggleWithdrawalRealization(sourceLine);
      return;
    }

    const behavior = determineCheckBehavior(
      budgetLineId,
      details.budgetLines,
      details.transactions ?? [],
    );

    const shouldCascade =
      behavior === 'ask-cascade' &&
      (await this.#dialogService.confirmCheckAllocatedTransactions());

    const outcome = await this.store.toggleCheck(budgetLineId);
    if (outcome.status === 'failed') {
      openMutationErrorSnackbar(
        outcome.reason,
        this.#snackBar,
        this.#transloco,
      );
      return;
    }
    if (outcome.status === 'skipped') return;

    if (shouldCascade) {
      const cascadeOutcome =
        await this.store.checkAllAllocatedTransactions(budgetLineId);
      if (cascadeOutcome.status === 'failed') {
        openMutationErrorSnackbar(
          cascadeOutcome.reason,
          this.#snackBar,
          this.#transloco,
        );
        return;
      }
    }

    this.#showEnvelopeSnackbar(budgetLineId);
  }

  /**
   * Un retrait annoncé se pointe comme les autres prévisions : pointer crée le
   * revenu réel du reste (le serveur débite l'objectif et le marque pointé),
   * dépointer supprime ce revenu et rend l'argent à l'objectif. `checkedAt` de
   * la prévision n'est jamais posé : le serveur le refuse et le revenu serait
   * compté deux fois.
   */
  async #toggleWithdrawalRealization(line: BudgetLine): Promise<void> {
    const context = this.#withdrawalRealizationContext(line);
    if (!context) return;
    if (context.remainingAmount > 0) {
      await this.#realizeWithdrawal(line, context.remainingAmount);
      return;
    }

    const allocated = (this.store.ledger()?.transactions ?? []).filter(
      (tx) => tx.budgetLineId === line.id,
    );
    // Plusieurs revenus : lequel annuler est un choix, pas un réflexe.
    if (allocated.length !== 1) {
      const details = this.store.ledger();
      await this.openAllocatedTransactionsDialog({
        budgetLine: line,
        consumption: calculateBudgetLineConsumption(
          line,
          details?.transactions ?? [],
        ),
      });
      return;
    }
    const [transaction] = allocated;
    const amount =
      this.#currencyPipe.transform(
        transaction.amount,
        this.currency(),
        '1.2-2',
      ) ?? '';
    const confirmed = await this.#dialogService.confirmUnrealizeWithdrawal(
      amount,
      context.goalName,
    );
    if (!confirmed) return;
    const error = await this.store.deleteTransaction(transaction.id);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
    }
  }

  async #realizeWithdrawal(line: BudgetLine, amount: number): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;
    const { defaultDate } = computeBudgetPeriodDateConstraints(
      budget.month,
      budget.year,
      this.#userSettings.payDayOfMonth(),
    );
    const error = await this.store.createAllocatedTransaction(
      transactionCreateFromFormSchema.parse({
        budgetId: line.budgetId,
        budgetLineId: line.id,
        name: line.name,
        amount,
        kind: line.kind,
        transactionDate: formatLocalDate(defaultDate),
        isChecked: true,
        tagIds: [],
        conversion: null,
      }),
    );
    if (!error) return;
    // Solde insuffisant, conflit ou réseau : la boîte préremplie montre le
    // solde confirmé et laisse ajuster le montant.
    openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
    await this.openCreateAllocatedTransactionDialog(line);
  }

  protected async handleToggleTransactionCheck(
    transactionId: string,
  ): Promise<void> {
    const outcome = await this.store.toggleTransactionCheck(transactionId);
    if (outcome.status === 'failed') {
      openMutationErrorSnackbar(
        outcome.reason,
        this.#snackBar,
        this.#transloco,
      );
      return;
    }
    if (outcome.status === 'skipped') return;
    this.#showTransactionSnackbar(transactionId);
  }

  #showEnvelopeSnackbar(budgetLineId: string): void {
    const details = this.store.ledger();
    if (!details) return;
    const message = computeEnvelopeSnackbarMessage(
      budgetLineId,
      details.budgetLines,
      details.transactions,
      this.#userSettings.currency(),
      this.#transloco,
    );
    if (message) this.#snackBar.open(message, undefined, { duration: 3000 });
  }

  #showTransactionSnackbar(transactionId: string): void {
    const details = this.store.ledger();
    if (!details) return;
    const message = computeTransactionSnackbarMessage(
      transactionId,
      details.transactions,
      this.#userSettings.currency(),
      this.#transloco,
    );
    if (message) this.#snackBar.open(message, undefined, { duration: 3000 });
  }

  protected onResetFromTemplateClick(item: BudgetLineTableItem): void {
    this.handleResetFromTemplate(item.data.id);
  }

  protected async handleResetFromTemplate(budgetLineId: string): Promise<void> {
    const error = await this.store.resetBudgetLineFromTemplate(budgetLineId);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }
    this.#snackBar.open(
      this.#transloco.translate('budget.forecastReset'),
      this.#transloco.translate('common.close'),
    );
  }

  protected async handlePostponeBudgetLine(
    budgetLineId: string,
  ): Promise<void> {
    await this.#postpone(() => this.store.postponeBudgetLine(budgetLineId));
  }

  protected async handlePostponeTransaction(
    transactionId: string,
  ): Promise<void> {
    await this.#postpone(() => this.store.postponeTransaction(transactionId));
  }

  // The budget-table renders both budget lines and free transactions through a
  // single `postpone` output (id only), so route by item type — mirrors
  // handleDeleteItem.
  protected async handlePostponeItem(id: string): Promise<void> {
    const data = this.store.ledger();
    if (!data) return;

    const isBudgetLine = data.budgetLines.some((line) => line.id === id);
    if (isBudgetLine) {
      await this.handlePostponeBudgetLine(id);
    } else {
      await this.handlePostponeTransaction(id);
    }
  }

  async #postpone(mutate: () => Promise<string | null>): Promise<void> {
    const nextMonthLabel = this.store.nextMonthLabel();
    const confirmed = await this.#dialogService.confirmPostpone(nextMonthLabel);
    if (!confirmed) return;

    const error = await mutate();

    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }

    this.#snackBar.open(
      this.#transloco.translate('budget.postponed', { month: nextMonthLabel }),
      this.#transloco.translate('common.close'),
    );
  }

  protected async handleDeleteItem(id: string): Promise<void> {
    const data = this.store.ledger();
    if (!data) return;

    const budgetLine = data.budgetLines.find((line) => line.id === id);
    const transaction = data.transactions.find((tx) => tx.id === id);

    const item = budgetLine ?? transaction;
    if (!item) {
      this.#logger.error('Item not found', { id });
      return;
    }

    // PUL-292 — a line linked to a pioche opens the 3-way choice, not the binary
    // confirm: deleting one half must let the user keep the Revenu or cancel both.
    if (budgetLine?.savingsWithdrawalGroupId) {
      await this.#deleteLinkedWithdrawal(budgetLine);
      return;
    }

    const isBudgetLine = !!budgetLine;
    const title = isBudgetLine
      ? this.#transloco.translate('budget.deleteForecast')
      : this.#transloco.translate('budget.deleteTransaction', {
          name: item.name,
        });
    const message = this.#transloco.translate('budget.irreversibleAction');

    const confirmed = await this.#dialogService.confirmDelete({
      title,
      message,
    });

    if (!confirmed) return;

    if (isBudgetLine) {
      // A removed forecast is its own confirmation: the row is gone. Only its
      // refusal needs saying.
      const error = await this.store.deleteBudgetLine(id);
      if (error) {
        openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      }
      return;
    }

    const error = await this.store.deleteTransaction(id);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }
    this.#snackBar.open(
      this.#transloco.translate('transaction.deleted'),
      this.#transloco.translate('common.close'),
    );
  }

  protected async openTransactionImportDialog(): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;

    const dialogRef = this.#dialog.open<
      TransactionImportDialog,
      TransactionImportDialogData,
      TransactionImportDialogResult
    >(TransactionImportDialog, {
      data: { budgetId: budget.id },
      width: '640px',
      maxWidth: '95vw',
      maxHeight: '90vh',
      // Route injector — the dialog reads the route-scoped store and import API.
      injector: this.#injector,
    });
    const result = await firstValueFrom(dialogRef.afterClosed());
    if (!result) return;

    if (result.status === 'importedWithWarning') {
      openMutationErrorSnackbar(
        result.message,
        this.#snackBar,
        this.#transloco,
      );
      return;
    }
    const { createdCount, attachedCount } = result.result;
    this.#snackBar.open(
      this.#transloco.translate(importSuccessKey(result.result), {
        count: createdCount,
        attached: attachedCount,
      }),
      this.#transloco.translate('common.close'),
    );
  }

  protected openTagHistoryDialog(): void {
    const budget = this.store.budgetDetails();
    if (!budget || this.allUserTags().length === 0) return;

    this.#dialogService.openTagHistory({
      tags: this.allUserTags(),
      selectedTagId:
        this.selectedTagIds().length === 1
          ? this.selectedTagIds()[0]
          : undefined,
      endMonth: budget.month,
      endYear: budget.year,
      currency: this.currency(),
    });
  }

  async openAddBudgetLineDialog(): Promise<void> {
    const budget = this.store.budgetDetails();
    if (!budget) return;

    const result = await this.#dialogService.openAddBudgetLineDialog({
      id: budget.id,
      month: budget.month,
      year: budget.year,
    });
    if (!result) return;

    if (result.mode === 'spread') {
      await submitSpreadWithRetry(
        result.value,
        (value) =>
          this.#dialogService.runSpreadProcessing(
            () => this.store.createBudgetLineSpread(value),
            { ...spreadCreateEcho(value), currency: this.currency() },
          ),
        this.#snackBar,
        this.#transloco,
      );
      return;
    }
    if (result.mode === 'savingsWithdrawal') {
      await this.#openSavingsWithdrawalFlow(budget, result.prefill);
      return;
    }
    const error = await this.store.createBudgetLine(result.value);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
    }
  }

  async #openSavingsWithdrawalFlow(
    budget: { id: string; month: number; year: number },
    prefill?: {
      amount: number;
      source: string;
      inputCurrency: SupportedCurrency;
    },
  ): Promise<void> {
    const dto = await this.#dialogService.openSavingsWithdrawalDialog({
      budgetId: budget.id,
      budgetMonth: budget.month,
      budgetYear: budget.year,
      deficitAmount: this.store.savingsWithdrawalDeficit(),
      prefill,
    });
    if (!dto) return;
    await submitSavingsWithdrawalWithRetry(
      dto,
      (value) => this.store.createSavingsWithdrawal(value),
      this.#snackBar,
      this.#transloco,
    );
  }

  // PUL-292 (CA9) — the income line sits on the viewed month M; the M+1 saving
  // repays it, so from the saving's own month the pioche was taken the month
  // before. Both halves carry the group id; kind disambiguates which we deleted.
  async #deleteLinkedWithdrawal(line: BudgetLine): Promise<void> {
    const budget = this.store.budgetDetails();
    const groupId = line.savingsWithdrawalGroupId;
    if (!budget || !groupId) return;

    const incomeMonth =
      line.kind === 'income'
        ? { year: budget.year, month: budget.month }
        : offsetMonth({ year: budget.year, month: budget.month }, -1);
    const savingMonth = offsetMonth(incomeMonth, 1);
    const incomeLabel = this.#formatMonthName(incomeMonth);
    const savingLabel = this.#formatMonthName(savingMonth);
    const amount =
      this.#currencyPipe.transform(line.amount, this.currency(), '1.2-2') ?? '';

    const scope = await this.#dialogService.openLinkedDeleteChoice({
      title: this.#transloco.translate('budget.savingsWithdrawal.deleteTitle'),
      message: this.#transloco.translate(
        'budget.savingsWithdrawal.deleteMessage',
        {
          amount,
          incomeMonth: incomeLabel,
          savingMonth: savingLabel,
        },
      ),
      deleteRepaymentLabel: this.#transloco.translate(
        'budget.savingsWithdrawal.deleteRepayment',
      ),
      deletePairLabel: this.#transloco.translate(
        'budget.savingsWithdrawal.deletePair',
      ),
      cancelLabel: this.#transloco.translate(
        'budget.savingsWithdrawal.deleteCancel',
      ),
    });
    if (!scope) return;

    const error = await this.store.deleteSavingsWithdrawal(groupId, scope);
    if (error) {
      openMutationErrorSnackbar(error, this.#snackBar, this.#transloco);
      return;
    }
    this.#snackBar.open(
      this.#transloco.translate(
        scope === 'pair'
          ? 'budget.savingsWithdrawal.deletedPair'
          : 'budget.savingsWithdrawal.deletedRepayment',
      ),
      this.#transloco.translate('common.close'),
    );
  }

  #formatMonthName(period: { month: number; year: number }): string {
    return this.#monthFormatter.format(
      new Date(period.year, period.month - 1, 1),
    );
  }
}
