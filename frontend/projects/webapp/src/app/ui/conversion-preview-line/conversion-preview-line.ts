import { Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  CURRENCY_METADATA,
  formatAmount,
  type SupportedCurrency,
} from 'pulpe-shared';
import { formatRateDate } from '@ui/currency-conversion-badge';

/**
 * Live status of the preview — duplicated from `@core/currency`'s
 * `LivePreviewStatus` on purpose: `ui/` cannot import from `@core/`.
 * A 5-literal string union is cheaper to keep in sync than violating
 * the layer boundary.
 */
export type ConversionPreviewStatus =
  | 'hidden'
  | 'loading'
  | 'ready'
  | 'fallback'
  | 'error';

const RATE_MIN_FRACTION_DIGITS = 2;
const RATE_MAX_FRACTION_DIGITS = 4;

/**
 * Inline caption rendered under an amount input to show what the value
 * becomes once converted into the user's display currency.
 *
 * Pure presentation: no service injection, no fetch. The parent dialog
 * drives everything through the `injectLiveConversionPreview()` helper.
 */
@Component({
  selector: 'pulpe-conversion-preview-line',
  imports: [MatProgressSpinnerModule, TranslocoPipe],
  template: `
    @if (isVisible()) {
      <div
        role="status"
        aria-live="polite"
        [attr.aria-label]="formattedAmount()"
        data-testid="conversion-preview-line"
        class="flex flex-wrap items-center gap-x-2 gap-y-0 px-4 pt-1 text-label-small text-on-surface-variant ph-no-capture"
      >
        @switch (status()) {
          @case ('loading') {
            <mat-progress-spinner mode="indeterminate" [diameter]="12" />
            <span>{{ 'currency.livePreviewLoading' | transloco }}</span>
          }
          @case ('error') {
            <span data-testid="conversion-preview-error">{{
              'currency.livePreviewError' | transloco
            }}</span>
          }
          @default {
            <span data-testid="conversion-preview-amount">
              {{
                'currency.livePreviewApprox'
                  | transloco
                    : {
                        amount: formattedAmount(),
                        rate: formattedRate(),
                      }
              }}
            </span>
            @if (status() === 'fallback' && formattedDate(); as date) {
              <span
                class="rounded-full bg-(--pulpe-amber-container) px-2 py-0.5 text-warning-on-container text-label-small"
                data-testid="conversion-preview-fallback-date"
              >
                {{ 'currency.rateFromDate' | transloco: { date } }}
              </span>
            }
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class ConversionPreviewLine {
  readonly #locale = inject(LOCALE_ID);

  readonly amount = input<number | null | undefined>(null);
  readonly displayCurrency = input<SupportedCurrency>('CHF');
  readonly rate = input<number | null | undefined>(null);
  readonly cachedDate = input<string | null | undefined>(null);
  readonly status = input<ConversionPreviewStatus>('hidden');

  protected readonly isVisible = computed(() => this.status() !== 'hidden');

  protected readonly formattedAmount = computed(() => {
    const value = this.amount();
    if (value == null) return '';
    return formatAmount(value, this.displayCurrency());
  });

  protected readonly formattedRate = computed(() => {
    const rate = this.rate();
    if (rate == null) return '';
    const locale = CURRENCY_METADATA[this.displayCurrency()].locale;
    return new Intl.NumberFormat(locale, {
      minimumFractionDigits: RATE_MIN_FRACTION_DIGITS,
      maximumFractionDigits: RATE_MAX_FRACTION_DIGITS,
    }).format(rate);
  });

  protected readonly formattedDate = computed(() =>
    formatRateDate(this.cachedDate(), this.#locale),
  );
}
