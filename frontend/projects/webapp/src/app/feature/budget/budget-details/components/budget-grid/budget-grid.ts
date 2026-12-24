import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  output,
  ViewContainerRef,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { StateCard } from '@ui/state-card/state-card';
import type { BudgetLine, Transaction, SupportedCurrency } from 'pulpe-shared';
import type {
  BudgetLineTableItem,
  TransactionTableItem,
} from '../../view-models/table-items.view-model';
import {
  BudgetDetailPanel,
  type BudgetDetailPanelData,
} from './budget-detail-panel';
import { BudgetGridCard } from './budget-grid-card';
import { BudgetGridMobileCard } from './budget-grid-mobile-card';
import { BudgetGridSection } from './budget-grid-section';
import { FreeTransactionCard } from './free-transaction-card';
import { SIDE_SHEET_CONFIG } from '../../side-sheet-config';
import { ListSettleDirective } from '@ui/list-settle';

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
    NgTemplateOutlet,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    BudgetGridCard,
    BudgetGridMobileCard,
    BudgetGridSection,
    FreeTransactionCard,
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
              <pulpe-free-transaction-card
                class="mb-3"
                [item]="item"
                [currency]="currency()"
                [isMobile]="isMobile()"
                (edit)="editTransaction.emit($event)"
                (delete)="deleteTransaction.emit($event)"
                (postpone)="postponeTransaction.emit($event)"
                (spread)="spreadTransaction.emit($event)"
                (toggleCheck)="toggleTransactionCheck.emit($event)"
              />
            }
          </div>
        }
      </div>
    } @else {
      <!-- Desktop Card Grid View -->
      @if (budgetLineItems().length === 0 && transactionItems().length === 0) {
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

          @if (transactionItems().length > 0) {
            <pulpe-budget-grid-section
              [title]="'budget.freeTransactions' | transloco"
              [foldKey]="foldScope() + ':budget.freeTransactions'"
              icon="receipt_long"
              [itemCount]="transactionItems().length"
              data-testid="free-transactions-section"
            >
              @for (item of transactionItems(); track item.data.id) {
                <pulpe-free-transaction-card
                  [item]="item"
                  [currency]="currency()"
                  [isMobile]="isMobile()"
                  (edit)="editTransaction.emit($event)"
                  (delete)="deleteTransaction.emit($event)"
                  (postpone)="postponeTransaction.emit($event)"
                  (spread)="spreadTransaction.emit($event)"
                  (toggleCheck)="toggleTransactionCheck.emit($event)"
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
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class BudgetGrid {
  readonly #dialog = inject(MatDialog);
  readonly #viewContainerRef = inject(ViewContainerRef);

  // Inputs
  readonly currency = input<SupportedCurrency>('CHF');
  readonly budgetLineItems = input.required<BudgetLineTableItem[]>();
  /** Goal id → name for the linked-goal indicator on saving envelope tiles (PUL-12) */
  readonly savingsGoalNameById = input<Map<string, string>>(new Map());
  /** Movements outside any forecast; the row builder already drops the others. */
  readonly transactionItems = input.required<TransactionTableItem[]>();
  readonly isMobile = input.required<boolean>();
  /** Separates the folded sections of the shared grid from those of each separated account. */
  readonly foldScope = input<string>('shared');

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
