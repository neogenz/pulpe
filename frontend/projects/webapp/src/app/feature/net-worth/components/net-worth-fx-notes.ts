import { formatNumber } from '@angular/common';
import { Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  type Asset,
  CURRENCY_METADATA,
  type NetWorth,
  type SupportedCurrency,
} from 'pulpe-shared';

/**
 * « Livret EUR converti au taux du jour : 1 EUR = 0.9391 CHF ». The API owns
 * every converted amount; this only shows the rate behind them.
 */
@Component({
  selector: 'pulpe-net-worth-fx-notes',
  imports: [MatIconModule, TranslocoPipe],
  template: `
    @for (note of notes(); track note.foreign) {
      <p
        class="ph-no-capture m-0 flex items-center gap-1.5 text-body-small text-on-surface-variant"
        data-testid="net-worth-fx-note"
      >
        <mat-icon class="mat-icon-sm" aria-hidden="true"
          >currency_exchange</mat-icon
        >
        {{
          'netWorth.fxNote'
            | transloco
              : {
                  asset: note.names,
                  foreign: note.foreign,
                  rate: note.rate,
                  base: baseCurrency(),
                }
        }}
      </p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.25rem;
    }

    /* An empty host still takes a flex gap in the page above it. */
    :host:empty {
      display: none;
    }
  `,
})
export class NetWorthFxNotes {
  readonly #listFormat = new Intl.ListFormat(inject(LOCALE_ID), {
    style: 'long',
    type: 'conjunction',
  });

  readonly assets = input.required<readonly Asset[]>();
  readonly baseCurrency = input.required<SupportedCurrency>();
  /** Units of the base currency for one unit of each foreign one. */
  readonly rates = input.required<NetWorth['rates']>();

  protected readonly notes = computed(() => {
    // The rate reads in the base currency's locale, like the amounts beside
    // it: « 0.9166 » for CHF, « 1,0910 » for EUR.
    const { numberLocale } = CURRENCY_METADATA[this.baseCurrency()];
    return Object.entries(this.rates()).flatMap(([foreign, rate]) => {
      const names = this.assets()
        .filter(
          (asset) =>
            asset.currency === foreign && asset.convertedValue !== null,
        )
        .map(({ name }) => name);
      if (names.length === 0) return [];
      return {
        foreign,
        names: this.#listFormat.format(names),
        rate: formatNumber(rate, numberLocale, '1.4-4'),
      };
    });
  });
}
