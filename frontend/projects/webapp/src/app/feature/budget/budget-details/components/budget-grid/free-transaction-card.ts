import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { FormatConversionPipe } from '@core/currency';
import { getDateDisplayFormats } from '@core/date/date-display-formats';
import { Amount } from '@ui/amount/amount';
import { CheckRewardDirective } from '@ui/check-reward';
import { FinancialKindDirective } from '@ui/financial-kind';
import { FinancialKindIndicator } from '@ui/financial-kind-indicator';
import { OriginalAmountLine } from '@ui/original-amount-line';
import { SavingsGoalSourceLine } from '@ui/savings-goal-source/savings-goal-source-line';
import { TransactionLabelPipe } from '@ui/transaction-display';
import type { SupportedCurrency, Transaction } from 'pulpe-shared';
import type { TransactionTableItem } from '../../view-models/table-items.view-model';
import { TransactionActionMenu } from '../transaction-action-menu';

/** A movement that belongs to no forecast. */
@Component({
  selector: 'pulpe-free-transaction-card',
  imports: [
    Amount,
    CheckRewardDirective,
    DatePipe,
    FinancialKindDirective,
    FinancialKindIndicator,
    FormatConversionPipe,
    MatSlideToggleModule,
    NgTemplateOutlet,
    OriginalAmountLine,
    SavingsGoalSourceLine,
    TransactionActionMenu,
    TransactionLabelPipe,
    TranslocoPipe,
  ],
  template: `
    @let transaction = item().data;
    <div
      class="flex h-full min-h-[120px] flex-col border border-outline-variant bg-surface"
      [class]="
        isMobile()
          ? 'rounded-corner-medium p-4'
          : 'rounded-corner-large border-dashed p-5'
      "
      [attr.data-testid]="'transaction-card-' + transaction.id"
    >
      <div
        class="flex items-start justify-between gap-2"
        [class]="isMobile() ? 'mb-3' : 'mb-4 flex-1'"
      >
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <pulpe-financial-kind-indicator [kind]="transaction.kind" />
          <span class="text-title-small font-medium truncate ph-no-capture">{{
            transaction.name
          }}</span>
        </div>
        <pulpe-transaction-action-menu
          [item]="item()"
          [menuIcon]="isMobile() ? 'more_horiz' : 'more_vert'"
          (edit)="edit.emit($event)"
          (delete)="delete.emit($event)"
          (postpone)="postpone.emit($event)"
          (spread)="spread.emit($event)"
        />
      </div>

      @if (transaction.sourceSavingsGoalName; as sourceName) {
        <pulpe-savings-goal-source-line
          class="text-label-small max-w-full"
          [class]="isMobile() ? 'mb-3' : 'mb-2'"
          [goalId]="transaction.sourceSavingsGoalId"
          [goalName]="sourceName"
          [attr.data-testid]="'transaction-source-' + transaction.id"
        />
      }

      <div
        class="flex items-center justify-between"
        [class]="isMobile() ? 'mb-3' : 'mb-2'"
      >
        <div class="flex flex-col">
          <div
            class="ph-no-capture text-headline-small font-bold"
            [pulpeFinancialKind]="transaction.kind"
            [attr.data-testid]="'transaction-amount-' + transaction.id"
          >
            <pulpe-amount
              [value]="transaction.amount"
              [currency]="currency()"
            />
          </div>
          <pulpe-original-amount-line
            [originalAmount]="transaction.originalAmount"
            [originalCurrency]="transaction.originalCurrency"
            [displayCurrency]="currency()"
            [tooltipText]="transaction | formatConversion"
          />
        </div>
        @if (isMobile()) {
          <ng-container [ngTemplateOutlet]="dateChip" />
        }
      </div>

      <div
        class="flex items-center justify-between border-t border-outline-variant/30"
        [class]="isMobile() ? 'pt-2' : 'pt-3'"
      >
        <div class="flex items-center gap-2">
          <span class="text-label-small text-on-surface-variant">
            {{ transaction.kind | transactionLabel }}
          </span>
          @if (!isMobile()) {
            <ng-container [ngTemplateOutlet]="dateChip" />
          }
        </div>
        <mat-slide-toggle
          [checked]="!!transaction.checkedAt"
          [pulpeCheckReward]="!!transaction.checkedAt"
          (change)="toggleCheck.emit(transaction.id)"
          (click)="$event.stopPropagation()"
          [attr.data-testid]="'toggle-check-tx-' + transaction.id"
          [attr.aria-label]="
            (transaction.checkedAt
              ? 'budgetLine.removeCheck'
              : 'budgetLine.addCheck'
            ) | transloco
          "
        >
          {{
            (transaction.checkedAt
              ? 'budgetLine.checkedStatus'
              : 'budgetLine.uncheckedStatus'
            ) | transloco
          }}
        </mat-slide-toggle>
      </div>
    </div>

    <ng-template #dateChip>
      @if (transaction.transactionDate) {
        <span
          class="text-label-small text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full"
        >
          {{ transaction.transactionDate | date: shortDateFormat() }}
        </span>
      }
    </ng-template>
  `,
  host: { class: 'block' },
})
export class FreeTransactionCard {
  readonly item = input.required<TransactionTableItem>();
  readonly currency = input.required<SupportedCurrency>();
  readonly isMobile = input.required<boolean>();

  readonly edit = output<Transaction>();
  readonly delete = output<string>();
  readonly postpone = output<string>();
  readonly spread = output<Transaction>();
  readonly toggleCheck = output<string>();

  protected readonly shortDateFormat = computed(
    () => getDateDisplayFormats(this.currency()).shortDate,
  );
}
