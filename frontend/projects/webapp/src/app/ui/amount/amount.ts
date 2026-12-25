import { Component, computed, input } from '@angular/core';
import {
  CURRENCY_METADATA,
  formatAmountNumber,
  type SupportedCurrency,
} from 'pulpe-shared';

@Component({
  selector: 'pulpe-amount',
  host: { class: 'whitespace-nowrap' },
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
    const currency = this.currency();
    return {
      number: formatAmountNumber(value, currency),
      symbol: CURRENCY_METADATA[currency].symbol,
    };
  });
}
