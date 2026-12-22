import {
  Component,
  inject,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatDialogModule,
} from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';
import { ROUTES } from '@core/routing';
import { type BudgetLine, type Transaction } from 'pulpe-shared';
import {
  AppCurrencyPipe,
  CURRENCY_CONFIG,
  FormatConversionPipe,
} from '@core/currency';
import { CurrencyConversionBadge } from '@ui/currency-conversion-badge';
import { SpreadOccurrencesList } from '@ui/spread-occurrences-list';
import { TagIndicator } from '@ui/tag-indicator';
import type { BudgetLineConsumption } from '@core/budget';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import { getDateDisplayFormats } from '@core/date/date-display-formats';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { consumptionProgressMessage } from '../../view-models/budget-item-constants';
import { Amount } from '@ui/amount/amount';

export interface AllocatedTransactionsDialogData {
  budgetLine: BudgetLine;
  consumption: BudgetLineConsumption;
  onToggleTransactionCheck?: (id: string) => void;
}

export interface AllocatedTransactionsDialogResult {
  action: 'add' | 'edit' | 'delete';
  transaction?: Transaction;
}

@Component({
  selector: 'pulpe-allocated-transactions-dialog',
  imports: [
    Amount,
    MatDialogModule,
    MatTableModule,
    MatButtonModule,
    MatDividerModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    MatProgressBarModule,
    AppCurrencyPipe,
    FormatConversionPipe,
    CurrencyConversionBadge,
    SpreadOccurrencesList,
    TagIndicator,
    DatePipe,
    DecimalPipe,
    TranslocoPipe,
  ],
  template: `
    <h2
      mat-dialog-title
      class="ph-no-capture amounts-visible text-headline-small"
    >
      {{
        'budget.transactionsDialogTitle'
          | transloco: { name: data.budgetLine.name }
      }}
    </h2>

    <mat-dialog-content class="!max-h-[70vh]">
      <div class="flex flex-col gap-4">
        @if (linkedGoal(); as goal) {
          <button
            matButton
            class="self-start !-ml-2 max-w-full"
            (click)="openLinkedGoal(goal.id)"
            data-testid="allocated-transactions-dialog-linked-goal"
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
        <div class="grid grid-cols-3 gap-4 p-4 bg-surface-container rounded-lg">
          <div class="text-center">
            <div class="text-label-small text-on-surface-variant">
              {{ 'budget.tablePlanned' | transloco }}
            </div>
            <div
              class="text-title-medium font-semibold ph-no-capture flex items-center justify-center gap-1"
            >
              <pulpe-amount
                [value]="data.budgetLine.amount"
                [currency]="currency()"
              />
              <pulpe-currency-conversion-badge
                [originalAmount]="data.budgetLine.originalAmount"
                [originalCurrency]="data.budgetLine.originalCurrency"
                [exchangeRate]="data.budgetLine.exchangeRate"
                [tooltipText]="data.budgetLine | formatConversion"
              />
            </div>
          </div>
          <div class="text-center">
            <div class="text-label-small text-on-surface-variant">
              {{ 'budget.consumedLabel' | transloco }}
            </div>
            <div class="text-title-medium font-semibold ph-no-capture">
              <pulpe-amount
                [value]="data.consumption.consumed"
                [currency]="currency()"
              />
            </div>
          </div>
          <div class="text-center">
            <div class="text-label-small text-on-surface-variant">
              {{ 'budget.availableLabel' | transloco }}
            </div>
            <div
              class="text-title-medium font-semibold ph-no-capture"
              [class.text-error]="data.consumption.remaining < 0"
              [class.text-financial-income]="data.consumption.remaining >= 0"
            >
              <pulpe-amount
                [value]="data.consumption.remaining"
                [currency]="currency()"
              />
            </div>
          </div>
        </div>

        <!-- Progress bar -->
        <div class="px-2">
          @let progress = progressMessage();
          <mat-progress-bar
            mode="determinate"
            [value]="consumptionPercentage()"
            [class.warn-bar]="progress.key === 'budgetLine.exceededBy'"
          />
          <div
            class="text-label-small text-on-surface-variant text-center mt-1"
          >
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

        <!-- Transactions table -->
        @if (data.consumption.allocatedTransactions.length > 0) {
          <table
            mat-table
            [dataSource]="data.consumption.allocatedTransactions"
            class="w-full"
          >
            <ng-container matColumnDef="date">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'budget.dateColumn' | transloco }}
              </th>
              <td mat-cell *matCellDef="let tx" class="text-body-small">
                {{ tx.transactionDate | date: shortDateFormat() }}
              </td>
            </ng-container>

            <ng-container matColumnDef="name">
              <th mat-header-cell *matHeaderCellDef>
                {{ 'budget.tableDescription' | transloco }}
              </th>
              <td mat-cell *matCellDef="let tx" class="text-body-medium">
                <span class="inline-flex items-center gap-1.5">
                  <span class="ph-no-capture">{{ tx.name }}</span>
                  <pulpe-tag-indicator [tagNames]="tagNamesFor(tx.tagIds)" />
                </span>
              </td>
            </ng-container>

            <ng-container matColumnDef="amount">
              <th mat-header-cell *matHeaderCellDef class="text-right">
                {{ 'transactionForm.amountLabel' | transloco }}
              </th>
              <td
                mat-cell
                *matCellDef="let tx"
                class="text-right text-body-medium font-medium ph-no-capture"
              >
                <span class="inline-flex items-center gap-1">
                  <pulpe-amount [value]="tx.amount" [currency]="currency()" />
                  <pulpe-currency-conversion-badge
                    [originalAmount]="tx.originalAmount"
                    [originalCurrency]="tx.originalCurrency"
                    [exchangeRate]="tx.exchangeRate"
                    [tooltipText]="tx | formatConversion"
                  />
                </span>
              </td>
            </ng-container>

            <ng-container matColumnDef="actions">
              <th mat-header-cell *matHeaderCellDef class="w-28"></th>
              <td mat-cell *matCellDef="let tx" class="text-right">
                <button
                  matIconButton
                  (click)="editTransaction(tx)"
                  [matTooltip]="'common.edit' | transloco"
                  [attr.aria-label]="
                    'budget.editTransactionAriaLabel' | transloco
                  "
                >
                  <mat-icon>edit</mat-icon>
                </button>
                <button
                  matIconButton
                  (click)="deleteTransaction(tx)"
                  [matTooltip]="'common.delete' | transloco"
                  [attr.aria-label]="
                    'budget.deleteTransactionAriaLabel' | transloco
                  "
                  class="warn-theme"
                >
                  <mat-icon>delete</mat-icon>
                </button>
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: displayedColumns"></tr>
          </table>
        } @else {
          <div class="text-center py-8 px-4 text-on-surface-variant">
            <p class="text-title-medium text-on-surface">
              {{ 'budget.noTransaction' | transloco }}
            </p>
            <p class="text-body-medium mt-2">
              {{ 'budget.noTransactionHint' | transloco }}
            </p>
          </div>
        }

        <!-- PUL-17 — spread occurrences (when this line is part of a spread) -->
        @if (data.budgetLine.spreadGroupId) {
          <mat-divider />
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
      </div>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button matButton (click)="close()">
        {{ 'common.close' | transloco }}
      </button>
      <button matButton="filled" (click)="addTransaction()">
        <mat-icon>add</mat-icon>
        {{ 'budget.newTransactionButton' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
    }

    table {
      background: transparent;
    }

    .warn-bar {
      --mat-progress-bar-active-indicator-color: var(--mat-sys-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocatedTransactionsDialog {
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
  readonly data = inject<AllocatedTransactionsDialogData>(MAT_DIALOG_DATA);
  readonly #dialogRef = inject(
    MatDialogRef<
      AllocatedTransactionsDialog,
      AllocatedTransactionsDialogResult
    >,
  );

  readonly displayedColumns = ['date', 'name', 'amount', 'actions'];

  protected tagNamesFor(tagIds: readonly string[] | undefined): string[] {
    return this.#tagStore.resolveNames(tagIds);
  }

  protected readonly consumptionPercentage = computed(() =>
    this.data.budgetLine.amount > 0
      ? Math.round(
          (this.data.consumption.consumed / this.data.budgetLine.amount) * 100,
        )
      : 0,
  );

  protected readonly progressMessage = computed(() =>
    consumptionProgressMessage(
      this.data.budgetLine.amount,
      this.data.consumption.consumed,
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

  // PUL-17 — spread occurrences/tracker derived once in the store (single source
  // for every detail surface); thin aliases for the template. The caller
  // (budget-items-container) sets the spreadGroupId on open so the resource loads.
  protected readonly spreadOccurrences = this.store.spreadOccurrenceViewModels;
  protected readonly spreadTracker = this.store.spreadTracker;
  protected readonly isCurrentPeriod = this.store.isViewingCurrentPeriod;

  close(): void {
    this.#dialogRef.close();
  }

  protected openLinkedGoal(goalId: string): void {
    this.#dialogRef.close();
    this.#router.navigate(['/', ROUTES.SAVINGS_GOALS, goalId]);
  }

  addTransaction(): void {
    this.#dialogRef.close({ action: 'add' });
  }

  editTransaction(transaction: Transaction): void {
    this.#dialogRef.close({ action: 'edit', transaction });
  }

  deleteTransaction(transaction: Transaction): void {
    this.#dialogRef.close({ action: 'delete', transaction });
  }
}
