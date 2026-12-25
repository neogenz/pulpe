import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';

import { MatRipple } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { SectionHeader } from '@ui/section-header/section-header';
import { FinancialKindDirective } from '@ui/financial-kind';
import { StateCard } from '@ui/state-card/state-card';
import {
  TransactionIconPipe,
  TransactionLabelPipe,
} from '@ui/transaction-display';
import type { BudgetLineConsumption } from '@core/budget';
import { type BudgetLine, type SupportedCurrency, toCents } from 'pulpe-shared';
import { AppCurrencyPipe } from '@core/currency';
import { Amount } from '@ui/amount/amount';
import { ListSettleDirective } from '@ui/list-settle';

const MAX_VISIBLE_FORECASTS = 5;
const EXIT_ANIMATION_NAME = 'forecast-check-exit';
const EXIT_ANIMATION_MS = 700;
const EXIT_TIMEOUT_BUFFER_MS = 100;

interface AnimatingForecast {
  forecast: BudgetLine;
  originalIndex: number;
}

@Component({
  selector: 'pulpe-dashboard-unchecked-forecasts',
  hostDirectives: [ListSettleDirective],
  imports: [
    SectionHeader,
    MatButtonModule,
    MatRipple,
    MatIconModule,
    AppCurrencyPipe,
    Amount,
    FinancialKindDirective,
    TransactionIconPipe,
    TransactionLabelPipe,
    TranslocoPipe,
    StateCard,
  ],
  template: `
    <div class="flex flex-col w-full h-full">
      <pulpe-section-header
        [class.mb-4]="!showsPointerHint()"
        [class.mb-2]="showsPointerHint()"
        icon="checklist"
        [title]="'currentMonth.uncheckedForecasts.title' | transloco"
      >
        <!-- Until the first check the definition of « Pointer » below takes
             this place. Neither shows when the month holds nothing to point, as
             when every line comes from a savings goal. -->
        @if (totalCount() > 0 && !showsPointerHint()) {
          <p
            class="text-body-small text-on-surface-variant font-medium mt-0.5"
            data-testid="dashboard-forecasts-subtitle"
          >
            @if (totalCount() === 1) {
              {{
                'currentMonth.uncheckedForecasts.countSingular'
                  | transloco: { checked: checkedCount() }
              }}
            } @else {
              {{
                'currentMonth.uncheckedForecasts.count'
                  | transloco: { checked: checkedCount(), total: totalCount() }
              }}
            }
          </p>
        }

        <ng-container ngProjectAs="[action]">
          <!-- This block and its neighbour carry different visible labels: a
               voice user says what is on screen, and the accessible name has to
               contain it (WCAG 2.5.3). -->
          <!-- shrink-0: at 375px the label would wrap inside a button of fixed
               height. -->
          <button
            matButton
            class="shrink-0"
            [attr.aria-label]="'currentMonth.viewForecastsInBudget' | transloco"
            (click)="viewBudget.emit()"
          >
            {{ 'currentMonth.viewForecasts' | transloco }}
          </button>
        </ng-container>
      </pulpe-section-header>

      <!-- Full width below the header: beside the button it had 126px left at
           375px. -->
      @if (showsPointerHint()) {
        <p
          class="text-body-medium text-on-surface-variant font-medium leading-relaxed max-w-[65ch] mb-4 px-1"
          data-testid="dashboard-forecasts-pointer-hint"
        >
          {{ 'currentMonth.uncheckedForecasts.pointerHint' | transloco }}
        </p>
      }

      <div class="bg-surface-container-low rounded-3xl py-3 px-3 flex-1">
        @if (displayedForecasts().length > 0) {
          <div class="flex flex-col gap-1">
            @for (forecast of displayedForecasts(); track forecast.id) {
              @let accountName = accountNameOf(forecast.id);
              @if (
                accountName &&
                accountName !==
                  accountNameOf(displayedForecasts()[$index - 1]?.id)
              ) {
                <p
                  class="ph-no-capture px-3 pt-3 text-label-large font-semibold text-on-surface-variant"
                  data-testid="dashboard-forecasts-account"
                >
                  {{ accountName }} ·
                  {{ 'budget.separatedAccount.badge' | transloco }}
                </p>
              }
              @let displayAmount = remainingToExpect(forecast);
              <!-- Compared at the cent, so a row is flagged as partly consumed
                   only when the two figures it prints really differ. -->
              @let isPartlyConsumed =
                toCents(displayAmount) !== toCents(forecast.amount);
              @let isChecking = isExitAnimating(forecast.id);
              <!-- No hover tint: only the toggle reacts to a click. -->
              <div
                class="relative overflow-hidden flex items-center gap-3 p-3 rounded-2xl"
                [class.checking]="isChecking"
                animate.enter="pulpe-item-enter"
                (animationend)="onExitAnimationEnd(forecast.id, $event)"
                data-testid="dashboard-forecasts-row"
              >
                <!-- aria-labelledby and not aria-label: a session replay
                     records attributes in full, and ph-no-capture cannot go on
                     the toggle, because its pointer-events: none would make it
                     unclickable. -->
                <button
                  #forecastToggle
                  class="shrink-0 flex items-center justify-center w-11 h-11 -m-2 rounded-full cursor-pointer text-primary hover:bg-primary-container/50"
                  matRipple
                  [matRippleCentered]="true"
                  (click)="toggleForecast(forecast.id)"
                  [attr.aria-labelledby]="
                    toggleLabelIds(forecast.id, isPartlyConsumed)
                  "
                  data-testid="dashboard-forecasts-toggle"
                >
                  <span class="sr-only" [id]="'forecast-verb-' + forecast.id">
                    {{
                      'currentMonth.uncheckedForecasts.toggleVerb' | transloco
                    }}
                  </span>
                  <!-- The same ring and filled check as the savings goal
                       timeline, for the same gesture. -->
                  <span
                    class="forecast-mark relative flex"
                    [class.pulpe-check-reward-halo]="isChecking"
                  >
                    <mat-icon
                      [class.icon-filled]="isChecking"
                      aria-hidden="true"
                    >
                      {{
                        isChecking ? 'check_circle' : 'radio_button_unchecked'
                      }}
                    </mat-icon>
                  </span>
                </button>
                <span
                  class="text-body-medium font-bold text-on-surface line-clamp-2 text-pretty sm:line-clamp-none sm:truncate flex-1 min-w-0 ph-no-capture"
                  [id]="'forecast-name-' + forecast.id"
                  data-testid="dashboard-forecasts-name"
                >
                  {{ forecast.name }}
                </span>
                <span
                  class="grid min-w-28 shrink-0 justify-items-end leading-tight"
                >
                  <span
                    class="flex items-center gap-1.5 whitespace-nowrap"
                    [pulpeFinancialKind]="forecast.kind"
                  >
                    <!-- The tint alone does not say whether the money comes in
                         or goes out. mat-icon is always aria-hidden, hence the
                         hidden label. -->
                    <mat-icon class="mat-icon-sm shrink-0" aria-hidden="true">
                      {{ forecast.kind | transactionIcon }}
                    </mat-icon>
                    <span class="sr-only">
                      {{ forecast.kind | transactionLabel }}
                    </span>
                    <span
                      class="text-label-large font-semibold tabular-nums ph-no-capture"
                      [id]="'forecast-amount-' + forecast.id"
                      data-testid="dashboard-forecasts-amount"
                    >
                      <pulpe-amount
                        [value]="displayAmount"
                        [currency]="currency()"
                      />
                    </span>
                  </span>
                  <!-- The row prints what is still expected, so a rent of 1'500
                       almost paid reads as 100: the plan is named when the two
                       differ. The text says which way it runs, because a bare
                       « sur » reads as progress. -->
                  @if (isPartlyConsumed) {
                    <span
                      class="whitespace-nowrap text-label-small text-on-surface-variant font-medium tabular-nums ph-no-capture"
                      [id]="'forecast-planned-' + forecast.id"
                      data-testid="dashboard-forecasts-planned"
                    >
                      {{
                        'currentMonth.uncheckedForecasts.ofPlanned' | transloco
                      }}
                      {{ forecast.amount | appCurrency: currency() }}
                    </span>
                  }
                </span>
              </div>
            }
          </div>
          @if (hiddenCount() > 0) {
            <!-- Says how many rows the list of five leaves out. -->
            <p
              class="text-body-small text-on-surface-variant font-medium text-center pt-3 pb-1"
              data-testid="dashboard-forecasts-hidden-count"
            >
              <!-- Transloco has no plural rule here, so a count of one has its
                   own text. -->
              @if (hiddenCount() === 1) {
                {{
                  'currentMonth.uncheckedForecasts.hiddenCountSingular'
                    | transloco
                }}
              } @else {
                {{
                  'currentMonth.uncheckedForecasts.hiddenCount'
                    | transloco: { count: hiddenCount() }
                }}
              }
            </p>
          }
        } @else {
          <!-- Focusable, so that focus has somewhere to go when the last row
               leaves. -->
          <div
            #emptyState
            tabindex="-1"
            class="flex flex-col items-center justify-center text-center h-full outline-none"
            [class.p-8]="totalCount() > 0"
            data-testid="dashboard-forecasts-empty-state"
          >
            <!-- Nothing to congratulate when the month never held anything to
                 point, as when every line comes from a savings goal. -->
            @if (totalCount() > 0) {
              <div
                class="w-16 h-16 rounded-full bg-financial-income/10 text-financial-income flex items-center justify-center mb-4"
              >
                <mat-icon class="size-9! text-[36px]!" aria-hidden="true"
                  >done_all</mat-icon
                >
              </div>
              <h3 class="text-title-medium font-medium text-on-surface-variant">
                {{ 'dashboard.allUpToDate' | transloco }}
              </h3>
              <p class="text-body-medium text-on-surface-variant">
                {{
                  'currentMonth.uncheckedForecasts.allCheckedMessage'
                    | transloco
                }}
              </p>
            } @else {
              <pulpe-state-card
                variant="empty"
                [compact]="true"
                [title]="
                  'currentMonth.uncheckedForecasts.noneTitle' | transloco
                "
                [message]="
                  'currentMonth.uncheckedForecasts.noneMessage' | transloco
                "
              />
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    // The row plays its reward, then fades and folds so the rows below glide
    // up. Without interpolate-size it simply disappears at the end.
    @keyframes forecast-check-exit {
      0%,
      45% {
        opacity: 1;
        transform: translateX(0);
        block-size: auto;
        padding-block: 0.75rem;
        margin-block: 0;
      }
      70% {
        opacity: 0;
        transform: translateX(1rem);
        block-size: auto;
        padding-block: 0.75rem;
        margin-block: 0;
      }
      100% {
        opacity: 0;
        transform: translateX(1rem);
        block-size: 0;
        padding-block: 0;
        margin-block: -0.125rem;
      }
    }

    .checking {
      interpolate-size: allow-keywords;
      animation: forecast-check-exit 700ms var(--pulpe-ease-emphasized) forwards;
      pointer-events: none;
    }

    // The halo comes from .pulpe-check-reward-halo (styles.scss); the mark
    // animation is the budget toggles' too.
    .checking mat-icon {
      animation: pulpe-check-reward-mark 360ms 60ms var(--pulpe-ease-emphasized)
        both;
    }

    @media (prefers-reduced-motion: reduce) {
      .checking {
        animation: forecast-check-exit 1ms forwards;
        opacity: 0.5;
      }

      .checking mat-icon {
        animation: none;
      }
    }
  `,
})
export class DashboardUncheckedForecasts {
  readonly forecasts = input.required<BudgetLine[]>();
  // How many pointable forecasts the month holds in all — `forecasts` only
  // carries the ones still waiting.
  readonly totalCount = input.required<number>();

  // Whether the user has ever pointed, not whether this month was: the
  // definition must not come back every month.
  readonly showPointerHint = input(true);
  readonly consumptions = input(new Map<string, BudgetLineConsumption>());
  // The separated forecasts come last in `forecasts`; their account's name
  // titles each run.
  readonly separatedAccountNameByLineId = input<ReadonlyMap<string, string>>(
    new Map(),
  );

  // The count, the definition and the gap under the header all read this. It
  // needs a forecast left to point: only this page learns that the user has
  // pointed, so someone who points elsewhere would keep the definition above a
  // finished list.
  protected readonly showsPointerHint = computed(
    () => this.forecasts().length > 0 && this.showPointerHint(),
  );

  protected readonly checkedCount = computed(() =>
    Math.max(0, this.totalCount() - this.forecasts().length),
  );
  // Not `displayedForecasts`, which also holds the rows on their way out.
  protected readonly hiddenCount = computed(() =>
    Math.max(0, this.forecasts().length - MAX_VISIBLE_FORECASTS),
  );
  readonly currency = input<SupportedCurrency>('CHF');
  readonly toggleCheck = output<string>();
  readonly viewBudget = output<void>();

  readonly #destroyRef = inject(DestroyRef);
  readonly #injector = inject(Injector);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

  // NG1053 forbids ES-private on view queries.
  private readonly toggleButtons =
    viewChildren<ElementRef<HTMLButtonElement>>('forecastToggle');
  private readonly emptyState =
    viewChild<ElementRef<HTMLElement>>('emptyState');

  // Rows being animated out. Recomputed when the forecasts change, so a row
  // that comes back after a refusal leaves the map.
  readonly #animatingOut = linkedSignal<
    BudgetLine[],
    Map<string, AnimatingForecast>
  >({
    source: this.forecasts,
    computation: (forecasts, prev) => {
      const current = prev?.value ?? new Map<string, AnimatingForecast>();
      if (current.size === 0) return current;
      const visibleIds = new Set(forecasts.map((f) => f.id));
      let stripped: Map<string, AnimatingForecast> | null = null;
      for (const id of current.keys()) {
        if (visibleIds.has(id)) {
          stripped ??= new Map(current);
          stripped.delete(id);
        }
      }
      return stripped ?? current;
    },
  });

  // Removes the row even when `animationend` never fires (iOS Safari, a row cut
  // by the limit of five, an element mounted again).
  readonly #ghostTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor() {
    this.#destroyRef.onDestroy(() => {
      for (const timer of this.#ghostTimers.values()) clearTimeout(timer);
      this.#ghostTimers.clear();
    });
  }

  protected readonly displayedForecasts = computed(() => {
    const list = this.forecasts();
    const animating = this.#animatingOut();
    const visibleList = list.slice(0, MAX_VISIBLE_FORECASTS);

    if (animating.size === 0) return visibleList;

    const visibleIds = new Set(visibleList.map((f) => f.id));
    const ghosts = [...animating.values()]
      .filter(({ forecast }) => !visibleIds.has(forecast.id))
      .toSorted((a, b) => a.originalIndex - b.originalIndex);

    const merged: BudgetLine[] = [...visibleList];
    for (const { forecast, originalIndex } of ghosts) {
      merged.splice(Math.min(originalIndex, merged.length), 0, forecast);
    }
    return merged.slice(0, MAX_VISIBLE_FORECASTS);
  });

  // `remaining` goes below zero when more was spent than planned: nothing more
  // is expected then, and a negative expense would mean nothing here.
  protected remainingToExpect(forecast: BudgetLine): number {
    const consumption = this.consumptions().get(forecast.id);
    return Math.max(0, consumption?.remaining ?? forecast.amount);
  }

  protected toCents(amount: number): number {
    return toCents(amount);
  }

  protected accountNameOf(forecastId: string | undefined): string | null {
    return (
      (forecastId && this.separatedAccountNameByLineId().get(forecastId)) ||
      null
    );
  }

  protected isExitAnimating(forecastId: string): boolean {
    return this.#animatingOut().has(forecastId);
  }

  // Ids of the elements that spell the toggle's name, in the order they are
  // read out; the plan only when the row shows it.
  protected toggleLabelIds(
    forecastId: string,
    isPartlyConsumed: boolean,
  ): string {
    const ids = [
      `forecast-verb-${forecastId}`,
      `forecast-name-${forecastId}`,
      `forecast-amount-${forecastId}`,
    ];
    if (isPartlyConsumed) ids.push(`forecast-planned-${forecastId}`);
    return ids.join(' ');
  }

  protected toggleForecast(forecastId: string): void {
    const list = this.forecasts();
    const originalIndex = list.findIndex((f) => f.id === forecastId);
    const forecast = list[originalIndex];
    if (!forecast) return;

    this.#animatingOut.update((current) => {
      const next = new Map(current);
      next.set(forecastId, { forecast, originalIndex });
      return next;
    });
    this.#scheduleGhostCleanup(forecastId);
    this.toggleCheck.emit(forecastId);
  }

  protected onExitAnimationEnd(
    forecastId: string,
    event: AnimationEvent,
  ): void {
    if (event.target !== event.currentTarget) return;
    // Angular scopes component keyframes: the runtime name is prefixed.
    if (!event.animationName.endsWith(EXIT_ANIMATION_NAME)) return;
    this.#removeGhost(forecastId);
  }

  #scheduleGhostCleanup(forecastId: string): void {
    this.#clearGhostTimer(forecastId);
    const timer = setTimeout(
      () => this.#removeGhost(forecastId),
      EXIT_ANIMATION_MS + EXIT_TIMEOUT_BUFFER_MS,
    );
    this.#ghostTimers.set(forecastId, timer);
  }

  #clearGhostTimer(forecastId: string): void {
    const timer = this.#ghostTimers.get(forecastId);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.#ghostTimers.delete(forecastId);
  }

  #removeGhost(forecastId: string): void {
    this.#clearGhostTimer(forecastId);
    const vacatedIndex = this.#animatingOut().get(forecastId)?.originalIndex;
    this.#animatingOut.update((current) => {
      if (!current.has(forecastId)) return current;
      const next = new Map(current);
      next.delete(forecastId);
      return next;
    });
    if (vacatedIndex !== undefined) this.#restoreFocusAt(vacatedIndex);
  }

  // The focused button leaves with its row, which would send a keyboard user
  // back to the top of the page. preventScroll, because a bare focus() also
  // scrolls the page for a mouse or touch user; `nearest` scrolls only when
  // needed.
  #focusWithoutScrolling(element: HTMLElement): void {
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'nearest' });
  }

  // The row leaves up to 600ms after the tap: a dialog opened meanwhile must
  // keep the focus it just took.
  #stillOwnsFocus(): boolean {
    const active = document.activeElement;
    return (
      active === document.body ||
      active === null ||
      this.#host.nativeElement.contains(active)
    );
  }

  #restoreFocusAt(vacatedIndex: number): void {
    afterNextRender(
      () => {
        if (!this.#stillOwnsFocus()) return;
        const buttons = this.toggleButtons();
        if (buttons.length === 0) {
          const empty = this.emptyState()?.nativeElement;
          if (empty) this.#focusWithoutScrolling(empty);
          return;
        }
        const next =
          buttons[Math.min(vacatedIndex, buttons.length - 1)]?.nativeElement;
        if (next) this.#focusWithoutScrolling(next);
      },
      { injector: this.#injector },
    );
  }
}
