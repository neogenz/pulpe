import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  type OnInit,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { PostHogService } from '@core/analytics/posthog';
import { CURRENCY_CONFIG } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { formatAmountNumber } from '@ui/amount/amount';
import { StepGuide } from '@ui/step-guide';
import {
  GUIDE_SAMPLE,
  GUIDE_SCENES,
  guideAction,
  guideFigures,
  type GuideOutcome,
  type GuideSource,
} from './reconcile-guide.model';
import {
  GuideCardScene,
  GuideGapScene,
  GuideSameScene,
} from './reconcile-guide-scenes';

/**
 * The three-scene guide of « Comparer avec mes comptes », a page inside the comparison dialog.
 * Each scene is an animated drawing (decorative) above a title and one sentence (read aloud).
 */
@Component({
  selector: 'pulpe-reconcile-guide',
  imports: [
    StepGuide,
    TranslocoPipe,
    GuideSameScene,
    GuideGapScene,
    GuideCardScene,
  ],
  host: { 'data-testid': 'reconcile-guide' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <pulpe-step-guide
      [(step)]="step"
      [count]="scenes.length"
      [primaryLabel]="'currentMonth.reconcile.guide.' + action() | transloco"
      [skipLabel]="'currentMonth.reconcile.guide.skip' | transloco"
      [description]="
        'currentMonth.reconcile.guide.scenes.' + scenes[step()] + '.example'
          | transloco: sceneParams()
      "
      testIdPrefix="reconcile-guide"
      [focusTitle]="true"
      (completed)="finish('completed')"
      (skipped)="finish('skipped')"
    >
      <ng-template #scene let-index>
        @switch (scenes[index]) {
          @case ('same') {
            <pulpe-guide-same-scene />
          }
          @case ('gap') {
            <pulpe-guide-gap-scene />
          }
          @case ('card') {
            <pulpe-guide-card-scene />
          }
        }
      </ng-template>
      <ng-template #title let-index>
        {{
          'currentMonth.reconcile.guide.scenes.' + scenes[index] + '.title'
            | transloco
        }}
      </ng-template>
      <ng-template #body let-index>
        {{
          'currentMonth.reconcile.guide.scenes.' + scenes[index] + '.body'
            | transloco
        }}
      </ng-template>
    </pulpe-step-guide>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
    }
    pulpe-step-guide {
      flex: 1;
    }
    :host-context(.full-screen-dialog) {
      height: 100%;
    }
  `,
})
export class ReconcileGuide implements OnInit {
  readonly source = input.required<GuideSource>();
  readonly finished = output<GuideOutcome>();

  readonly #postHog = inject(PostHogService);
  readonly #currency = inject(UserSettingsStore).currency;
  #outcome: GuideOutcome | null = null;

  protected readonly scenes = GUIDE_SCENES;
  protected readonly step = signal(0);
  protected readonly action = computed(() => guideAction(this.step()));

  /** Screen readers get each drawing as one sentence with its amounts. */
  protected readonly sceneParams = computed(() => {
    const { numberLocale } = CURRENCY_CONFIG[this.#currency()];
    const money = (value: number) => formatAmountNumber(value, numberLocale);
    const figures = guideFigures(GUIDE_SAMPLE);
    return {
      start: money(GUIDE_SAMPLE.start),
      essence: money(GUIDE_SAMPLE.essence),
      restaurant: money(GUIDE_SAMPLE.restaurant),
      afterEssence: money(figures.afterEssence),
      afterRestaurant: money(figures.afterRestaurant),
    };
  });

  constructor() {
    // Escape and backdrop close the whole dialog: still exactly one end event.
    inject(DestroyRef).onDestroy(() => this.#end('skipped'));
  }

  ngOnInit(): void {
    this.#postHog.captureEvent(
      ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
      { source: this.source() },
    );
  }

  protected finish(outcome: GuideOutcome): void {
    this.#end(outcome);
    this.finished.emit(outcome);
  }

  #end(outcome: GuideOutcome): void {
    if (this.#outcome) return;
    this.#outcome = outcome;
    this.#postHog.captureEvent(
      outcome === 'completed'
        ? ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_COMPLETED
        : ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_SKIPPED,
      { source: this.source() },
    );
  }
}
