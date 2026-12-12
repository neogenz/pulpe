import { formatNumber } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { AnalyticsService } from '@core/analytics';
import { AppCurrencyPipe, CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { StepGuide } from '@ui/step-guide';
import { CarryZone } from './net-worth-carry-zone';
import {
  INTRO_SAMPLE,
  INTRO_STEPS,
  introTotals,
  primaryAction,
  type IntroSource,
} from './net-worth-intro.model';

export interface NetWorthIntroDialogData {
  source: IntroSource;
  isEmpty: boolean;
}

/** `'add'`: open the creation form next. Anything else: just closed. */
export type NetWorthIntroResult = 'add' | 'close' | undefined;

/**
 * « Mon patrimoine » explainer: three steps, each an animated example card above a title
 * and a short text. The view shows the model and adds nothing up.
 */
@Component({
  selector: 'pulpe-net-worth-intro-dialog',
  imports: [
    StepGuide,
    CarryZone,
    MatIconModule,
    TranslocoPipe,
    AppCurrencyPipe,
  ],
  host: { 'data-testid': 'net-worth-intro-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pulpe-step-guide
      [(step)]="step"
      [count]="steps.length"
      [primaryLabel]="'netWorth.intro.actions.' + action() | transloco"
      [skipLabel]="
        action() === 'next' ? ('netWorth.intro.later' | transloco) : null
      "
      [description]="
        'netWorth.intro.steps.' + stepName() + '.scene'
          | transloco: sceneParams()
      "
      testIdPrefix="net-worth-intro"
      [focusPrimary]="true"
      (completed)="onCompleted()"
      (skipped)="close(undefined)"
    >
      <ng-template #scene let-index>
        @switch (steps[index]) {
          @case ('overview') {
            <div class="flex items-center justify-between gap-2">
              <span class="text-label-large text-on-surface-variant">{{
                'netWorth.intro.sample.everything' | transloco
              }}</span>
              <span class="example">{{
                'netWorth.intro.example' | transloco
              }}</span>
            </div>
            <p
              class="fade-in late m-0 mt-1 text-headline-medium font-extrabold tabular-nums"
            >
              {{ totals.gross | appCurrency: currency() : '1.0-0' }}
            </p>
            <div class="mt-3 grid grid-cols-1 gap-2">
              @for (
                line of sample.assets;
                track line.labelKey;
                let i = $index
              ) {
                <div class="tile converge" [style.--i]="i">
                  <span class="icon"
                    ><mat-icon>{{ line.icon }}</mat-icon></span
                  >
                  <span class="min-w-0 flex-1 truncate">{{
                    line.labelKey | transloco
                  }}</span>
                  <span class="tabular-nums">{{
                    line.value | appCurrency: currency() : '1.0-0'
                  }}</span>
                </div>
              }
            </div>
          }
          @case ('netWorth') {
            <div class="flex justify-end">
              <span class="example">{{
                'netWorth.intro.example' | transloco
              }}</span>
            </div>
            <div class="row rise">
              <span class="dot dot-own"></span>
              <span class="flex-1">{{ 'netWorth.gross' | transloco }}</span>
              <span class="tabular-nums">{{
                totals.gross | appCurrency: currency() : '1.0-0'
              }}</span>
            </div>
            <div class="row rise" style="--i: 1">
              <span class="dot dot-owe"></span>
              <span class="flex-1">
                {{ 'netWorth.debts' | transloco }}
                <span class="text-on-surface-variant"
                  >· {{ 'netWorth.intro.sample.loan' | transloco }}</span
                >
              </span>
              <span class="amber tabular-nums"
                >−{{ sample.debt | appCurrency: currency() : '1.0-0' }}</span
              >
            </div>
            <div class="bar">
              <span class="bar-debt" [style.width.%]="debtShare"></span>
            </div>
            <div class="net pop">
              <p class="m-0 text-title-small">
                {{ 'netWorth.heroTitle' | transloco }}
              </p>
              <p
                class="m-0 mt-1 text-headline-medium font-extrabold tabular-nums"
              >
                {{ totals.net | appCurrency: currency() : '1.0-0' }}
              </p>
            </div>
          }
          @case ('update') {
            <div class="flex items-center justify-between gap-2">
              <span class="text-label-large text-on-surface-variant">{{
                'netWorth.intro.sample.budget' | transloco
              }}</span>
              <span class="example">{{
                'netWorth.intro.example' | transloco
              }}</span>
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
                <span
                  class="flex min-w-0 flex-1 flex-wrap items-center gap-x-2"
                >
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
          }
        }
      </ng-template>
      <ng-template #title let-index>
        {{ 'netWorth.intro.steps.' + steps[index] + '.title' | transloco }}
      </ng-template>
      <ng-template #body let-index>
        {{ 'netWorth.intro.steps.' + steps[index] + '.body' | transloco }}
      </ng-template>
    </pulpe-step-guide>
  `,
  styles: `
    :host {
      display: block;
      /* Flat: the dialog already floats, so the card sets itself apart by tone, not by a shadow */
      --step-guide-scene-background: var(--mat-sys-surface-container-lowest);
      --step-guide-scene-border: var(--mat-sys-outline-variant);
    }
    :host-context(.full-screen-dialog) {
      height: 100%;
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
    .row {
      display: flex;
      align-items: center;
      gap: 0.625rem;
      padding: 0.5rem 0;
    }
    .dot {
      width: 0.625rem;
      height: 0.625rem;
      border-radius: 50%;
    }
    .dot-own {
      background: var(--mat-sys-primary);
    }
    .dot-owe {
      background: var(--pulpe-amber);
    }
    .amber {
      color: var(--pulpe-amber);
    }
    .bar {
      position: relative;
      overflow: hidden;
      height: 0.75rem;
      margin: 0.625rem 0 1rem;
      border-radius: var(--mat-sys-corner-full);
      background: var(--mat-sys-primary);
    }
    .bar-debt {
      position: absolute;
      inset-block: 0;
      right: 0;
      background: var(--pulpe-amber);
      transform-origin: right center;
      animation: grow 0.8s var(--ease) 0.5s both;
    }
    .net {
      border-radius: var(--pulpe-surface-radius-card);
      background: var(--mat-sys-primary);
      color: var(--mat-sys-on-primary);
      padding: 1rem;
      text-align: center;
    }
    /* Motion: one keyframe per gesture, delays in steps of 0.15s through --i. */
    :host {
      --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .converge {
      animation: converge 0.7s var(--ease) calc(0.1s + var(--i) * 0.15s) both;
    }
    .converge:nth-child(even) {
      --dx: 3rem;
      --tilt: 7deg;
    }
    .converge:nth-child(odd) {
      --dx: -3rem;
      --tilt: -8deg;
    }
    .converge:nth-child(-n + 2) {
      --dy: -3.5rem;
    }
    .converge:nth-child(n + 3) {
      --dy: 3.5rem;
    }
    .rise {
      animation: rise 0.55s var(--ease) calc(var(--i, 0) * 0.2s) both;
    }
    .fade-in {
      animation: fade 0.4s ease both;
    }
    .late {
      animation-delay: 0.9s;
    }
    .pop {
      animation: pop 0.6s var(--ease) 1s both;
    }
    /* Slide 3: delays are --i beats of the shared guide frame, the final frame is the element's own style. */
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
    @keyframes converge {
      from {
        opacity: 0;
        transform: translate(var(--dx), var(--dy)) rotate(var(--tilt));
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
    @keyframes grow {
      from {
        transform: scaleX(0);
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
    @media (prefers-reduced-motion: reduce) {
      .converge,
      .rise,
      .fade-in,
      .pop,
      .bar-debt {
        animation: fade 0.2s ease both;
      }
      .late {
        animation-delay: 0s;
      }
      /* Slide 3 shows its final frame: no animation at all, the old amounts and the chip stay hidden. */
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
export class NetWorthIntroDialog {
  readonly #dialogRef =
    inject<MatDialogRef<NetWorthIntroDialog, NetWorthIntroResult>>(
      MatDialogRef,
    );
  readonly #data = inject<NetWorthIntroDialogData>(MAT_DIALOG_DATA);
  readonly #analytics = inject(AnalyticsService);
  readonly #settings = inject(UserSettingsStore);

  protected readonly steps = INTRO_STEPS;
  protected readonly sample = INTRO_SAMPLE;
  protected readonly totals = introTotals(INTRO_SAMPLE);
  protected readonly debtShare = (INTRO_SAMPLE.debt / this.totals.gross) * 100;
  protected readonly currency = this.#settings.currency;

  /** Screen readers get the step's example as one sentence, with the ISO code they pronounce best. */
  protected readonly sceneParams = computed(() => {
    const currency = this.currency();
    const { numberLocale } = CURRENCY_CONFIG[currency];
    const money = (value: number) =>
      `${formatNumber(value, numberLocale, '1.0-0')} ${currency}`;
    const [checking, savings, car] = INTRO_SAMPLE.assets;
    return {
      checking: money(checking.value),
      savings: money(savings.value),
      car: money(car.value),
      gross: money(this.totals.gross),
      debt: money(INTRO_SAMPLE.debt),
      net: money(this.totals.net),
      line: money(INTRO_SAMPLE.savingsLine),
      checkingAfter: money(this.totals.checkingAfter),
      savingsAfter: money(this.totals.savingsAfter),
    };
  });

  protected readonly step = signal(0);
  protected readonly stepName = computed(() => INTRO_STEPS[this.step()]);
  protected readonly action = computed(() =>
    primaryAction(this.step(), this.#data.isEmpty),
  );

  constructor() {
    const source = this.#data.source;
    this.#analytics.captureEvent(ANALYTICS_EVENTS.NET_WORTH_INTRO_VIEWED, {
      source,
    });
    // afterClosed covers every way out (button, Escape, backdrop): exactly one end event.
    this.#dialogRef.afterClosed().subscribe((result) => {
      if (result === 'add' || result === 'close') {
        this.#analytics.captureEvent(
          ANALYTICS_EVENTS.NET_WORTH_INTRO_COMPLETED,
          {
            source,
            action: result === 'add' ? 'add_asset' : 'close',
          },
        );
      } else {
        this.#analytics.captureEvent(ANALYTICS_EVENTS.NET_WORTH_INTRO_SKIPPED, {
          source,
          step: this.step(),
        });
      }
    });
  }

  protected onCompleted(): void {
    this.close(this.action() === 'add' ? 'add' : 'close');
  }

  protected close(result: NetWorthIntroResult): void {
    this.#dialogRef.close(result);
  }
}
