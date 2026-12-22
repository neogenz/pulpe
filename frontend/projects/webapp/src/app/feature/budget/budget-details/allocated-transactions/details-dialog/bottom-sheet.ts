import {
  Component,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  MAT_BOTTOM_SHEET_DATA,
  MatBottomSheetRef,
} from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { calculateBudgetLineConsumption } from '@core/budget/budget-line-consumption';
import { ROUTES } from '@core/routing';
import { type Transaction } from 'pulpe-shared';
import {
  AppCurrencyPipe,
  CURRENCY_CONFIG,
  FormatConversionPipe,
} from '@core/currency';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import { getDateDisplayFormats } from '@core/date/date-display-formats';
import { TranslocoPipe } from '@jsverse/transloco';
import { CurrencyConversionBadge } from '@ui/currency-conversion-badge';
import { OriginalAmountLine } from '@ui/original-amount-line';
import { SpreadOccurrencesList } from '@ui/spread-occurrences-list';
import { TagIndicator } from '@ui/tag-indicator';
import { CheckRewardDirective } from '@ui/check-reward';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { consumptionProgressMessage } from '../../view-models/budget-item-constants';
import type {
  AllocatedTransactionsDialogData,
  AllocatedTransactionsDialogResult,
} from './dialog';
import { Amount } from '@ui/amount/amount';

@Component({
  selector: 'pulpe-allocated-transactions-bottom-sheet',
  imports: [
    Amount,
    MatButtonModule,
    MatDividerModule,
    MatIconModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSlideToggleModule,
    AppCurrencyPipe,
    FormatConversionPipe,
    CurrencyConversionBadge,
    OriginalAmountLine,
    SpreadOccurrencesList,
    TagIndicator,
    TranslocoPipe,
    CheckRewardDirective,
    DatePipe,
    DecimalPipe,
  ],
  template: `
    <div class="flex flex-col gap-4 pb-6">
      <!-- Drag indicator -->
      <div
        class="w-9 h-1 bg-outline-variant rounded-sm mx-auto mt-3 mb-2"
      ></div>

      <!-- Header -->
      <div class="flex justify-between items-center">
        <h2
          class="ph-no-capture amounts-visible text-title-large text-on-surface m-0"
          data-testid="sheet-title"
        >
          {{ data.budgetLine.name }}
        </h2>
        <button
          matIconButton
          (click)="close()"
          [attr.aria-label]="'common.close' | transloco"
          data-testid="close-button"
        >
          <mat-icon>close</mat-icon>
        </button>
      </div>

      @if (linkedGoal(); as goal) {
        <button
          matButton
          class="self-start !-ml-2 max-w-full"
          (click)="openLinkedGoal(goal.id)"
          data-testid="allocated-transactions-bottom-sheet-linked-goal"
          [attr.aria-label]="'budgetLine.linkedGoalAriaLabel' | transloco"
        >
          <mat-icon>savings</mat-icon>
          <span class="min-w-0 truncate">
            {{ 'budgetLine.linkedGoal' | transloco }} :
            <span class="ph-no-capture">{{ goal.name }}</span>
          </span>
        </button>
      }

      <!-- Summary -->
      <div class="grid grid-cols-3 gap-2">
        <!-- Dépensé (mis en avant) -->
        <div class="text-center p-2 bg-surface-container rounded-lg">
          <div class="text-label-small text-on-surface-variant">
            {{ 'budget.consumedLabel' | transloco }}
          </div>
          <div
            class="text-title-medium font-bold ph-no-capture"
            [class.text-financial-income]="data.budgetLine.kind === 'income'"
            [class.text-financial-expense]="data.budgetLine.kind === 'expense'"
            [class.text-financial-savings]="data.budgetLine.kind === 'saving'"
          >
            <pulpe-amount
              [value]="consumption().consumed"
              [currency]="currency()"
            />
          </div>
        </div>
        <!-- Prévu -->
        <div class="text-center p-2 bg-surface-container rounded-lg min-w-0">
          <div class="text-label-small text-on-surface-variant">
            {{ 'budget.tablePlanned' | transloco }}
          </div>
          <div class="text-title-small font-semibold ph-no-capture">
            <pulpe-amount
              [value]="data.budgetLine.amount"
              [currency]="currency()"
            />
          </div>
          <pulpe-original-amount-line
            [originalAmount]="data.budgetLine.originalAmount"
            [originalCurrency]="data.budgetLine.originalCurrency"
            [displayCurrency]="currency()"
            [tooltipText]="data.budgetLine | formatConversion"
          />
        </div>
        <!-- Reste -->
        <div class="text-center p-2 bg-surface-container rounded-lg">
          <div class="text-label-small text-on-surface-variant">
            {{ 'budget.availableLabel' | transloco }}
          </div>
          <div
            class="text-title-small font-semibold ph-no-capture"
            [class.text-error]="consumption().remaining < 0"
            [class.text-financial-income]="consumption().remaining >= 0"
          >
            <pulpe-amount
              [value]="consumption().remaining"
              [currency]="currency()"
            />
          </div>
        </div>
      </div>

      <!-- Progress bar -->
      <div>
        @let progress = progressMessage();
        <mat-progress-bar
          mode="determinate"
          [value]="consumptionPercentage()"
          [class.warn-bar]="progress.key === 'budgetLine.exceededBy'"
        />
        <div class="text-label-small text-on-surface-variant text-center mt-1">
          @if (progress.key === 'budgetLine.exceededBy') {
            <span class="ph-no-capture text-financial-over-budget">
              {{
                progress.key
                  | transloco
                    : {
                        amount:
                          (progress.params.amount | appCurrency: currency()),
                      }
              }}
            </span>
          } @else {
            {{ consumptionPercentage() | number: '1.0-0'
            }}{{ 'budgetLine.consumed' | transloco }}
          }
        </div>
      </div>

      <!-- Transactions list — no inner scroll: the bottom-sheet owns the
           single scroll (nested scroll-in-scroll feels broken on mobile). -->
      <div>
        @if (transactions().length > 0) {
          <div class="flex flex-col gap-2">
            @for (tx of transactions(); track tx.id) {
              <div
                class="flex flex-col gap-1 py-2 px-2 bg-surface-container-low rounded-lg"
              >
                <div class="flex items-center gap-2">
                  <mat-slide-toggle
                    [checked]="!!tx.checkedAt"
                    [pulpeCheckReward]="!!tx.checkedAt"
                    (change)="onToggleCheck(tx.id)"
                    (click)="$event.stopPropagation()"
                    [attr.data-testid]="'toggle-tx-check-' + tx.id"
                    [attr.aria-label]="
                      'budget.toggleCheckAriaLabel'
                        | transloco: { name: tx.name }
                    "
                  />
                  <span
                    class="flex-1 min-w-0 text-body-medium font-medium truncate ph-no-capture"
                    [class.line-through]="tx.checkedAt"
                    [class.text-on-surface-variant]="tx.checkedAt"
                    data-testid="deleted-amount"
                  >
                    {{ tx.name }}
                  </span>
                  <pulpe-tag-indicator
                    [tagNames]="tagNamesFor(tx.tagIds)"
                    class="shrink-0"
                  />
                  <span
                    class="text-body-medium font-semibold whitespace-nowrap ph-no-capture"
                  >
                    <pulpe-amount [value]="tx.amount" [currency]="currency()" />
                  </span>
                  <button
                    matIconButton
                    (click)="editTransaction(tx)"
                    [attr.aria-label]="
                      'budget.editTransactionAriaLabel' | transloco
                    "
                  >
                    <mat-icon>edit</mat-icon>
                  </button>
                  <button
                    matIconButton
                    (click)="deleteTransaction(tx)"
                    [attr.aria-label]="
                      'budget.deleteTransactionAriaLabel' | transloco
                    "
                    class="warn-theme"
                  >
                    <mat-icon>delete</mat-icon>
                  </button>
                </div>
                <div class="flex items-center justify-between gap-2">
                  <span
                    class="text-label-small text-on-surface-variant whitespace-nowrap"
                  >
                    {{ tx.transactionDate | date: shortDateFormat() }}
                  </span>
                  <pulpe-currency-conversion-badge
                    [originalAmount]="tx.originalAmount"
                    [originalCurrency]="tx.originalCurrency"
                    [exchangeRate]="tx.exchangeRate"
                    [tooltipText]="tx | formatConversion"
                  />
                </div>
              </div>
            }
          </div>
        } @else {
          <div class="text-center py-8 px-4 text-on-surface-variant">
            <p class="text-body-medium">
              {{ 'budget.noTransaction' | transloco }}
            </p>
          </div>
        }
      </div>

      <!-- PUL-17 — spread occurrences (when this line is part of a spread) -->
      @if (data.budgetLine.spreadGroupId) {
        <mat-divider class="my-1" />
        <div class="flex items-center gap-2">
          <mat-icon class="text-primary! shrink-0">timelapse</mat-icon>
          <h3 class="text-title-small font-semibold">
            {{
              'budgetLine.spread.sectionTitle'
                | transloco: { count: store.spreadOccurrences().length }
            }}
          </h3>
        </div>
        @if (store.isSpreadOccurrencesLoading()) {
          <div class="flex justify-center py-4">
            <mat-spinner diameter="28" />
          </div>
        } @else if (store.spreadOccurrencesError()) {
          <p class="text-body-small text-on-surface-variant">
            {{ 'budgetLine.spread.loadError' | transloco }}
          </p>
        } @else {
          <pulpe-spread-occurrences-list
            [occurrences]="spreadOccurrences()"
            [tracker]="spreadTracker()"
            [currency]="currency()"
            [locale]="locale()"
            [isCurrentPeriod]="isCurrentPeriod()"
            density="compact"
          />
        }
      }

      <!-- Action button -->
      <div class="pt-2">
        <button matButton="filled" (click)="addTransaction()" class="w-full">
          <mat-icon>add</mat-icon>
          {{ 'budget.newTransactionButton' | transloco }}
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .warn-bar {
      --mat-progress-bar-active-indicator-color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocatedTransactionsBottomSheet {
  readonly #userSettings = inject(UserSettingsStore);
  readonly #tagStore = inject(TagStore);
  readonly #router = inject(Router);
  protected readonly store = inject(BudgetDetailsStore);
  protected readonly currency = this.#userSettings.currency;
  // Date locale (fr-CH / fr-FR) for spread month names — NOT numberLocale
  // (de-CH), which would render the months in German ("Juni" instead of "juin").
  protected readonly locale = computed(
    () => CURRENCY_CONFIG[this.currency()].locale,
  );
  protected readonly shortDateFormat = computed(
    () => getDateDisplayFormats(this.currency()).shortDate,
  );
  readonly data = inject<AllocatedTransactionsDialogData>(
    MAT_BOTTOM_SHEET_DATA,
  );
  readonly #bottomSheetRef = inject(
    MatBottomSheetRef<
      AllocatedTransactionsBottomSheet,
      AllocatedTransactionsDialogResult
    >,
  );

  protected readonly transactions = signal(
    this.data.consumption.allocatedTransactions,
  );

  protected tagNamesFor(tagIds: readonly string[] | undefined): string[] {
    return this.#tagStore.resolveNames(tagIds);
  }

  protected readonly consumption = computed(() =>
    calculateBudgetLineConsumption(this.data.budgetLine, this.transactions()),
  );

  // PUL-17 — spread occurrences/tracker derived once in the store (single source
  // for every detail surface); thin aliases for the template. The caller
  // (budget-items-container) sets the spreadGroupId on open so the resource loads.
  protected readonly spreadOccurrences = this.store.spreadOccurrenceViewModels;
  protected readonly spreadTracker = this.store.spreadTracker;
  protected readonly isCurrentPeriod = this.store.isViewingCurrentPeriod;

  protected readonly consumptionPercentage = computed(() =>
    this.data.budgetLine.amount > 0
      ? Math.round(
          (this.consumption().consumed / this.data.budgetLine.amount) * 100,
        )
      : 0,
  );

  protected readonly progressMessage = computed(() =>
    consumptionProgressMessage(
      this.data.budgetLine.amount,
      this.consumption().consumed,
      this.consumptionPercentage(),
    ),
  );

  // PUL-12 — the savings goal this envelope is linked to, resolved from the
  // store's id→name map. Null (renders nothing) when unlinked or name unloaded.
  protected readonly linkedGoal = computed<{ id: string; name: string } | null>(
    () => {
      const id = this.data.budgetLine.savingsGoalId;
      if (!id) return null;
      const name = this.store.savingsGoalNameById().get(id);
      return name ? { id, name } : null;
    },
  );

  close(): void {
    this.#bottomSheetRef.dismiss();
  }

  protected openLinkedGoal(goalId: string): void {
    this.#bottomSheetRef.dismiss();
    this.#router.navigate(['/', ROUTES.SAVINGS_GOALS, goalId]);
  }

  addTransaction(): void {
    this.#bottomSheetRef.dismiss({ action: 'add' });
  }

  editTransaction(transaction: Transaction): void {
    this.#bottomSheetRef.dismiss({ action: 'edit', transaction });
  }

  deleteTransaction(transaction: Transaction): void {
    this.#bottomSheetRef.dismiss({ action: 'delete', transaction });
  }

  protected onToggleCheck(id: string): void {
    this.transactions.update((txs) =>
      txs.map((tx) =>
        tx.id === id
          ? { ...tx, checkedAt: tx.checkedAt ? null : new Date().toISOString() }
          : tx,
      ),
    );
    this.data.onToggleTransactionCheck?.(id);
  }
}
