import { Component, computed, inject, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Transaction, TransactionKind } from 'pulpe-shared';
import { SectionHeader } from '@ui/section-header/section-header';
import { Amount } from '@ui/amount/amount';
import { UserSettingsStore } from '@core/user-settings';
import { FinancialKindDirective } from '@ui/financial-kind';
import { StateCard } from '@ui/state-card/state-card';
import {
  TransactionIconPipe,
  TransactionLabelPipe,
} from '@ui/transaction-display';
import { SavingsGoalSourceLine } from '@ui/savings-goal-source/savings-goal-source-line';
import { TranslocoPipe } from '@jsverse/transloco';
import { ListSettleDirective } from '@ui/list-settle';

@Component({
  selector: 'pulpe-dashboard-recent-transactions',
  hostDirectives: [ListSettleDirective],
  imports: [
    SectionHeader,
    Amount,
    DatePipe,
    MatButtonModule,
    MatIconModule,
    FinancialKindDirective,
    StateCard,
    TransactionIconPipe,
    TransactionLabelPipe,
    SavingsGoalSourceLine,
    TranslocoPipe,
  ],
  template: `
    <div class="flex flex-col w-full h-full">
      <pulpe-section-header
        class="mb-4"
        icon="receipt_long"
        [title]="'currentMonth.recentTransactionsTitle' | transloco"
      >
        <!-- Nothing on an empty month: the panel below already says it. -->
        @if (totalCount() > 0) {
          <p class="text-body-small text-on-surface-variant font-medium mt-0.5">
            <!-- The month's total only: « 1 sur 1 » would read as progress,
                 like the blocks beside it. -->
            {{
              'currentMonth.recentTransactionsSubtitle'
                | transloco: { total: totalCount() }
            }}
          </p>
        }

        <ng-container ngProjectAs="[action]">
          <!-- shrink-0: the label would wrap inside a button of fixed
               height. -->
          <button
            matButton
            class="shrink-0"
            [attr.aria-label]="
              'currentMonth.viewTransactionsInBudget' | transloco
            "
            (click)="viewBudget.emit()"
          >
            {{ 'currentMonth.viewTransactions' | transloco }}
          </button>
        </ng-container>
      </pulpe-section-header>

      <div class="bg-surface-container-low rounded-3xl py-3 px-3 flex-1">
        @if (transactions().length > 0) {
          <div class="flex flex-col gap-1">
            @for (tx of transactions(); track tx.id) {
              <!-- No hover tint: nothing in this row reacts to a click. -->
              <div
                class="flex items-center gap-3 p-3 rounded-2xl"
                animate.enter="pulpe-item-enter"
              >
                <div
                  class="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                  [class]="kindClasses(tx.kind)"
                >
                  <mat-icon class="mat-icon-sm" aria-hidden="true">
                    {{ tx.kind | transactionIcon }}
                  </mat-icon>
                </div>
                <div class="flex-1 min-w-0">
                  <p
                    class="text-body-medium font-medium text-on-surface line-clamp-2 text-pretty sm:line-clamp-none sm:truncate ph-no-capture"
                  >
                    {{ tx.name }}
                  </p>
                  <p
                    class="text-body-small text-on-surface-variant font-medium flex items-center gap-1.5 min-w-0"
                  >
                    <span class="shrink-0">{{
                      tx.transactionDate | date: 'dd MMM'
                    }}</span>
                    @if (tx.sourceSavingsGoalName) {
                      <span aria-hidden="true" class="opacity-50">·</span>
                      <pulpe-savings-goal-source-line
                        [goalId]="tx.sourceSavingsGoalId"
                        [goalName]="tx.sourceSavingsGoalName"
                        [attr.data-testid]="
                          'dashboard-transaction-source-' + tx.id
                        "
                      />
                    }
                  </p>
                </div>
                <span
                  class="text-label-large whitespace-nowrap ml-4 font-semibold tabular-nums ph-no-capture"
                  [pulpeFinancialKind]="tx.kind"
                >
                  <!-- A screen reader gets neither the tint nor the icon, so
                       the kind is said here. -->
                  <span class="sr-only">{{ tx.kind | transactionLabel }}</span>
                  <pulpe-amount [value]="tx.amount" [currency]="currency()" />
                </span>
              </div>
            }
          </div>
          @if (hiddenCount() > 0) {
            <!-- Says how many rows the list of five leaves out. -->
            <p
              class="text-body-small text-on-surface-variant font-medium text-center pt-3 pb-1"
              data-testid="dashboard-transactions-hidden-count"
            >
              <!-- Transloco has no plural rule here, so a count of one has its
                   own text. -->
              @if (hiddenCount() === 1) {
                {{
                  'currentMonth.recentTransactionsHiddenCountSingular'
                    | transloco
                }}
              } @else {
                {{
                  'currentMonth.recentTransactionsHiddenCount'
                    | transloco: { count: hiddenCount() }
                }}
              }
            </p>
          }
        } @else {
          <pulpe-state-card
            variant="empty"
            [compact]="true"
            [title]="'currentMonth.noTransaction' | transloco"
            testId="recent-transactions-empty"
          >
            <button
              matButton="outlined"
              class="mt-4 !h-11"
              data-testid="empty-state-add-transaction"
              (click)="addTransaction.emit()"
            >
              <mat-icon>add</mat-icon>
              {{ 'currentMonth.addFirstTransaction' | transloco }}
            </button>
          </pulpe-state-card>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class DashboardRecentTransactions {
  readonly #userSettings = inject(UserSettingsStore);
  protected readonly currency = this.#userSettings.currency;
  readonly transactions = input.required<Transaction[]>();
  // The block shows the five latest, so the month's total is counted apart.
  readonly totalCount = input.required<number>();
  readonly viewBudget = output<void>();
  readonly addTransaction = output<void>();

  protected readonly hiddenCount = computed(() =>
    Math.max(0, this.totalCount() - this.transactions().length),
  );

  protected kindClasses(kind: TransactionKind): string {
    switch (kind) {
      case 'income':
        return 'bg-financial-income/10 text-financial-income';
      case 'saving':
        return 'bg-financial-savings/10 text-financial-savings';
      case 'expense':
        // Amber, like the expenses of the list beside it.
        return 'bg-financial-expense/10 text-financial-expense';
    }
  }
}
