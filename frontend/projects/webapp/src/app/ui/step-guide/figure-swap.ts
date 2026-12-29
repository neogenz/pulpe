import { Component, input } from '@angular/core';

/** A drawn amount that flashes and changes value, `beat` beats after its scene starts. */
@Component({
  selector: 'pulpe-figure-swap',
  host: { '[style.--i]': 'beat()' },
  template: `<span class="out">{{ from() }}</span
    ><span class="in">{{ to() }}</span>`,
  styles: `
    :host {
      display: inline-grid;
      justify-items: start;
      margin: 0 -0.25rem;
      padding: 0 0.25rem;
      border-radius: 6px;
      animation: flash 900ms ease calc(var(--i) * var(--beat)) both;
    }
    span {
      grid-area: 1 / 1;
    }
    .in {
      animation: fade-in 300ms ease calc(var(--i) * var(--beat)) both;
    }
    .out {
      animation: fade-out 300ms ease calc(var(--i) * var(--beat)) forwards;
    }
    @keyframes fade-in {
      from {
        opacity: 0;
      }
    }
    @keyframes fade-out {
      to {
        opacity: 0;
      }
    }
    @keyframes flash {
      0%,
      100% {
        background: transparent;
      }
      30% {
        background: color-mix(in srgb, var(--mat-sys-primary) 22%, transparent);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      .in,
      .out {
        animation: none;
      }
      .out {
        opacity: 0;
      }
    }
  `,
})
export class FigureSwap {
  /** Both already formatted. */
  readonly from = input.required<string>();
  readonly to = input.required<string>();
  readonly beat = input.required<number>();
}
