import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { FEATURE_FLAGS, hasCents, type TransactionKind } from 'pulpe-shared';

import { PostHogService } from '@core/analytics/posthog';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';

/**
 * Under the counterpart field: an Épargne with no goal paid into an account set
 * apart usually pays for rent or groceries, which is a Dépense. Offers the
 * switch; the form's own nature handler keeps the amount and both accounts.
 */
@Component({
  selector: 'pulpe-expense-suggestion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatButtonModule, TranslocoPipe],
  template: `
    @if (isShown()) {
      <div class="flex flex-col items-start gap-1">
        <p
          class="ph-no-capture m-0 text-body-small text-on-surface-variant"
          data-testid="expense-suggestion"
        >
          {{
            'netWorth.link.expenseSuggestion'
              | transloco: { amount: formattedAmount() }
          }}
        </p>
        <button
          matButton
          type="button"
          (click)="convert.emit()"
          data-testid="expense-suggestion-convert"
        >
          {{ 'netWorth.link.makeExpense' | transloco }}
        </button>
      </div>
    }
  `,
})
export class ExpenseSuggestion {
  readonly kind = input<TransactionKind | null>(null);
  readonly savingsGoalId = input<string | null>(null);
  /** In the budget currency; `null` while the form has none. */
  readonly amount = input<number | null>(null);
  readonly counterpartId = input<string | null>(null);
  readonly convert = output();

  readonly #baseCurrency = inject(UserSettingsStore).currency;
  readonly #netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;

  protected readonly isShown = computed(() => {
    const amount = this.amount();
    const counterpartId = this.counterpartId();
    return (
      this.kind() === 'saving' &&
      this.savingsGoalId() === null &&
      amount !== null &&
      amount > 0 &&
      counterpartId !== null &&
      (this.#netWorth?.value()?.assets ?? []).some(
        (asset) => asset.id === counterpartId && asset.separatedFromBudget,
      )
    );
  });

  protected readonly formattedAmount = computed(() => {
    const amount = this.amount() ?? 0;
    return formatNumber(
      amount,
      CURRENCY_CONFIG[this.#baseCurrency()].numberLocale,
      hasCents(amount) ? '1.2-2' : '1.0-0',
    );
  });
}
