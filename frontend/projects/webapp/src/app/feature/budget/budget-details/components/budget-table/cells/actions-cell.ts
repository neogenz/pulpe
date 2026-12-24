import { Component, computed, input, output } from '@angular/core';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { TranslocoPipe } from '@jsverse/transloco';
import { CheckRewardDirective } from '@ui/check-reward';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import type {
  BudgetLineTableItem,
  TransactionTableItem,
} from '../../../view-models/table-items.view-model';
import { BudgetActionMenu } from '../../budget-action-menu';
import { TransactionActionMenu } from '../../transaction-action-menu';

@Component({
  selector: 'pulpe-actions-cell',
  imports: [
    MatSlideToggleModule,
    TranslocoPipe,
    CheckRewardDirective,
    BudgetActionMenu,
    TransactionActionMenu,
  ],
  template: `
    <div class="flex h-8 items-center justify-end gap-1">
      @if (line().metadata.itemType === 'budget_line') {
        <mat-slide-toggle
          [checked]="!!line().metadata.isPointed"
          [pulpeCheckReward]="!!line().metadata.isPointed"
          (change)="
            $event.source.checked = !$event.checked;
            toggleCheck.emit(line().data.id)
          "
          (click)="$event.stopPropagation()"
          [attr.data-testid]="'toggle-check-' + line().data.id"
        >
          {{
            (line().metadata.isPointed
              ? 'budgetLine.checkedStatus'
              : 'budgetLine.uncheckedStatus'
            ) | transloco
          }}
        </mat-slide-toggle>
        <pulpe-budget-action-menu
          [item]="budgetLineItem()"
          triggerTestIdPrefix="actions-menu-"
          buttonClass="h-8! w-8! p-1!"
          (addTransaction)="addTransaction.emit($event)"
          (edit)="edit.emit($event)"
          (spread)="spread.emit($event)"
          (resetFromTemplate)="resetFromTemplate.emit($event)"
          (postpone)="postpone.emit($event)"
          (delete)="delete.emit($event)"
        />
      } @else {
        <mat-slide-toggle
          [checked]="!!line().data.checkedAt"
          [pulpeCheckReward]="!!line().data.checkedAt"
          (change)="toggleTransactionCheck.emit(line().data.id)"
          (click)="$event.stopPropagation()"
          [attr.data-testid]="'toggle-check-tx-' + line().data.id"
        >
          {{
            (line().data.checkedAt
              ? 'budgetLine.checkedStatus'
              : 'budgetLine.uncheckedStatus'
            ) | transloco
          }}
        </mat-slide-toggle>
        <pulpe-transaction-action-menu
          [item]="transactionItem()"
          [isTableRow]="true"
          triggerTestIdPrefix="actions-menu-"
          buttonClass="h-8! w-8! p-1!"
          (spread)="spreadTransaction.emit($event)"
          (postpone)="postpone.emit($event)"
          (delete)="delete.emit($event)"
        />
      }
    </div>
  `,
})
export class ActionsCell {
  readonly line = input.required<BudgetLineTableItem | TransactionTableItem>();

  readonly edit = output<BudgetLineTableItem>();
  readonly delete = output<string>();
  readonly addTransaction = output<BudgetLine>();
  readonly spread = output<BudgetLineTableItem>();
  readonly spreadTransaction = output<Transaction>();
  readonly resetFromTemplate = output<BudgetLineTableItem>();
  readonly postpone = output<string>();
  readonly toggleCheck = output<string>();
  readonly toggleTransactionCheck = output<string>();

  protected readonly budgetLineItem = computed(
    () => this.line() as BudgetLineTableItem,
  );
  protected readonly transactionItem = computed(
    () => this.line() as TransactionTableItem,
  );
}
