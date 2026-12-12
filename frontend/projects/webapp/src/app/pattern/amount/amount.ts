import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import type { SupportedCurrency } from 'pulpe-shared';
import { formatCurrencyParts } from '@core/currency';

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

  protected readonly parts = computed(() =>
    formatCurrencyParts(this.value(), this.currency(), this.digits()),
  );
}
