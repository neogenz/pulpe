import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { UserSettingsStore } from '@core/user-settings';
import { GUIDE_SAMPLE, guideFigures } from './reconcile-guide.model';
import { formatAmountNumber } from '@ui/amount/amount';
import { CURRENCY_METADATA } from 'pulpe-shared';

/** What every scene drawing shares: the figures, formatted like the board (bare numbers). */
abstract class GuideScene {
  readonly #settings = inject(UserSettingsStore);
  protected readonly sample = GUIDE_SAMPLE;
  protected readonly figures = guideFigures(GUIDE_SAMPLE);

  protected money(value: number): string {
    const { numberLocale } = CURRENCY_METADATA[this.#settings.currency()];
    return formatAmountNumber(value, numberLocale);
  }
}

/** Delays are `--i` beats; the final frame of every element is its own style, so reduced motion only drops the animations. */
const SCENE_STYLES = `
    :host {
      display: flex;
      flex-direction: column;
    }
    .pair {
      display: flex;
      align-items: stretch;
      gap: 0.5rem;
    }
    .card {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: var(--pulpe-surface-radius-panel);
      background: var(--mat-sys-surface-container-lowest);
    }
    .bank-head,
    .pulpe-head {
      display: flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.5rem 0.75rem;
      font: var(--mat-sys-label-large);
      font-weight: 700;
    }
    .bank-head {
      background: var(--mat-sys-surface-container-highest);
      color: var(--mat-sys-on-surface);
    }
    .pulpe-head {
      border-bottom: 1px solid var(--mat-sys-outline-variant);
      color: var(--mat-sys-primary);
    }
    mat-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }
    .card-body {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0.75rem;
    }
    .logo {
      width: 0.875rem;
      height: 0.875rem;
      border-radius: 0.25rem;
      background: var(--mat-sys-primary);
    }
    .caption {
      font: var(--mat-sys-body-small);
      color: var(--mat-sys-on-surface-variant);
    }
    .figure {
      font-family: var(--mat-sys-headline-small-font);
      font-size: var(--mat-sys-title-large-size);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .sign {
      align-self: center;
      display: grid;
      flex-shrink: 0;
    }
    .sign > * {
      grid-area: 1 / 1;
    }
    .sign span {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 2.125rem;
      height: 2.125rem;
      border-radius: 50%;
      font-weight: 700;
      font-size: 1.25rem;
    }
    .eq {
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
    }
    .matched {
      align-self: center;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: 1rem;
      padding: 0.5rem 1rem 0.5rem 0.5rem;
      border-radius: var(--mat-sys-corner-full);
      background: color-mix(in srgb, var(--mat-sys-primary) 12%, transparent);
      color: var(--mat-sys-primary);
      font: var(--mat-sys-label-large);
    }
    .matched-mark {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 1.75rem;
      height: 1.75rem;
      border-radius: 50%;
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
    }
    .rise {
      animation: rise 420ms var(--pulpe-ease-emphasized) calc(var(--i, 0) * var(--beat)) both;
    }
    .pop {
      animation: pop 420ms var(--pulpe-ease-emphasized) calc(var(--i, 0) * var(--beat)) both;
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(0.5rem);
      }
    }
    @keyframes pop {
      0% {
        opacity: 0;
        transform: scale(0.4);
      }
      60% {
        opacity: 1;
        transform: scale(1.15);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      * {
        animation: none !important;
      }
      .out {
        opacity: 0;
      }
    }
`;

/** Rows checked off and amounts that change: the gap and card scenes. */
const MOVE_STYLES = `
    .ne {
      background: var(--pulpe-amber-container);
      color: var(--pulpe-amber-on-container);
    }
    .line {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--mat-sys-outline-variant);
      font: var(--mat-sys-body-small);
      font-size: 0.8125rem;
    }
    .label {
      display: flex;
      flex: 1;
      min-width: 0;
      align-items: center;
      gap: 0.25rem;
    }
    .label mat-icon {
      color: var(--mat-sys-on-surface-variant);
    }
    .amt,
    .owe {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      margin-top: 0.375rem;
      padding: 0.125rem 0.5rem;
      border-radius: var(--mat-sys-corner-full);
      font: var(--mat-sys-label-medium);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .amt {
      background: var(--mat-sys-surface-container-high);
    }
    .owe {
      background: var(--pulpe-amber-container);
      color: var(--pulpe-amber-on-container);
    }
    .amt mat-icon {
      width: 0.875rem;
      height: 0.875rem;
      font-size: 0.875rem;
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
    }
    .swap {
      display: inline-grid;
      justify-items: start;
    }
    .swap > * {
      grid-area: 1 / 1;
    }
    .flash {
      display: inline-block;
      margin: 0 -0.25rem;
      padding: 0 0.25rem;
      border-radius: 6px;
    }
    .in {
      animation: fadein 300ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    .out {
      animation: fadeout 300ms ease calc(var(--i, 0) * var(--beat)) forwards;
    }
    .flash {
      animation: flash 900ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    @keyframes fadein {
      from {
        opacity: 0;
      }
    }
    @keyframes fadeout {
      to {
        opacity: 0;
      }
    }
    @keyframes flash {
      0% {
        background: transparent;
      }
      30% {
        background: color-mix(in srgb, var(--mat-sys-primary) 22%, transparent);
      }
      100% {
        background: transparent;
      }
    }
`;

/** The tap ripple on a checkbox: the gap scene only. */
const TAP_STYLES = `
    .tap {
      position: absolute;
      inset: -0.625rem;
      border-radius: 50%;
      background: var(--mat-sys-primary);
      opacity: 0;
    }
    .tap {
      animation: ripple 500ms ease calc(var(--i, 0) * var(--beat)) both;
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
`;

@Component({
  selector: 'pulpe-guide-same-scene',
  imports: [MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pair">
      <div class="card rise">
        <div class="bank-head">
          <mat-icon>account_balance</mat-icon>
          <span>{{
            'currentMonth.reconcile.guide.sample.bank' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.onAccounts' | transloco
          }}</span>
          <span class="figure">{{ money(sample.start) }}</span>
        </div>
      </div>
      <div class="sign">
        <span class="eq pop" style="--i: 2">=</span>
      </div>
      <div class="card rise" style="--i: 1">
        <div class="pulpe-head">
          <span class="logo"></span>
          <span>{{
            'currentMonth.reconcile.guide.sample.pulpe' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.checked' | transloco
          }}</span>
          <span class="figure">{{ money(sample.start) }}</span>
        </div>
      </div>
    </div>
    <div class="matched rise" style="--i: 3">
      <span class="matched-mark"><mat-icon>check</mat-icon></span>
      <span>{{
        'currentMonth.reconcile.guide.sample.matched' | transloco
      }}</span>
    </div>
  `,
  styles: SCENE_STYLES,
})
export class GuideSameScene extends GuideScene {}

@Component({
  selector: 'pulpe-guide-gap-scene',
  imports: [MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pair">
      <div class="card rise">
        <div class="bank-head">
          <mat-icon>account_balance</mat-icon>
          <span>{{
            'currentMonth.reconcile.guide.sample.bank' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.onAccounts' | transloco
          }}</span>
          <span class="figure">{{ money(figures.afterEssence) }}</span>
        </div>
      </div>
      <div class="sign">
        <span class="pop" style="--i: 2"
          ><span class="ne out" style="--i: 8">≠</span></span
        >
        <span class="eq pop" style="--i: 8">=</span>
      </div>
      <div class="card rise" style="--i: 1">
        <div class="pulpe-head">
          <span class="logo"></span>
          <span>{{
            'currentMonth.reconcile.guide.sample.pulpe' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.checked' | transloco
          }}</span>
          <span class="figure">
            <span class="flash" style="--i: 7"
              ><span class="swap"
                ><span class="out" style="--i: 7">{{
                  money(sample.start)
                }}</span
                ><span class="in" style="--i: 7">{{
                  money(figures.afterEssence)
                }}</span></span
              ></span
            >
          </span>
          <div class="rise" style="--i: 3">
            <div class="line">
              <span class="box"
                ><span class="tap" style="--i: 5"></span
                ><span class="tick pop" style="--i: 6"
                  ><mat-icon>check</mat-icon></span
                ></span
              >
              <span class="label">{{
                'currentMonth.reconcile.guide.sample.essence' | transloco
              }}</span>
            </div>
            <span class="amt">{{ money(sample.essence) }}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="matched rise" style="--i: 9">
      <span class="matched-mark"><mat-icon>check</mat-icon></span>
      <span>{{
        'currentMonth.reconcile.guide.sample.matched' | transloco
      }}</span>
    </div>
  `,
  styles: [SCENE_STYLES, MOVE_STYLES, TAP_STYLES],
})
export class GuideGapScene extends GuideScene {}

@Component({
  selector: 'pulpe-guide-card-scene',
  imports: [MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pair">
      <div class="card rise">
        <div class="bank-head">
          <mat-icon>account_balance</mat-icon>
          <span>{{
            'currentMonth.reconcile.guide.sample.bank' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.onAccounts' | transloco
          }}</span>
          <span class="figure">
            <span class="flash" style="--i: 6"
              ><span class="swap"
                ><span class="out" style="--i: 6">{{
                  money(figures.afterEssence)
                }}</span
                ><span class="in" style="--i: 6">{{
                  money(figures.afterRestaurant)
                }}</span></span
              ></span
            >
          </span>
          <div class="rise" style="--i: 4">
            <div class="line">
              <span class="label"
                ><mat-icon>credit_card</mat-icon
                ><span>{{
                  'currentMonth.reconcile.guide.sample.card' | transloco
                }}</span></span
              >
            </div>
            <span class="owe rise" style="--i: 5">{{
              'currentMonth.reconcile.guide.sample.owe'
                | transloco: { amount: money(sample.restaurant) }
            }}</span>
            <!-- Ties the card's debt to the restaurant checked on the Pulpe side. -->
            <span class="caption rise mt-1 block" style="--i: 5">{{
              'currentMonth.reconcile.guide.sample.notYetOut' | transloco
            }}</span>
          </div>
        </div>
      </div>
      <div class="sign">
        <span class="pop" style="--i: 2"
          ><span class="ne out" style="--i: 7">≠</span></span
        >
        <span class="eq pop" style="--i: 7">=</span>
      </div>
      <div class="card rise" style="--i: 1">
        <div class="pulpe-head">
          <span class="logo"></span>
          <span>{{
            'currentMonth.reconcile.guide.sample.pulpe' | transloco
          }}</span>
        </div>
        <div class="card-body">
          <span class="caption">{{
            'currentMonth.reconcile.guide.sample.checked' | transloco
          }}</span>
          <span class="figure">{{ money(figures.afterRestaurant) }}</span>
          <div class="rise" style="--i: 2">
            <div class="line">
              <span class="box"
                ><span class="tick"><mat-icon>check</mat-icon></span></span
              >
              <span class="label">{{
                'currentMonth.reconcile.guide.sample.restaurant' | transloco
              }}</span>
            </div>
            <span class="amt"
              ><mat-icon>credit_card</mat-icon
              >{{ money(sample.restaurant) }}</span
            >
          </div>
        </div>
      </div>
    </div>
    <div class="matched rise" style="--i: 8">
      <span class="matched-mark"><mat-icon>check</mat-icon></span>
      <span>{{
        'currentMonth.reconcile.guide.sample.matched' | transloco
      }}</span>
    </div>
  `,
  styles: [SCENE_STYLES, MOVE_STYLES],
})
export class GuideCardScene extends GuideScene {}
