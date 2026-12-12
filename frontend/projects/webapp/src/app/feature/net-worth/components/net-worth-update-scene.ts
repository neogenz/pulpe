import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';
import { CarryZone } from './net-worth-carry-zone';
import { INTRO_SAMPLE, introTotals } from './net-worth-intro.model';

/**
 * « Garde-la à jour » slide of the « Mon patrimoine » explainer: the savings line gets checked and
 * its amount travels from the default account to the savings account.
 */
@Component({
  selector: 'pulpe-net-worth-update-scene',
  imports: [CarryZone, MatIconModule, TranslocoPipe, AppCurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center justify-between gap-2">
      <span class="text-label-large text-on-surface-variant">{{
        'netWorth.intro.sample.budget' | transloco
      }}</span>
      <span class="example">{{ 'netWorth.intro.example' | transloco }}</span>
    </div>
    <div class="tile s-rise mt-2">
      <span class="box">
        <span class="tap" style="--i: 2"></span>
        <span class="tick s-pop" style="--i: 3"
          ><mat-icon>check</mat-icon></span
        >
      </span>
      <span class="min-w-0 flex-1 truncate">{{
        'netWorth.intro.sample.savings' | transloco
      }}</span>
      <span class="tabular-nums">{{
        sample.savingsLine | appCurrency: currency() : '1.0-0'
      }}</span>
    </div>
    <div class="carry-zone" pulpeCarryZone>
      <div class="tile s-rise carry-from" style="--i: 1">
        <span class="icon"
          ><mat-icon>{{ sample.assets[0].icon }}</mat-icon></span
        >
        <span class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
          {{ sample.assets[0].labelKey | transloco }}
          <span class="badge">{{
            'netWorth.account.defaultBadge' | transloco
          }}</span>
        </span>
        <span class="s-flash" style="--i: 5"
          ><span class="s-swap tabular-nums"
            ><span class="s-out" style="--i: 5">{{
              sample.assets[0].value | appCurrency: currency() : '1.0-0'
            }}</span
            ><span class="s-in" style="--i: 5">{{
              totals.checkingAfter | appCurrency: currency() : '1.0-0'
            }}</span></span
          ></span
        >
      </div>
      <div class="tile s-rise carry-to" style="--i: 1">
        <span class="icon"
          ><mat-icon>{{ sample.assets[1].icon }}</mat-icon></span
        >
        <span class="min-w-0 flex-1">{{
          sample.assets[1].labelKey | transloco
        }}</span>
        <span class="s-flash" style="--i: 7"
          ><span class="s-swap tabular-nums"
            ><span class="s-out" style="--i: 7">{{
              sample.assets[1].value | appCurrency: currency() : '1.0-0'
            }}</span
            ><span class="s-in" style="--i: 7">{{
              totals.savingsAfter | appCurrency: currency() : '1.0-0'
            }}</span></span
          ></span
        >
      </div>
      <span class="mover tabular-nums" style="--i: 4">{{
        sample.savingsLine | appCurrency: currency() : '1.0-0'
      }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
      --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .example {
      border-radius: var(--mat-sys-corner-small);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      font: var(--mat-sys-label-medium);
      padding: 0.25rem 0.625rem;
    }
    .tile {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      border-radius: var(--mat-sys-corner-medium);
      background: var(--mat-sys-surface-container);
      padding: 0.625rem;
    }
    .icon {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--mat-sys-corner-small);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    /* Delays are --i beats of the shared guide frame, the final frame is the element's own style. */
    .s-rise {
      animation: rise 420ms var(--ease) calc(var(--i, 0) * var(--beat)) both;
    }
    .s-pop {
      animation: pop 420ms var(--ease) calc(var(--i, 0) * var(--beat)) both;
    }
    .s-in {
      animation: fade 300ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    .s-out {
      animation: fade-out 300ms ease calc(var(--i, 0) * var(--beat)) forwards;
    }
    .s-flash {
      display: inline-block;
      margin: 0 -0.25rem;
      padding: 0 0.25rem;
      border-radius: 6px;
      animation: flash 900ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    .s-swap {
      display: inline-grid;
      justify-items: end;
    }
    .s-swap > * {
      grid-area: 1 / 1;
    }
    .badge {
      border-radius: var(--mat-sys-corner-full);
      background: var(--mat-sys-surface-container-high);
      color: var(--mat-sys-on-surface-variant);
      padding: 0.125rem 0.5rem;
      font: var(--mat-sys-label-medium);
      white-space: nowrap;
    }
    .box {
      position: relative;
      flex-shrink: 0;
      width: 1.25rem;
      height: 1.25rem;
      border: 1.5px solid var(--mat-sys-outline);
      border-radius: 0.375rem;
      box-sizing: border-box;
    }
    .tick {
      position: absolute;
      inset: -1.5px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 0.375rem;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      mat-icon {
        width: 1rem;
        height: 1rem;
        font-size: 1rem;
      }
    }
    .tap {
      position: absolute;
      inset: -0.625rem;
      border-radius: 50%;
      background: var(--mat-sys-primary);
      opacity: 0;
      animation: ripple 500ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    .carry-zone {
      position: relative;
      display: grid;
      gap: 1rem;
      margin-top: 1rem;
    }
    /* Hidden until its animation runs, so reduced motion (no animation) shows no chip. */
    .mover {
      position: absolute;
      right: 0.375rem;
      top: var(--y0, 0);
      padding: 0.125rem 0.25rem;
      border-radius: var(--mat-sys-corner-small);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      font: var(--mat-sys-label-large);
      opacity: 0;
      animation: carry 1300ms var(--ease) calc(var(--i, 0) * var(--beat)) both;
    }
    @keyframes carry {
      0% {
        opacity: 0;
        transform: translateY(-50%) scale(0.6);
      }
      20% {
        opacity: 1;
        transform: translateY(-50%) scale(1);
      }
      25% {
        opacity: 1;
        transform: translateY(-50%);
      }
      75% {
        opacity: 1;
        transform: translateY(calc(-50% + var(--dy, 0px)));
      }
      88%,
      100% {
        opacity: 0;
        transform: translateY(calc(-50% + var(--dy, 0px))) scale(0.8);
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
    @keyframes ripple {
      0% {
        opacity: 0;
        transform: scale(0.5);
      }
      30% {
        opacity: 0.35;
        transform: scale(1);
      }
      100% {
        opacity: 0;
        transform: scale(1.8);
      }
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(0.875rem);
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    @keyframes fade-out {
      to {
        opacity: 0;
      }
    }
    @keyframes pop {
      0% {
        opacity: 0;
        transform: scale(0.85);
      }
      60% {
        opacity: 1;
        transform: scale(1.04);
      }
    }
    /* Reduced motion shows the final frame: no animation at all, the old amounts and the chip stay hidden. */
    @media (prefers-reduced-motion: reduce) {
      .s-rise,
      .s-pop,
      .s-in,
      .s-out,
      .s-flash,
      .tap,
      .mover {
        animation: none;
      }
      .s-out {
        opacity: 0;
      }
    }
  `,
})
export class NetWorthUpdateScene {
  readonly currency = input.required<SupportedCurrency>();

  protected readonly sample = INTRO_SAMPLE;
  protected readonly totals = introTotals(INTRO_SAMPLE);
}
