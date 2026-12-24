import {
  Component,
  ChangeDetectionStrategy,
  DestroyRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';
import { Amount } from '@ui/amount/amount';

const COUNTER_DURATION_MS = 600;

@Component({
  selector: 'pulpe-onboarding-live-preview',
  imports: [MatIconModule, TranslocoPipe, Amount],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="onboarding-live-preview relative overflow-hidden p-8 rounded-3xl bg-surface-container border border-outline-variant/40"
      [class.is-ready]="isReady()"
      role="region"
      [attr.aria-label]="'completeProfile.preview.ariaLabel' | transloco"
    >
      <div class="flex items-center justify-between mb-4">
        <span
          class="text-label-small uppercase tracking-[0.12em] text-on-surface-variant/80"
          aria-hidden="true"
        >
          {{
            'completeProfile.preview.title' | transloco: { month: monthLabel() }
          }}
        </span>
        <span class="text-xl leading-none" aria-hidden="true">{{
          currencyFlag()
        }}</span>
      </div>

      @if (trimmedFirstName()) {
        <p
          class="text-title-medium font-semibold text-on-surface mb-6 ph-no-capture truncate"
          animate.enter="pulpe-item-enter"
          animate.leave="pulpe-item-leave"
        >
          {{
            'completeProfile.preview.greeting'
              | transloco: { name: trimmedFirstName() }
          }}
        </p>
      }

      <div class="flex items-start gap-3 mb-6">
        <div
          class="shrink-0 h-9 w-9 rounded-full bg-surface-container-high flex items-center justify-center"
          aria-hidden="true"
        >
          <mat-icon class="preview-icon text-on-surface-variant">
            payments
          </mat-icon>
        </div>
        <div class="flex-1 min-w-0">
          <span class="block text-label-medium text-on-surface-variant mb-1">
            {{ 'completeProfile.preview.incomeLabel' | transloco }}
          </span>
          @if (hasIncome()) {
            <span
              class="text-display-small font-bold text-on-surface ph-no-capture tabular-nums tracking-tight whitespace-nowrap"
            >
              <pulpe-amount
                [value]="displayedAmount()"
                [currency]="currencyCode()"
              />
            </span>
          } @else {
            <span
              class="text-display-small font-bold text-on-surface opacity-40"
              aria-hidden="true"
              >—</span
            >
          }
        </div>
      </div>

      @if (payDayOfMonth() !== null) {
        <div
          class="flex items-center gap-3 mb-6"
          animate.enter="pulpe-item-enter"
          animate.leave="pulpe-item-leave"
        >
          <div
            class="shrink-0 h-9 w-9 rounded-full bg-surface-container-high flex items-center justify-center"
            aria-hidden="true"
          >
            <mat-icon class="preview-icon text-on-surface-variant">
              event
            </mat-icon>
          </div>
          <span class="text-body-medium text-on-surface-variant">
            {{
              'completeProfile.preview.payDayOn'
                | transloco: { day: payDayOfMonth() }
            }}
          </span>
        </div>
      }

      @if (isReady()) {
        <div
          class="flex items-center gap-2 text-body-small text-primary mb-4"
          animate.enter="pulpe-item-enter"
          animate.leave="pulpe-item-leave"
        >
          <mat-icon class="badge-icon">check_circle</mat-icon>
          <span>{{ 'completeProfile.preview.readyBadge' | transloco }}</span>
        </div>
      }

      @if (shouldShowBottomHint()) {
        <div
          class="mt-4 pt-6 border-t border-outline-variant/40 text-body-small text-on-surface-variant"
          animate.enter="pulpe-item-enter"
          animate.leave="pulpe-item-leave"
        >
          @if (isReady()) {
            {{ 'completeProfile.preview.nextStepHint' | transloco }}
          } @else {
            {{ 'completeProfile.preview.empty' | transloco }}
          }
        </div>
      }
    </div>
  `,
  styles: `
    .onboarding-live-preview {
      transition: border-color var(--pulpe-motion-slow)
        var(--pulpe-ease-emphasized);
    }
    .onboarding-live-preview.is-ready {
      border-color: color-mix(
        in oklch,
        var(--mat-sys-primary) 15%,
        var(--mat-sys-outline-variant)
      );
    }
    .preview-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      line-height: 18px;
    }
    .badge-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
      line-height: 20px;
    }
    @media (prefers-reduced-motion: reduce) {
      .onboarding-live-preview {
        transition: none;
      }
    }
  `,
})
export class OnboardingLivePreview {
  readonly firstName = input.required<string>();
  readonly monthlyIncome = input.required<number | null>();
  readonly payDayOfMonth = input.required<number | null>();
  readonly currencyCode = input.required<SupportedCurrency>();
  readonly currencyFlag = input.required<string>();
  readonly monthLabel = input.required<string>();
  readonly isReady = input.required<boolean>();

  readonly #destroyRef = inject(DestroyRef);
  readonly #displayedAmount = signal(0);
  // An amount restored from the draft is there before the first render: it must not count up.
  readonly #hasRendered = signal(false);

  protected readonly displayedAmount = this.#displayedAmount.asReadonly();
  protected readonly prefersReducedMotion = signal(false);

  protected readonly trimmedFirstName = computed(() => this.firstName().trim());

  protected readonly hasIncome = computed(() => {
    const income = this.monthlyIncome();
    return income !== null && income > 0;
  });

  protected readonly shouldShowBottomHint = computed(
    () => !this.hasIncome() || this.isReady(),
  );

  constructor() {
    afterNextRender(() => {
      this.#hasRendered.set(true);
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.prefersReducedMotion.set(mq.matches);
      const listener = (event: MediaQueryListEvent): void =>
        this.prefersReducedMotion.set(event.matches);
      mq.addEventListener('change', listener);
      this.#destroyRef.onDestroy(() =>
        mq.removeEventListener('change', listener),
      );
    });

    effect((onCleanup) => {
      const target = this.monthlyIncome() ?? 0;

      if (target <= 0) {
        this.#displayedAmount.set(0);
        return;
      }

      if (!this.#hasRendered() || this.prefersReducedMotion()) {
        this.#displayedAmount.set(target);
        return;
      }

      const from = untracked(this.#displayedAmount);
      if (from === target) {
        return;
      }

      const start = performance.now();
      let rafId = 0;

      const tick = (now: number): void => {
        const progress = Math.min((now - start) / COUNTER_DURATION_MS, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        // Whole francs while counting, so no cents flicker in and out before the exact target.
        this.#displayedAmount.set(
          progress < 1 ? Math.round(from + (target - from) * eased) : target,
        );
        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
      onCleanup(() => cancelAnimationFrame(rafId));
    });
  }
}
