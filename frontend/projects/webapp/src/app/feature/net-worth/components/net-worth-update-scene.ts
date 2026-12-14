import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';
import { CURRENCY_CONFIG } from '@core/currency';
import { Amount, formatAmountNumber } from '@ui/amount/amount';
import { CarryZone } from './net-worth-carry-zone';
import { INTRO_SAMPLE, introTotals } from './net-worth-intro.model';

/**
 * « Pointer déplace l'argent » slide of the « Mon patrimoine » explainer: the budget and the accounts
 * are two separate places. Checking the savings line takes its amount from the account in « Pris sur »
 * and pays it into the account in « Versée sur », one step at a time.
 */
@Component({
  selector: 'pulpe-net-worth-update-scene',
  imports: [CarryZone, MatIconModule, TranslocoPipe, Amount],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="zone zone-budget s-rise" style="--d: 0ms">
      <div
        class="zone-head mb-2 flex items-center gap-1.5 text-title-small text-on-surface-variant max-[599px]:mb-1.5"
      >
        <mat-icon>receipt_long</mat-icon>
        <span class="min-w-0 flex-1">{{
          'netWorth.intro.sample.budgetMonth' | transloco
        }}</span>
        <span
          class="rounded-corner-small bg-primary-container px-2.5 py-1 text-label-medium text-on-primary-container"
          >{{ 'netWorth.intro.example' | transloco }}</span
        >
      </div>
      <div class="flex items-center gap-2.5 text-body-medium font-medium">
        <span class="box">
          <span class="tap" style="--d: 900ms"></span>
          <span class="tick s-pop" style="--d: 1050ms"
            ><mat-icon>check</mat-icon></span
          >
        </span>
        <span class="min-w-0 flex-1 truncate">{{
          'netWorth.intro.sample.savings' | transloco
        }}</span>
        <span class="tabular-nums"
          ><pulpe-amount [value]="sample.savingsLine" [currency]="currency()"
        /></span>
      </div>
      <div
        class="mt-2 grid grid-cols-2 gap-2 max-[599px]:mt-1.5 max-[599px]:gap-1.5"
      >
        <div class="field lit" style="--d: 1900ms">
          <span class="text-label-small text-on-surface-variant">{{
            'netWorth.account.labelSaving' | transloco
          }}</span>
          <span class="text-body-small font-medium wrap-anywhere">{{
            sample.assets[0].labelKey | transloco
          }}</span>
        </div>
        <div class="field lit" style="--d: 4800ms">
          <span class="text-label-small text-on-surface-variant">{{
            'netWorth.link.ownLabel' | transloco
          }}</span>
          <span class="text-body-small font-medium wrap-anywhere">{{
            sample.assets[1].labelKey | transloco
          }}</span>
        </div>
      </div>
    </div>
    <div class="zone zone-net-worth s-rise" style="--d: 150ms" pulpeCarryZone>
      <div
        class="zone-head mb-2 flex items-center gap-1.5 text-title-small text-on-surface-variant max-[599px]:mb-1.5"
      >
        <mat-icon>account_balance_wallet</mat-icon>
        <span>{{ 'navigation.netWorth' | transloco }}</span>
      </div>
      <div class="account lit carry-from" style="--d: 1900ms">
        <span class="icon row-span-2"
          ><mat-icon>{{ sample.assets[0].icon }}</mat-icon></span
        >
        <span class="min-w-0">{{ sample.assets[0].labelKey | transloco }}</span>
        <span class="s-flash justify-self-end" style="--d: 2500ms"
          ><span class="s-swap tabular-nums"
            ><span class="s-out" style="--d: 2500ms"
              ><pulpe-amount
                [value]="sample.assets[0].value"
                [currency]="currency()" /></span
            ><span class="s-in" style="--d: 2500ms"
              ><pulpe-amount
                [value]="totals.checkingAfter"
                [currency]="currency()" /></span></span
        ></span>
        <span
          class="whitespace-nowrap justify-self-start rounded-full bg-surface-container-high px-2 py-0.5 text-label-medium text-on-surface-variant"
          >{{ 'netWorth.account.defaultBadge' | transloco }}</span
        >
        <span
          class="delta s-pop justify-self-end whitespace-nowrap rounded-full px-1.5 text-label-medium tabular-nums border border-on-surface-variant text-on-surface"
          style="--d: 2200ms"
          >−{{ amountOnly(sample.savingsLine) }}</span
        >
      </div>
      <div class="account lit carry-to" style="--d: 4800ms">
        <span class="icon row-span-2"
          ><mat-icon>{{ sample.assets[1].icon }}</mat-icon></span
        >
        <span class="min-w-0">{{ sample.assets[1].labelKey | transloco }}</span>
        <span class="s-flash justify-self-end" style="--d: 5400ms"
          ><span class="s-swap tabular-nums"
            ><span class="s-out" style="--d: 5400ms"
              ><pulpe-amount
                [value]="sample.assets[1].value"
                [currency]="currency()" /></span
            ><span class="s-in" style="--d: 5400ms"
              ><pulpe-amount
                [value]="totals.savingsAfter"
                [currency]="currency()" /></span></span
        ></span>
        <span></span>
        <span
          class="delta s-pop justify-self-end whitespace-nowrap rounded-full px-1.5 text-label-medium tabular-nums bg-primary-container text-on-primary-container"
          style="--d: 5100ms"
          >+{{ amountOnly(sample.savingsLine) }}</span
        >
      </div>
      <span class="mover tabular-nums" style="--d: 3500ms"
        ><pulpe-amount [value]="sample.savingsLine" [currency]="currency()"
      /></span>
    </div>
  `,
  styles: `
    :host {
      display: block;
      --ease: var(--pulpe-ease-emphasized);
    }
    .zone {
      position: relative;
      border-radius: var(--pulpe-surface-radius-panel);
      padding: 0.625rem 0.75rem 0.75rem;
    }
    .zone-budget {
      border: 1px solid var(--mat-sys-outline-variant);
      background: var(--mat-sys-surface-container-lowest);
    }
    .zone-net-worth {
      margin-top: 0.75rem;
      background: var(--mat-sys-surface-container-highest);
    }
    .zone-head {
      mat-icon {
        width: 1rem;
        height: 1rem;
        font-size: 1rem;
      }
    }
    .zone-budget .zone-head {
      color: var(--mat-sys-primary);
    }
    .field {
      display: flex;
      min-width: 0;
      flex-direction: column;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--mat-sys-corner-small);
      background: var(--mat-sys-surface-container-lowest);
      padding: 0.25rem 0.5rem;
    }
    /* Name and balance share the first line; « Par défaut » and the −1'000 / +1'000 tag the second. */
    .account {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 0.25rem 0.625rem;
      border-radius: var(--mat-sys-corner-medium);
      background: var(--mat-sys-surface-container-lowest);
      padding: 0.5rem 0.625rem;
      font: var(--mat-sys-body-medium);
    }
    .account + .account {
      margin-top: 0.5rem;
    }
    .icon {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: 2rem;
      height: 2rem;
      border-radius: var(--mat-sys-corner-small);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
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
      animation: ripple 500ms ease var(--d, 0ms) both;
    }
    /* One step at a time, slower than the other slides: --d is when the element's step starts, the final frame is its own style. */
    .s-rise {
      animation: rise 420ms var(--ease) var(--d, 0ms) both;
    }
    .s-pop {
      animation: pop 420ms var(--ease) var(--d, 0ms) both;
    }
    .s-in {
      animation: fade 300ms ease var(--d, 0ms) both;
    }
    .s-out {
      animation: fade-out 300ms ease var(--d, 0ms) forwards;
    }
    .s-flash {
      display: inline-block;
      margin: 0 -0.25rem;
      padding: 0 0.25rem;
      border-radius: 6px;
      animation: flash 900ms ease var(--d, 0ms) both;
    }
    .s-swap {
      display: inline-grid;
      justify-items: end;
    }
    .s-swap > * {
      grid-area: 1 / 1;
    }
    /* Lights the field and the account it names together, then fades: the final frame has no highlight. */
    .lit {
      animation: lit 1700ms ease var(--d, 0ms) both;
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
      animation: carry 1300ms var(--ease) var(--d, 0ms) both;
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
    @keyframes lit {
      0%,
      100% {
        box-shadow: inset 0 0 0 0 transparent;
      }
      15%,
      80% {
        box-shadow: inset 0 0 0 2px var(--mat-sys-primary);
        background-color: color-mix(
          in srgb,
          var(--mat-sys-primary) 12%,
          var(--mat-sys-surface-container-lowest)
        );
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
    /* Phones: tighter, so the taller slide still fits above the buttons without shrinking much. */
    @media (max-width: 599px) {
      .zone {
        padding: 0.5rem 0.625rem 0.625rem;
      }
      .zone-net-worth {
        margin-top: 0.5rem;
      }
      .field {
        padding: 0.125rem 0.5rem;
      }
      .account {
        column-gap: 0.5rem;
        padding: 0.5rem;
      }
      .account + .account {
        margin-top: 0.375rem;
      }
      .icon {
        width: 1.75rem;
        height: 1.75rem;
      }
    }
    /* Reduced motion shows the final frame: no animation at all, the old amounts and the chip stay hidden, the -1'000 and +1'000 stay. */
    @media (prefers-reduced-motion: reduce) {
      .s-rise,
      .s-pop,
      .s-in,
      .s-out,
      .s-flash,
      .tap,
      .lit,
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

  /**
   * The −1'000 / +1'000 tags carry no symbol: the balance beside them already shows it.
   * The −1'000 tag is outlined, not filled grey: a grey fill vanished on the dark theme's near-black tile.
   */
  protected amountOnly(value: number): string {
    return formatAmountNumber(
      value,
      CURRENCY_CONFIG[this.currency()].numberLocale,
    );
  }

  protected readonly sample = INTRO_SAMPLE;
  protected readonly totals = introTotals(INTRO_SAMPLE);
}
