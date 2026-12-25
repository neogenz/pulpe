import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  formatAmountNumber,
  INTRO_SAMPLE,
  introTotals,
  type SupportedCurrency,
} from 'pulpe-shared';
import { Amount } from '@ui/amount/amount';

export const INTRO_ICONS: Record<
  (typeof INTRO_SAMPLE)['assets'][number]['labelKey'],
  string
> = {
  'netWorth.intro.sample.checking': 'account_balance',
  'netWorth.intro.sample.savingsAccount': 'savings',
  'netWorth.intro.sample.car': 'directions_car',
};

/**
 * « Pointer déplace l'argent » slide of the « Mon patrimoine » explainer: the savings line of the
 * budget is checked, a line runs from it to the two accounts of « Mon patrimoine », and their
 * balances change together, each with what it loses or gains beside it.
 */
@Component({
  selector: 'pulpe-net-worth-update-scene',
  imports: [MatIconModule, TranslocoPipe, Amount],
  template: `
    <div
      class="s-rise mb-2 flex items-center justify-between gap-2"
      style="--d: 0ms"
    >
      <span
        class="flex min-w-0 items-center gap-1.5 text-title-small text-on-surface-variant"
      >
        <mat-icon class="small-icon shrink-0 text-primary"
          >receipt_long</mat-icon
        >
        <span class="truncate">{{
          'netWorth.intro.sample.budgetMonth' | transloco
        }}</span>
      </span>
      <span
        class="shrink-0 rounded-corner-small bg-primary-container px-2.5 py-1 text-label-medium text-on-primary-container"
        >{{ 'netWorth.intro.example' | transloco }}</span
      >
    </div>
    <div
      class="line flex items-center gap-3 bg-surface-container-lowest px-3.5 py-2.5"
      style="--d: 100ms"
    >
      <span
        class="relative box-border size-6 shrink-0 rounded-md border-2 border-outline"
      >
        <span class="tap" style="--d: 900ms"></span>
        <span
          class="s-pop absolute -inset-0.5 flex items-center justify-center rounded-md bg-primary text-on-primary"
          style="--d: 1050ms"
          ><mat-icon class="small-icon">check</mat-icon></span
        >
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate text-body-large font-semibold">{{
          'netWorth.intro.sample.savings' | transloco
        }}</span>
        <span class="s-swap status text-body-small font-medium">
          <span class="s-out text-on-surface-variant" style="--d: 1050ms">{{
            'budgetLine.uncheckedStatus' | transloco
          }}</span>
          <span class="s-in text-primary" style="--d: 1050ms">{{
            'budgetLine.checkedStatus' | transloco
          }}</span>
        </span>
      </span>
      <span class="text-title-medium font-bold tabular-nums"
        ><pulpe-amount [value]="sample.savingsLine" [currency]="currency()"
      /></span>
    </div>
    <div class="s-rise flex flex-col items-center" style="--d: 200ms">
      <span class="wire stem"></span>
      <span class="max-w-full px-2 py-0.5 text-center">
        <span class="hub-title block text-title-small font-bold">{{
          'pageTitle.netWorth' | transloco
        }}</span>
        <span class="s-swap text-label-small text-on-surface-variant">
          <span class="s-out" style="--d: 2700ms">{{
            'netWorth.intro.sample.balancesBefore' | transloco
          }}</span>
          <span class="s-in" style="--d: 2700ms">{{
            'netWorth.intro.sample.balancesAfter' | transloco
          }}</span>
        </span>
      </span>
      <span class="wire fork"></span>
    </div>
    <div class="s-rise mt-3.5 grid grid-cols-2 gap-3" style="--d: 300ms">
      @for (account of accounts; track account.sign) {
        <div
          class="account flex min-w-0 flex-col items-center bg-surface-container-high px-1.5 pb-3 text-center text-body-medium"
        >
          <span
            class="icon relative -mt-3.5 mb-1.5 flex size-9 items-center justify-center rounded-corner-medium"
            ><mat-icon>{{ account.icon }}</mat-icon
            ><span
              class="sign s-pop absolute -right-2 -bottom-1 flex size-5.5 items-center justify-center rounded-full border-2 border-surface-container-high text-base leading-none font-bold"
              [class]="account.signClass"
              style="--d: 1950ms"
              >{{ account.sign }}</span
            ></span
          >
          <span class="text-body-small text-on-surface-variant">{{
            account.roleKey | transloco
          }}</span>
          <span class="max-w-full font-semibold wrap-anywhere">{{
            account.labelKey | transloco
          }}</span>
          <span
            class="s-flash mt-1 text-title-large font-bold tabular-nums"
            style="--d: 2700ms"
            ><span class="s-swap"
              ><span class="s-out" style="--d: 2700ms"
                ><pulpe-amount
                  [value]="account.before"
                  [currency]="currency()" /></span
              ><span class="s-in" style="--d: 2700ms"
                ><pulpe-amount
                  [value]="account.after"
                  [currency]="currency()" /></span></span
          ></span>
          <!-- No symbol: the balance just above shows it. The −1'000 tag is outlined, not filled grey: a grey fill vanished on the dark theme's card. -->
          <span
            class="delta s-pop mt-1 rounded-full border px-2 text-label-large whitespace-nowrap tabular-nums"
            [class]="account.deltaClass"
            style="--d: 2100ms"
            >{{ account.sign }}{{ amountOnly(sample.savingsLine) }}</span
          >
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      --ease: var(--pulpe-ease-emphasized);
    }
    .small-icon {
      width: 1.125rem;
      height: 1.125rem;
      font-size: 1.125rem;
    }
    .line {
      border: 1.5px solid var(--mat-sys-primary);
      border-radius: var(--pulpe-surface-radius-panel);
      animation:
        rise 420ms var(--ease) var(--d, 0ms) both,
        line-on 300ms ease 1050ms both;
    }
    .tap {
      position: absolute;
      inset: -0.625rem;
      border-radius: 50%;
      background: var(--mat-sys-primary);
      opacity: 0;
      animation: ripple 500ms ease var(--d, 0ms) both;
    }
    /* The stem goes down from the budget line to « Mon patrimoine »; the fork below it splits toward the two accounts. The label sits between them, not on them, so a long caption in any language never hides the line. */
    .wire {
      position: relative;
    }
    .stem {
      width: 2px;
      height: 1rem;
    }
    /* Half the row plus half the 0.75rem gap: the fork lands on the two card centres. */
    .fork {
      width: calc(50% + 0.375rem);
      height: 1.375rem;
    }
    .wire::before,
    .wire::after {
      content: '';
      position: absolute;
      inset: 0;
      border: 0 solid var(--mat-sys-outline-variant);
    }
    .stem::before,
    .stem::after {
      border-left-width: 2px;
    }
    .fork::before,
    .fork::after {
      border-width: 2px 2px 0;
      border-radius: 0.875rem 0.875rem 0 0;
    }
    .wire::after {
      border-color: var(--mat-sys-primary);
    }
    .stem::after {
      animation: connect 260ms ease-out 1300ms both;
    }
    .fork::after {
      animation: branch 420ms ease-in-out 1500ms both;
    }
    .hub-title {
      color: var(--mat-sys-primary);
      animation: hub-on 300ms ease 1300ms both;
    }
    .account {
      border-radius: var(--pulpe-surface-radius-panel);
    }
    .icon {
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      animation: icon-on 300ms ease 1950ms both;
    }
    /* One step at a time: --d is when the element's step starts, the final frame is its own style. */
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
      padding: 0 0.25rem;
      border-radius: 6px;
      animation: flash 900ms ease var(--d, 0ms) both;
    }
    .s-swap {
      display: inline-grid;
      justify-items: center;
    }
    .s-swap.status {
      justify-items: start;
    }
    .s-swap > * {
      grid-area: 1 / 1;
    }
    @keyframes line-on {
      from {
        border-color: var(--mat-sys-outline-variant);
      }
    }
    @keyframes hub-on {
      from {
        color: var(--mat-sys-on-surface-variant);
      }
    }
    @keyframes icon-on {
      from {
        background: var(--mat-sys-surface-container-highest);
        color: var(--mat-sys-on-surface-variant);
      }
    }
    @keyframes connect {
      from {
        clip-path: inset(0 0 100%);
      }
    }
    @keyframes branch {
      from {
        clip-path: inset(0 45% 100%);
      }
      60% {
        clip-path: inset(0 0 80%);
      }
    }
    @keyframes flash {
      30% {
        background: color-mix(in srgb, var(--mat-sys-primary) 22%, transparent);
      }
    }
    @keyframes ripple {
      0% {
        transform: scale(0.5);
      }
      30% {
        opacity: 0.35;
        transform: scale(1);
      }
      100% {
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
    /* Reduced motion shows the final frame: checked, the line drawn, the balances after, the −1'000 and +1'000. */
    @media (prefers-reduced-motion: reduce) {
      :host *,
      :host *::before,
      :host *::after {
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
  protected readonly accounts = [
    {
      icon: INTRO_ICONS[INTRO_SAMPLE.assets[0].labelKey],
      labelKey: INTRO_SAMPLE.assets[0].labelKey,
      roleKey: 'netWorth.account.labelSaving',
      before: INTRO_SAMPLE.assets[0].value,
      after: this.totals.checkingAfter,
      sign: '−',
      signClass: 'bg-on-surface-variant text-surface-container-high',
      deltaClass: 'border-on-surface-variant text-on-surface',
    },
    {
      icon: INTRO_ICONS[INTRO_SAMPLE.assets[1].labelKey],
      labelKey: INTRO_SAMPLE.assets[1].labelKey,
      roleKey: 'netWorth.link.ownLabel',
      before: INTRO_SAMPLE.assets[1].value,
      after: this.totals.savingsAfter,
      sign: '+',
      signClass: 'bg-primary text-on-primary',
      deltaClass:
        'border-transparent bg-primary-container text-on-primary-container',
    },
  ];

  protected amountOnly(value: number): string {
    return formatAmountNumber(value, this.currency());
  }
}
