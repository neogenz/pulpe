import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import {
  CURRENCY_METADATA,
  hasCents,
  type SupportedCurrency,
} from 'pulpe-shared';

@Component({
  selector: 'pulpe-amount',
  host: { class: 'whitespace-nowrap' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (parts(); as p) {
      <span class="tabular-nums">{{ p.number }}</span
      ><span class="text-[0.65em] font-medium">{{ ' ' + p.symbol }}</span>
    }
  `,
})
export class Amount {
  readonly value = input.required<number | null | undefined>();
  readonly currency = input.required<SupportedCurrency>();

  protected readonly parts = computed(() => {
    const value = this.value();
    if (value == null || Number.isNaN(value)) return null;
    const { numberLocale, symbol } = CURRENCY_METADATA[this.currency()];
    return { number: formatAmountNumber(value, numberLocale), symbol };
  });
}

/**
 * The number of an amount without its unit: cents only when it has some
 * (`12`, `12.50`, never `12.00` nor `12.5`). The one place a precision is chosen
 * for `ui/`, `pattern/` and `feature/`; `core/` has the same rule in `formatAppCurrency`.
 */
export function formatAmountNumber(value: number, locale: string): string {
  return formatNumber(value, locale, hasCents(value) ? '1.2-2' : '1.0-0');
}

/** Stands in for the amount in a translation, which is then split around it to mask the amount alone. */
export const AMOUNT_SLOT = '\u0000';

/** `pulpe-amount` as plain text, for `ui/` code that builds a sentence or a label. */
export function formatAmount(
  value: number,
  currency: SupportedCurrency,
): string {
  const { numberLocale, symbol } = CURRENCY_METADATA[currency];
  return `${formatAmountNumber(value, numberLocale)} ${symbol}`;
}
