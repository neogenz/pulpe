import {
  booleanAttribute,
  Component,
  computed,
  input,
  linkedSignal,
} from '@angular/core';
import {
  CURRENCY_METADATA,
  formatAmountNumber,
  type SupportedCurrency,
} from 'pulpe-shared';

/** Characters before the decimal mark, all of them for a whole number. */
const wholeLength = (number: string) => number.search(/[.,]|$/);

@Component({
  selector: 'pulpe-amount',
  host: { class: 'whitespace-nowrap' },
  template: `
    @if (parts(); as p) {
      @if (rollOnChange()) {
        <!-- A screen reader would spell out a number cut into characters, so it
             gets the whole number and the characters are only drawn. In line
             with the unit, or NVDA on Firefox reads the two apart. -->
        <span class="sr-only static m-0 -mr-px inline-block">{{
          p.number
        }}</span>
        <span class="tabular-nums" aria-hidden="true">
          @for (glyph of glyphs(); track glyph.key) {
            <span
              class="glyph"
              [attr.data-drawn]="glyph.drawn"
              [attr.data-replaced]="glyph.replaced"
            ></span>
          }
        </span>
      } @else {
        <span class="tabular-nums">{{ p.number }}</span>
      }
      <span class="text-[0.65em] font-medium">{{ ' ' + p.symbol }}</span>
    }
  `,
  styles: `
    .glyph {
      position: relative;
      display: inline-grid;
      overflow-y: clip;
      margin-block-end: -0.05em;
    }
    /* Room for the tail of a comma: it hangs below the line, where the clip
       would cut it. */
    .glyph::before,
    .glyph::after {
      padding-block-end: 0.05em;
    }
    .glyph::after {
      content: attr(data-drawn);
    }
    @media (prefers-reduced-motion: no-preference) {
      .glyph[data-replaced]::before {
        content: attr(data-replaced);
        position: absolute;
        inset-block-end: 100%;
      }
      /* Longer than the slow step: the amount often changes while a dialog
         closes over it, and a shorter roll would be half over once in view. */
      .glyph[data-replaced]::before,
      .glyph[data-replaced]::after {
        animation: roll calc(1.5 * var(--pulpe-motion-slow))
          var(--pulpe-ease-standard);
      }
    }
    @keyframes roll {
      from {
        transform: translateY(100%);
      }
    }
  `,
})
export class Amount {
  readonly value = input.required<number | null | undefined>();
  readonly currency = input.required<SupportedCurrency>();
  readonly rollOnChange = input(false, { transform: booleanAttribute });

  protected readonly parts = computed(() => {
    const value = this.value();
    if (value == null || Number.isNaN(value)) return null;
    const currency = this.currency();
    return {
      number: formatAmountNumber(value, currency),
      symbol: CURRENCY_METADATA[currency].symbol,
    };
  });

  // The first number replaces nothing, so opening a page stays still.
  protected readonly glyphs = linkedSignal({
    source: () => this.parts()?.number ?? '',
    computation: (number: string, previous?: { source: string }) => {
      const before = previous?.source;
      return [...number].map((drawn, index) => {
        // Counted from the decimal mark, so that hundreds roll over hundreds
        // when the number gains or loses a digit.
        const place = index - wholeLength(number);
        const replaced = before
          ? (before[wholeLength(before) + place] ?? '')
          : undefined;
        return {
          // A changed character needs a new element, or its animation does not
          // start again. Tracking on `$index` would let Angular reuse one.
          key: `${place}${drawn}`,
          drawn,
          replaced: replaced === drawn ? undefined : replaced,
        };
      });
    },
  });
}
