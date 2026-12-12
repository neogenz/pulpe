import { DatePipe, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  ViewContainerRef,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { FormatConversionPipe } from '@core/currency';
import { Amount } from '@ui/amount/amount';
import { getDateDisplayFormats } from '@core/date/date-display-formats';
import { FinancialKindDirective } from '@ui/financial-kind';
import { FinancialKindIndicator } from '@ui/financial-kind-indicator';
import { OriginalAmountLine } from '@ui/original-amount-line';
import { SavingsGoalSourceLine } from '@ui/savings-goal-source/savings-goal-source-line';
import { CheckRewardDirective } from '@ui/check-reward';
import { TransactionLabelPipe } from '@ui/transaction-display';
import { StateCard } from '@ui/state-card/state-card';
import type { BudgetLine, Transaction, SupportedCurrency } from 'pulpe-shared';
import type { TransactionViewModel } from '../../view-models/transaction.view-model';
import type { BudgetLineTableItem } from '../../view-models/table-items.view-model';
import { TransactionActionMenu } from '../transaction-action-menu';
import {
  BudgetDetailPanel,
  type BudgetDetailPanelData,
} from './budget-detail-panel';
import { BudgetGridCard } from './budget-grid-card';
import { BudgetGridMobileCard } from './budget-grid-mobile-card';
import { BudgetGridSection } from './budget-grid-section';
import { SIDE_SHEET_CONFIG } from '../../side-sheet-config';
import { ListSettleDirective } from '@ui/list-settle';

/** Filters transactions not allocated to any budget line. */
export function filterFreeTransactionItems<
  T extends { data: { budgetLineId: string | null } },
>(items: T[]): T[] {
  return items.filter((item) => !item.data.budgetLineId);
}

/** Groups items by financial kind into labeled categories using i18n keys. */
export function groupByKind<T extends { data: { kind: string } }>(
  items: T[],
): { titleKey: string; icon: string; items: T[] }[] {
  return [
    {
      titleKey: 'budgetLine.incomeGroups',
      icon: 'trending_up',
      items: items.filter((i) => i.data.kind === 'income'),
    },
    {
      titleKey: 'budgetLine.savingsGroups',
      icon: 'savings',
      items: items.filter((i) => i.data.kind === 'saving'),
    },
    {
      titleKey: 'budgetLine.expensesGroups',
      icon: 'shopping_cart',
      items: items.filter((i) => i.data.kind === 'expense'),
    },
  ];
}

type BudgetDetailPanelLayout = Pick<
  MatDialogConfig,
  | 'panelClass'
  | 'position'
  | 'height'
  | 'width'
  | 'minHeight'
  | 'minWidth'
  | 'maxHeight'
  | 'maxWidth'
  | 'enterAnimationDuration'
  | 'exitAnimationDuration'
>;

export function budgetDetailPanelLayout(
  isMobile: boolean,
): BudgetDetailPanelLayout {
  if (isMobile) {
    return {
      panelClass: 'full-screen-dialog',
      height: '100dvh',
      width: '100dvw',
      minHeight: '100dvh',
      minWidth: '100dvw',
      maxHeight: '100dvh',
      maxWidth: '100dvw',
    };
  }

  return SIDE_SHEET_CONFIG;
}

/**
 * Grid view component displaying budget lines as cards.
 * Handles both desktop grid layout and mobile card list.
 */
@Component({
  selector: 'pulpe-budget-grid',
  hostDirectives: [ListSettleDirective],
  imports: [
    Amount,
    DatePipe,
    NgTemplateOutlet,
    MatButtonModule,
    MatCardModule,
    MatIconModule,
    MatSlideToggleModule,
    TranslocoPipe,
    BudgetGridCard,
    BudgetGridMobileCard,
    CheckRewardDirective,
    BudgetGridSection,
    FinancialKindIndicator,
    FinancialKindDirective,
    OriginalAmountLine,
    SavingsGoalSourceLine,
    FormatConversionPipe,
    TransactionActionMenu,
    TransactionLabelPipe,
    StateCard,
  ],
  template: `
    @if (isMobile()) {
      <!-- Mobile view -->
      <div class="flex flex-col gap-3 [--pulpe-item-gap:0.75rem]">
        @for (item of budgetLineItems(); track item.data.id) {
          <pulpe-budget-grid-mobile-card
            animate.enter="pulpe-item-enter"
            animate.leave="pulpe-item-collapse"
            [item]="item"
            [currency]="currency()"
            [linkedGoalName]="
              savingsGoalNameById().get(item.data.savingsGoalId ?? '')
            "
            (edit)="edit.emit($event)"
            (delete)="delete.emit($event)"
            (addTransaction)="addTransaction.emit($event)"
            (viewTransactions)="openDetailPanel($event)"
            (spread)="spread.emit($event)"
            (resetFromTemplate)="resetFromTemplate.emit($event)"
            (postpone)="postpone.emit($event)"
            (toggleCheck)="toggleCheck.emit($event)"
          />
        } @empty {
          @if (transactionItems().length === 0) {
            <ng-container *ngTemplateOutlet="emptyState" />
          }
        }

        <!-- Transactions section -->
        @if (transactionItems().length > 0) {
          <div class="pt-4 border-outline-variant">
            <h3 class="text-title-medium text-on-surface-variant mb-3">
              {{ 'budget.transactions' | transloco }}
            </h3>
            @for (item of transactionItems(); track item.data.id) {
              <ng-container
                *ngTemplateOutlet="
                  mobileTransactionCard;
                  context: { $implicit: item }
                "
              />
            }
          </div>
        }
      </div>
    } @else {
      <!-- Desktop Card Grid View -->
      @if (
        budgetLineItems().length === 0 && freeTransactionItems().length === 0
      ) {
        <ng-container *ngTemplateOutlet="emptyState" />
      } @else {
        <div class="space-y-4">
          @for (category of categories(); track category.titleKey) {
            @if (category.items.length > 0) {
              <pulpe-budget-grid-section
                [title]="category.titleKey | transloco"
                [foldKey]="foldScope() + ':' + category.titleKey"
                icon="{{ category.icon }}"
                [itemCount]="category.items.length"
              >
                @for (item of category.items; track item.data.id) {
                  <pulpe-budget-grid-card
                    animate.enter="pulpe-item-enter"
                    animate.leave="pulpe-item-collapse"
                    [item]="item"
                    [currency]="currency()"
                    [linkedGoalName]="
                      savingsGoalNameById().get(item.data.savingsGoalId ?? '')
                    "
                    (cardClick)="openDetailPanel($event)"
                    (edit)="edit.emit($event)"
                    (delete)="delete.emit($event)"
                    (addTransaction)="addTransaction.emit($event)"
                    (spread)="spread.emit($event)"
                    (resetFromTemplate)="resetFromTemplate.emit($event)"
                    (postpone)="postpone.emit($event)"
                    (toggleCheck)="toggleCheck.emit($event)"
                  />
                }
              </pulpe-budget-grid-section>
            }
          }

          @if (freeTransactionItems().length > 0) {
            <pulpe-budget-grid-section
              [title]="'budget.freeTransactions' | transloco"
              [foldKey]="foldScope() + ':budget.freeTransactions'"
              icon="receipt_long"
              [itemCount]="freeTransactionItems().length"
              data-testid="free-transactions-section"
            >
              @for (item of freeTransactionItems(); track item.data.id) {
                <ng-container
                  *ngTemplateOutlet="
                    desktopFreeTransactionCard;
                    context: { $implicit: item }
                  "
                />
              }
            </pulpe-budget-grid-section>
          }
        </div>
      }
    }

    <!-- Empty State Template -->
    <ng-template #emptyState>
      <pulpe-state-card
        variant="empty"
        [compact]="true"
        [title]="'budget.noEnvelopesYet' | transloco"
        [message]="'budget.createFirstEnvelope' | transloco"
      >
        <button
          matButton="filled"
          (click)="add.emit()"
          class="mt-6"
          data-testid="add-first-line"
        >
          <mat-icon>add</mat-icon>
          {{ 'budget.createEnvelope' | transloco }}
        </button>
      </pulpe-state-card>
    </ng-template>

    <!-- Mobile Transaction Card Template -->
    <ng-template #mobileTransactionCard let-item>
      <mat-card
        appearance="outlined"
        class="mb-3 min-h-[120px] border-dashed bg-surface"
        [class.opacity-60]="item.metadata.isLoading"
        [attr.data-testid]="'transaction-card-' + item.data.id"
      >
        <mat-card-content class="p-4">
          <!-- Row 1: Kind dot + name + menu -->
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <pulpe-financial-kind-indicator [kind]="item.data.kind" />
              <span class="text-title-small font-medium truncate ph-no-capture">
                {{ item.data.name }}
              </span>
            </div>
            <pulpe-transaction-action-menu
              [transaction]="item.data"
              menuIcon="more_horiz"
              [hasNextMonthBudget]="hasNextMonthBudget()"
              [nextMonthLabel]="nextMonthLabel()"
              (edit)="editTransaction.emit($event)"
              (delete)="deleteTransaction.emit($event)"
              (postpone)="postponeTransaction.emit($event)"
              (spread)="spreadTransaction.emit($event)"
            />
          </div>

          @if (item.data.sourceSavingsGoalName) {
            <pulpe-savings-goal-source-line
              class="text-label-small mb-3 max-w-full"
              [goalId]="item.data.sourceSavingsGoalId"
              [goalName]="item.data.sourceSavingsGoalName"
              [attr.data-testid]="'transaction-source-' + item.data.id"
            />
          }

          <!-- Row 2: Amount + date chip -->
          <div class="flex items-center justify-between mb-3">
            <div class="flex flex-col">
              <div
                class="ph-no-capture text-headline-small font-bold"
                [pulpeFinancialKind]="item.data.kind"
                [attr.data-testid]="'transaction-amount-' + item.data.id"
              >
                <pulpe-amount
                  [value]="item.data.amount"
                  [currency]="currency()"
                />
              </div>
              <pulpe-original-amount-line
                [originalAmount]="item.data.originalAmount"
                [originalCurrency]="item.data.originalCurrency"
                [displayCurrency]="currency()"
                [tooltipText]="item.data | formatConversion"
              />
            </div>
            @if (item.data.transactionDate) {
              <span
                class="text-label-small text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full"
              >
                {{ item.data.transactionDate | date: shortDateFormat() }}
              </span>
            }
          </div>

          <!-- Footer: Kind label + toggle -->
          <div
            class="flex items-center justify-between pt-2 border-t border-outline-variant/30"
          >
            <span class="text-label-small text-on-surface-variant">
              {{ item.data.kind | transactionLabel }}
            </span>
            <mat-slide-toggle
              [checked]="!!item.data.checkedAt"
              [pulpeCheckReward]="!!item.data.checkedAt"
              (change)="toggleTransactionCheck.emit(item.data.id)"
              (click)="$event.stopPropagation()"
              [attr.data-testid]="'toggle-check-tx-' + item.data.id"
              [attr.aria-label]="
                item.data.checkedAt
                  ? ('budgetLine.removeCheck' | transloco)
                  : ('budgetLine.addCheck' | transloco)
              "
            >
              {{
                (item.data.checkedAt
                  ? 'budgetLine.checkedStatus'
                  : 'budgetLine.uncheckedStatus'
                ) | transloco
              }}
            </mat-slide-toggle>
          </div>
        </mat-card-content>
      </mat-card>
    </ng-template>

    <!-- Desktop Free Transaction Card Template -->
    <ng-template #desktopFreeTransactionCard let-item>
      <div
        class="rounded-corner-large border border-dashed border-outline-variant p-5
               min-h-[120px] h-full flex flex-col bg-surface
               transition-opacity duration-(--pulpe-motion-fast) ease-standard"
        [class.opacity-60]="item.metadata.isLoading"
        [attr.data-testid]="'transaction-card-' + item.data.id"
      >
        <!-- Header: Kind dot + name + menu -->
        <div class="flex items-start justify-between gap-2 mb-4 flex-1">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <pulpe-financial-kind-indicator [kind]="item.data.kind" />
            <span class="text-title-small font-medium truncate ph-no-capture">{{
              item.data.name
            }}</span>
          </div>
          <pulpe-transaction-action-menu
            [transaction]="item.data"
            [hasNextMonthBudget]="hasNextMonthBudget()"
            [nextMonthLabel]="nextMonthLabel()"
            (edit)="editTransaction.emit($event)"
            (delete)="deleteTransaction.emit($event)"
            (postpone)="postponeTransaction.emit($event)"
            (spread)="spreadTransaction.emit($event)"
          />
        </div>

        @if (item.data.sourceSavingsGoalName) {
          <pulpe-savings-goal-source-line
            class="text-label-small mb-2 max-w-full"
            [goalId]="item.data.sourceSavingsGoalId"
            [goalName]="item.data.sourceSavingsGoalName"
            [attr.data-testid]="'transaction-source-' + item.data.id"
          />
        }

        <div class="mb-2">
          <div
            class="ph-no-capture text-headline-small font-bold"
            [pulpeFinancialKind]="item.data.kind"
            [attr.data-testid]="'transaction-amount-' + item.data.id"
          >
            <pulpe-amount [value]="item.data.amount" [currency]="currency()" />
          </div>
          <pulpe-original-amount-line
            [originalAmount]="item.data.originalAmount"
            [originalCurrency]="item.data.originalCurrency"
            [displayCurrency]="currency()"
            [tooltipText]="item.data | formatConversion"
          />
        </div>

        <!-- Footer: Kind label + date + toggle -->
        <div
          class="flex items-center justify-between pt-3 border-t border-outline-variant/30"
        >
          <div class="flex items-center gap-2">
            <span class="text-label-small text-on-surface-variant">
              {{ item.data.kind | transactionLabel }}
            </span>
            @if (item.data.transactionDate) {
              <span
                class="text-label-small text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full"
              >
                {{ item.data.transactionDate | date: shortDateFormat() }}
              </span>
            }
          </div>
          <mat-slide-toggle
            [checked]="!!item.data.checkedAt"
            [pulpeCheckReward]="!!item.data.checkedAt"
            (change)="toggleTransactionCheck.emit(item.data.id)"
            (click)="$event.stopPropagation()"
            [attr.data-testid]="'toggle-check-tx-' + item.data.id"
            [attr.aria-label]="
              item.data.checkedAt
                ? ('budgetLine.removeCheck' | transloco)
                : ('budgetLine.addCheck' | transloco)
            "
          >
            {{
              (item.data.checkedAt
                ? 'budgetLine.checkedStatus'
                : 'budgetLine.uncheckedStatus'
              ) | transloco
            }}
          </mat-slide-toggle>
        </div>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetGrid {
  readonly #dialog = inject(MatDialog);
  readonly #viewContainerRef = inject(ViewContainerRef);

  // Inputs
  readonly currency = input<SupportedCurrency>('CHF');
  protected readonly shortDateFormat = computed(
    () => getDateDisplayFormats(this.currency()).shortDate,
  );
  readonly budgetLineItems = input.required<BudgetLineTableItem[]>();
  /** Goal id → name for the linked-goal indicator on saving envelope tiles (PUL-12) */
  readonly savingsGoalNameById = input<Map<string, string>>(new Map());
  readonly transactionItems = input.required<
    {
      data: Transaction;
      metadata: { isLoading?: boolean; envelopeName?: string | null };
    }[]
  >();
  readonly transactions = input.required<TransactionViewModel[]>();
  readonly isMobile = input.required<boolean>();
  /** Separates the folded sections of the shared grid from those of each separated account. */
  readonly foldScope = input<string>('shared');
  /** Next calendar month's budget exists — gates free-tx postpone enablement (PUL-22 CA5) */
  readonly hasNextMonthBudget = input<boolean>(false);
  /** Target month label for free-tx postpone tooltip (PUL-22) */
  readonly nextMonthLabel = input<string>('');

  // Outputs
  readonly edit = output<BudgetLineTableItem>();
  readonly delete = output<string>();
  readonly deleteTransaction = output<string>();
  readonly editTransaction = output<Transaction>();
  readonly spreadTransaction = output<Transaction>();
  readonly add = output<void>();
  readonly addTransaction = output<BudgetLine>();
  readonly spread = output<BudgetLineTableItem>();
  readonly resetFromTemplate = output<BudgetLineTableItem>();
  readonly postpone = output<string>();
  readonly postponeTransaction = output<string>();
  readonly toggleCheck = output<string>();
  readonly toggleTransactionCheck = output<string>();

  protected readonly freeTransactionItems = computed(() =>
    filterFreeTransactionItems(this.transactionItems()),
  );

  protected readonly categories = computed(() =>
    groupByKind(this.budgetLineItems()),
  );

  protected openDetailPanel(item: BudgetLineTableItem): void {
    const dialogData: BudgetDetailPanelData = {
      item,
      onAddTransaction: (budgetLine) => this.addTransaction.emit(budgetLine),
      onEditBudgetLine: (line) => this.edit.emit(line),
      onDeleteBudgetLine: (id) => this.delete.emit(id),
      onSpreadBudgetLine: (line) => this.spread.emit(line),
      onResetBudgetLine: (line) => this.resetFromTemplate.emit(line),
      onPostponeBudgetLine: (id) => this.postpone.emit(id),
      onToggleBudgetLineCheck: (id) => this.toggleCheck.emit(id),
      onDeleteTransaction: (id) => this.deleteTransaction.emit(id),
      onToggleTransactionCheck: (id) => this.toggleTransactionCheck.emit(id),
      onEditTransaction: (tx) => this.editTransaction.emit(tx),
    };

    this.#dialog.open(BudgetDetailPanel, {
      data: dialogData,
      viewContainerRef: this.#viewContainerRef,
      ...budgetDetailPanelLayout(this.isMobile()),
      ariaLabelledBy: 'budget-detail-title',
      autoFocus: false,
      closeOnNavigation: true,
    });
  }
}
