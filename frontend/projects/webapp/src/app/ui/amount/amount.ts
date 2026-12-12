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
      ><span class="text-[0.65em] font-medium opacity-75">{{
        ' ' + p.symbol
      }}</span>
    }
  `,
})
export class Amount {
  readonly value = input.required<number | null | undefined>();
  readonly currency = input.required<SupportedCurrency>();
  /** `'1.0-2'` shows cents only when the amount has some. */
  readonly digits = input('1.0-2');

  protected readonly parts = computed(() => {
    const value = this.value();
    if (value == null || Number.isNaN(value)) return null;
    const { numberLocale, symbol } = CURRENCY_METADATA[this.currency()];
    const digits =
      this.digits() === '1.0-2'
        ? hasCents(value)
          ? '1.2-2'
          : '1.0-0'
        : this.digits();
    return { number: formatNumber(value, numberLocale, digits), symbol };
  });
}
