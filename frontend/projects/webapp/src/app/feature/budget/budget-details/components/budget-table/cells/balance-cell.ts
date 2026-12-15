import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Amount } from '@ui/amount/amount';
import { UserSettingsStore } from '@core/user-settings';

import type {
  BudgetLineTableItem,
  TransactionTableItem,
} from '../../../view-models/table-items.view-model';

@Component({
  selector: 'pulpe-balance-cell',
  imports: [Amount, MatIconModule],
  template: `
    <div class="inline-flex h-8 items-center gap-1">
      <mat-icon
        class="text-sm! w-4! h-4!"
        [class.text-financial-income]="line().data.kind === 'income'"
        [class.text-financial-negative]="
          line().data.kind === 'expense' || line().data.kind === 'saving'
        "
      >
        @if (line().data.kind === 'income') {
          trending_up
        } @else {
          trending_down
        }
      </mat-icon>
      <span
        class="ph-no-capture text-body-medium font-medium"
        [class.text-on-surface]="line().metadata.cumulativeBalance >= 0"
        [class.text-financial-negative]="line().metadata.cumulativeBalance < 0"
      >
        <pulpe-amount
          [value]="line().metadata.cumulativeBalance"
          [currency]="currency()"
        />
      </span>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BalanceCell {
  readonly #userSettings = inject(UserSettingsStore);
  protected readonly currency = this.#userSettings.currency;
  readonly line = input.required<BudgetLineTableItem | TransactionTableItem>();
}
