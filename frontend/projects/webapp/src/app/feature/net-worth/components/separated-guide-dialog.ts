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
import { take } from 'rxjs';
import { AnalyticsService } from '@core/analytics';
import { CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { StepGuide } from '@ui/step-guide';
import {
  guideAction,
  SEPARATED_GUIDE_SAMPLE,
  SEPARATED_GUIDE_SCENES,
  separatedGuideFigures,
  type SeparatedGuideSource,
} from './separated-guide.model';

export interface SeparatedGuideDialogData {
  source: SeparatedGuideSource;
}

/** `'completed'`: « Compris » on the last scene. Anything else (« Passer », Escape, backdrop): `undefined`. */
export type SeparatedGuideResult = 'completed' | undefined;

/**
 * The « Séparé du budget » guide: three scenes, each an animated example above a title and one
 * sentence. It opens over the account form and saves nothing.
 */
@Component({
  selector: 'pulpe-separated-guide-dialog',
  imports: [StepGuide, MatIconModule, TranslocoPipe],
  host: { 'data-testid': 'separated-guide-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pulpe-step-guide
      [(step)]="step"
      [count]="scenes.length"
      [primaryLabel]="
        'netWorth.separatedGuide.' + (action() === 'next' ? 'next' : 'done')
          | transloco
      "
      [skipLabel]="'netWorth.separatedGuide.skip' | transloco"
      [description]="
        'netWorth.separatedGuide.scenes.' + sceneName() + '.example'
          | transloco: sceneParams()
      "
      testIdPrefix="separated-guide"
      [focusPrimary]="true"
      (completed)="close('completed')"
      (skipped)="close(undefined)"
    >
      <ng-template #scene let-index>
        <div class="scene-stack">
          @switch (scenes[index]) {
            @case ('separate') {
              <div class="card">
                <span class="label">{{
                  'dashboard.availableToSpend' | transloco
                }}</span>
                <span class="figure">{{ format(sample.available) }}</span>
              </div>
              <div class="card account rise" style="--i: 1">
                <span class="label">
                  {{ 'netWorth.separatedGuide.sample.account' | transloco }}
                  <span
                    class="rounded-full bg-surface-container-high px-2 py-0.5 text-label-medium text-on-surface-variant"
                    data-testid="separated-guide-badge"
                    >{{ 'budget.separatedAccount.badge' | transloco }}</span
                  >
                </span>
                <span class="figure">{{ format(sample.account) }}</span>
              </div>
            }
            @case ('spend') {
              <div class="card">
                <span class="label">{{
                  'dashboard.availableToSpend' | transloco
                }}</span>
                <span class="figure">{{ format(sample.available) }}</span>
                <span class="still rise" style="--i: 6">{{
                  'movementEffect.available.same' | transloco
                }}</span>
              </div>
              <div class="card account">
                <span class="label">
                  {{ 'netWorth.separatedGuide.sample.account' | transloco }}
                  <span
                    class="rounded-full bg-surface-container-high px-2 py-0.5 text-label-medium text-on-surface-variant"
                    data-testid="separated-guide-badge"
                    >{{ 'budget.separatedAccount.badge' | transloco }}</span
                  >
                </span>
                <span class="figure">
                  <span class="flash" style="--i: 4"
                    ><span class="swap"
                      ><span class="out" style="--i: 4">{{
                        format(sample.account)
                      }}</span
                      ><span class="in" style="--i: 4">{{
                        format(figures.accountAfterRent)
                      }}</span></span
                    ></span
                  >
                </span>
                <div class="rent rise" style="--i: 2">
                  <span class="flex min-w-0 flex-1 items-center gap-1"
                    ><mat-icon>home</mat-icon
                    >{{
                      'netWorth.separatedGuide.sample.rent' | transloco
                    }}</span
                  >
                  <span class="tabular-nums">−{{ format(sample.rent) }}</span>
                </div>
              </div>
            }
            @case ('share') {
              <div class="card">
                <span class="label">{{
                  'dashboard.availableToSpend' | transloco
                }}</span>
                <span class="figure">
                  <span class="flash" style="--i: 3"
                    ><span class="swap"
                      ><span class="out" style="--i: 3">{{
                        format(sample.available)
                      }}</span
                      ><span class="in" style="--i: 3">{{
                        format(figures.availableAfterShare)
                      }}</span></span
                    ></span
                  >
                </span>
              </div>
              <div class="flow rise" style="--i: 1">
                <span class="pill"
                  >{{ 'netWorth.separatedGuide.sample.share' | transloco }}
                  {{ format(sample.share)
                  }}<mat-icon>arrow_downward</mat-icon></span
                >
              </div>
              <div class="card account">
                <span class="label">
                  {{ 'netWorth.separatedGuide.sample.account' | transloco }}
                  <span
                    class="rounded-full bg-surface-container-high px-2 py-0.5 text-label-medium text-on-surface-variant"
                    data-testid="separated-guide-badge"
                    >{{ 'budget.separatedAccount.badge' | transloco }}</span
                  >
                </span>
                <span class="figure">
                  <span class="flash" style="--i: 5"
                    ><span class="swap"
                      ><span class="out" style="--i: 5">{{
                        format(figures.accountAfterRent)
                      }}</span
                      ><span class="in" style="--i: 5">{{
                        format(figures.accountAfterShare)
                      }}</span></span
                    ></span
                  >
                </span>
              </div>
            }
          }
        </div>
      </ng-template>
      <ng-template #title let-index>
        {{
          'netWorth.separatedGuide.scenes.' + scenes[index] + '.title'
            | transloco
        }}
      </ng-template>
      <ng-template #body let-index>
        {{
          'netWorth.separatedGuide.scenes.' + scenes[index] + '.body'
            | transloco: sceneParams()
        }}
      </ng-template>
    </pulpe-step-guide>
  `,
  styles: `
    :host {
      display: block;
      --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
      --step-guide-scene-background: var(--mat-sys-surface-container-lowest);
      --step-guide-scene-border: var(--mat-sys-outline-variant);
    }
    :host-context(.full-screen-dialog) {
      height: 100%;
    }
    .scene-stack {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      border-radius: var(--mat-sys-corner-medium);
      background: var(--mat-sys-surface-container);
      padding: 0.75rem;
    }
    .label {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      font: var(--mat-sys-label-large);
      color: var(--mat-sys-on-surface-variant);
    }
    .figure {
      font: var(--mat-sys-headline-medium);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    .still {
      font: var(--mat-sys-body-medium);
      color: var(--mat-sys-primary);
    }
    .flow {
      display: flex;
      justify-content: center;
    }
    .pill {
      border-radius: var(--mat-sys-corner-full);
      background: var(--mat-sys-primary-container);
      color: var(--mat-sys-on-primary-container);
      font: var(--mat-sys-label-large);
      font-variant-numeric: tabular-nums;
      padding: 0.375rem 0.875rem;
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
    }
    mat-icon {
      width: 1rem;
      height: 1rem;
      font-size: 1rem;
    }
    .rent {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.5rem;
      padding-top: 0.5rem;
      border-top: 1px solid var(--mat-sys-outline-variant);
      font: var(--mat-sys-body-medium);
    }
    .rent mat-icon {
      color: var(--mat-sys-on-surface-variant);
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
      animation: flash 900ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    /* Delays are --i beats of the shared guide frame; the final frame is the element's own style. */
    .rise {
      animation: rise 420ms var(--ease) calc(var(--i, 0) * var(--beat)) both;
    }
    .in {
      animation: fade-in 300ms ease calc(var(--i, 0) * var(--beat)) both;
    }
    .out {
      animation: fade-out 300ms ease calc(var(--i, 0) * var(--beat)) forwards;
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(0.5rem);
      }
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
      .rise,
      .in,
      .out,
      .flash {
        animation: none;
      }
      .out {
        opacity: 0;
      }
    }
  `,
})
export class SeparatedGuideDialog {
  readonly #dialogRef =
    inject<MatDialogRef<SeparatedGuideDialog, SeparatedGuideResult>>(
      MatDialogRef,
    );
  readonly #data = inject<SeparatedGuideDialogData>(MAT_DIALOG_DATA);
  readonly #analytics = inject(AnalyticsService);
  readonly #currency = inject(UserSettingsStore).currency;

  protected readonly scenes = SEPARATED_GUIDE_SCENES;
  protected readonly sample = SEPARATED_GUIDE_SAMPLE;
  protected readonly figures = separatedGuideFigures(SEPARATED_GUIDE_SAMPLE);

  protected readonly step = signal(0);
  protected readonly sceneName = computed(
    () => SEPARATED_GUIDE_SCENES[this.step()],
  );
  protected readonly action = computed(() => guideAction(this.step()));

  /** The sample is not the user's money: whole numbers in the currency's format, never masked. */
  protected format(value: number): string {
    return formatNumber(
      value,
      CURRENCY_CONFIG[this.#currency()].numberLocale,
      '1.0-0',
    );
  }

  protected readonly sceneParams = computed(() => {
    const { available, account, rent, share } = this.sample;
    const { accountAfterRent, availableAfterShare, accountAfterShare } =
      this.figures;
    return {
      available: this.format(available),
      account: this.format(account),
      rent: this.format(rent),
      share: this.format(share),
      from: this.format(account),
      to: this.format(accountAfterRent),
      availableFrom: this.format(available),
      availableTo: this.format(availableAfterShare),
      accountFrom: this.format(accountAfterRent),
      accountTo: this.format(accountAfterShare),
    };
  });

  constructor() {
    const { source } = this.#data;
    this.#analytics.captureEvent(
      ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_VIEWED,
      { source },
    );
    // afterClosed covers every way out (button, Escape, backdrop): exactly one end event.
    this.#dialogRef
      .afterClosed()
      .pipe(take(1))
      .subscribe((result) =>
        this.#analytics.captureEvent(
          result === 'completed'
            ? ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_COMPLETED
            : ANALYTICS_EVENTS.SEPARATED_ACCOUNT_GUIDE_SKIPPED,
          { source },
        ),
      );
  }

  protected close(result: SeparatedGuideResult): void {
    this.#dialogRef.close(result);
  }
}
