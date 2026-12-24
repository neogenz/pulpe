import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  CURRENCY_METADATA,
  moneyDifference,
  type SupportedCurrency,
} from 'pulpe-shared';
import { Amount, formatAmount, formatAmountNumber } from '@ui/amount/amount';
import { FinancialPills } from '../financial-pills/financial-pills';

export interface FinancialTotals {
  income: number;
  expenses: number;
  savings: number;
  remaining: number;
}

/** Share of the available budget from which spending is flagged. */
export const BUDGET_WARNING_THRESHOLD_PERCENT = 90;

@Component({
  selector: 'pulpe-budget-financial-overview',
  imports: [
    Amount,
    FinancialPills,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
  ],
  template: `
    <div class="space-y-5">
      <section
        class="overview-hero rounded-3xl px-6 py-7 text-center sm:py-8"
        [class.bg-primary-container]="budgetState() === 'comfortable'"
        [class.hero-warning]="budgetState() === 'warning'"
        [class.bg-error-container]="budgetState() === 'deficit'"
        [class.text-on-primary-container]="budgetState() === 'comfortable'"
        [class.text-warning-on-container]="budgetState() === 'warning'"
        [class.text-on-error-container]="budgetState() === 'deficit'"
      >
        <p class="text-body-large font-medium">
          {{ overviewTitleKey() | transloco }}
        </p>

        <div
          class="mt-2 text-display-medium font-bold tracking-tight tabular-nums ph-no-capture sm:text-display-large"
        >
          <pulpe-amount [value]="remainingAbsolute()" [currency]="currency()" />
        </div>

        @if (hasRollover()) {
          <p
            class="mt-1.5 text-body-small"
            [class.text-on-primary-container]="budgetState() === 'comfortable'"
            [class.text-warning-on-container]="budgetState() === 'warning'"
            [class.text-on-error-container]="budgetState() === 'deficit'"
            role="status"
            [attr.aria-label]="rolloverAriaLabel()"
            data-testid="financial-overview-rollover"
          >
            {{ 'budget.overview.rolloverIncluded' | transloco }}
            <span class="font-medium ph-no-capture">
              {{ isRolloverPositive() ? '+' : '−' }}{{ rolloverText() }}
            </span>
          </p>
        }

        @if (budgetState() === 'deficit' && showSavingsAction()) {
          <div class="overview-resolution">
            <p class="mx-auto max-w-[42rem] text-body-medium">
              {{ 'budget.savingsWithdrawal.overviewHelp' | transloco }}
            </p>
            <button
              matButton="tonal"
              class="overview-recovery-button mt-4"
              (click)="coverWithSavings.emit()"
              data-testid="financial-overview-cover-with-savings"
            >
              <mat-icon>savings</mat-icon>
              {{ 'budget.savingsWithdrawal.overviewCta' | transloco }}
            </button>
          </div>
        }
      </section>

      <pulpe-financial-pills
        [totals]="{
          income: totals().income,
          expenses: totals().expenses,
          savings: totals().savings,
        }"
        [currency]="currency()"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .hero-warning {
      background-color: color-mix(
        in srgb,
        var(--pulpe-amber-container) 55%,
        var(--mat-sys-surface)
      );
    }

    .overview-resolution {
      margin-top: 1.5rem;
      padding-top: 1.5rem;
      border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    }

    .overview-recovery-button {
      --mat-button-tonal-container-color: var(--mat-sys-surface);
      --mat-button-tonal-label-text-color: var(--mat-sys-error);
      --mat-button-tonal-state-layer-color: var(--mat-sys-error);
      --mat-button-tonal-ripple-color: color-mix(
        in srgb,
        var(--mat-sys-error) 16%,
        transparent
      );
      border: 1px solid
        color-mix(in srgb, var(--mat-sys-error) 24%, transparent);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetFinancialOverview {
  readonly #transloco = inject(TranslocoService);

  readonly totals = input.required<FinancialTotals>();
  readonly currency = input<SupportedCurrency>('CHF');
  readonly rollover = input(0);
  readonly showSavingsAction = input(false);
  readonly coverWithSavings = output<void>();

  readonly remainingDifference = computed(() =>
    moneyDifference(this.totals().remaining, 0),
  );

  readonly isPositive = computed(() => this.remainingDifference() >= 0);

  readonly isComfortable = computed(() => {
    const { remaining, income } = this.totals();
    if (income <= 0) return moneyDifference(remaining, 0) >= 0;
    const consumedPercent = ((income - remaining) / income) * 100;
    return consumedPercent <= BUDGET_WARNING_THRESHOLD_PERCENT;
  });

  readonly budgetState = computed<'comfortable' | 'warning' | 'deficit'>(() => {
    if (!this.isPositive()) return 'deficit';
    if (!this.isComfortable()) return 'warning';
    return 'comfortable';
  });

  protected readonly overviewTitleKey = computed(() =>
    this.budgetState() === 'deficit'
      ? 'budget.overview.deficitThisMonth'
      : 'budget.overview.remainingThisMonth',
  );

  readonly remainingAbsolute = computed(() =>
    Math.abs(this.remainingDifference()),
  );

  // `rollover` is only non-zero when a previous budget exists — the backend derives
  // it as the sum of prior ending balances — so gating on the amount alone is enough;
  // no separate `previousBudgetId` check is needed.
  // Gate on the value at the cent, not `!== 0`: float noise below a cent would
  // otherwise render "+0 €" — a disclosure claiming an amount it then shows as zero.
  protected readonly hasRollover = computed(
    () => Math.round(this.rollover() * 100) !== 0,
  );

  protected readonly isRolloverPositive = computed(() => this.rollover() > 0);

  protected readonly rolloverAbsolute = computed(() =>
    Math.abs(this.rollover()),
  );

  // Part of the caption sentence, so text at the caption's size rather than a pulpe-amount.
  protected readonly rolloverText = computed(() =>
    formatAmount(this.rolloverAbsolute(), this.currency()),
  );

  protected readonly rolloverAriaLabel = computed(() =>
    this.#transloco.translate(
      this.isRolloverPositive()
        ? 'budget.overview.rolloverIncludedSurplusAria'
        : 'budget.overview.rolloverIncludedDeficitAria',
      {
        amount: formatAmountNumber(
          this.rolloverAbsolute(),
          CURRENCY_METADATA[this.currency()].numberLocale,
        ),
        currency: this.currency(),
      },
    ),
  );
}
