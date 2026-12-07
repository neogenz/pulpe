import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';

/** The movements of an account set apart from the budget, projected as content. */
@Component({
  selector: 'pulpe-separated-account-section',
  imports: [TranslocoPipe, AppCurrencyPipe],
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="flex flex-col gap-3"
      [attr.aria-labelledby]="'separated-account-title-' + accountId()"
      data-testid="separated-account-section"
    >
      <header class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-2">
          <h3
            class="ph-no-capture text-title-large font-medium"
            [id]="'separated-account-title-' + accountId()"
          >
            {{ accountName() }}
          </h3>
          <span
            class="rounded-full bg-surface-container-high px-2 py-0.5 text-label-medium text-on-surface-variant"
            data-testid="separated-account-badge"
          >
            {{ 'budget.separatedAccount.badge' | transloco }}
          </span>
        </div>
        <p class="text-body-medium text-on-surface-variant">
          {{ 'budget.separatedAccount.notCounted' | transloco }}
        </p>
        <p
          class="ph-no-capture text-body-medium tabular-nums text-on-surface-variant"
          data-testid="separated-account-totals"
        >
          {{
            'budget.separatedAccount.totals'
              | transloco
                : {
                    income: (income() | appCurrency: currency() : '1.0-0'),
                    expenses: (expenses() | appCurrency: currency() : '1.0-0'),
                  }
          }}
        </p>
      </header>
      <ng-content />
    </section>
  `,
})
export class SeparatedAccountSection {
  readonly accountId = input.required<string>();
  readonly accountName = input.required<string>();
  readonly income = input.required<number>();
  readonly expenses = input.required<number>();
  readonly currency = input.required<SupportedCurrency>();
}
