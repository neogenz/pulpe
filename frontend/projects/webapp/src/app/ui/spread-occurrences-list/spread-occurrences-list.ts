import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SupportedCurrency } from 'pulpe-shared';

import { Amount, formatAmount } from '@ui/amount/amount';
import type {
  SpreadOccurrenceViewModel,
  SpreadTracker,
} from './spread-occurrences-list.types';

/**
 * PUL-17 — pure presentational cross-month view of a spread group.
 *
 * Renders the progress tracker (ordinal position · cumulé · `bg-primary` bar ·
 * PUL-290 catch-up) followed by the month-by-month occurrence list (past dimmed,
 * viewed-month badged, future normal, checked struck-through).
 *
 * Pure `ui/`: inputs only, NO `@core/` import, NO store. Every amount follows
 * the adaptive policy (cents only when it has some, see
 * `webapp-currency-formatting.md`): an occurrence amount is a `pulpe-amount`,
 * the amounts inside the tracker sentences and the small struck planned amount
 * are `formatAmount` strings.
 * `ph-no-capture` wraps every amount span, never the month name or the position
 * label.
 *
 * `isCurrentPeriod` distinguishes "this budget IS the live current month"
 * ("Ce mois") from "this is just the month you are looking at" ("Ici").
 */
@Component({
  selector: 'pulpe-spread-occurrences-list',
  imports: [Amount, MatIconModule, TranslocoPipe, DatePipe],
  template: `
    @if (tracker(); as t) {
      <div
        class="flex flex-col gap-2"
        [class.mb-6]="density() === 'comfortable'"
        [class.mb-4]="density() === 'compact'"
        data-testid="spread-tracker"
      >
        <div class="flex items-baseline justify-between gap-3">
          <span class="text-title-medium font-semibold">
            @if (t.currentIndex === 0) {
              {{ 'budgetLine.spread.trackerNotStarted' | transloco }}
            } @else {
              {{
                'budgetLine.spread.trackerPosition'
                  | transloco: { ordinal: ordinal(), count: t.count }
              }}
            }
          </span>
          <span class="ph-no-capture text-body-medium text-on-surface-variant">
            {{
              'budgetLine.spread.trackerCumulated'
                | transloco
                  : {
                      cumulated: amountText(t.cumulatedAmount),
                      total: amountText(t.totalAmount),
                    }
            }}
          </span>
        </div>
        <div
          class="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high"
          role="progressbar"
          [attr.aria-valuenow]="t.progressPercent"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full rounded-full bg-primary transition-[width] duration-(--pulpe-motion-slow) ease-standard"
            [style.width.%]="t.progressPercent"
          ></div>
        </div>
        <!-- PUL-290 — explicit catch-up: replaces the static "T/N par mois"
             (which forced the user to do the math) with the forward-looking
             amount to provision to hit the objectif. Three serene states. -->
        @if (isZeroAtCent(t.remainingToProvision)) {
          <span
            class="text-body-small font-medium text-primary"
            data-testid="spread-provision-reached"
          >
            {{ 'budgetLine.spread.trackerGoalReached' | transloco }}
          </span>
        } @else if (t.perRemainingMonth === null) {
          <span
            class="ph-no-capture text-body-small text-on-surface-variant"
            data-testid="spread-provision-final-gap"
          >
            {{
              'budgetLine.spread.trackerFinalGap'
                | transloco: { remaining: amountText(t.remainingToProvision) }
            }}
          </span>
        } @else {
          <span
            class="ph-no-capture text-body-small text-on-surface-variant"
            data-testid="spread-provision-remaining"
          >
            {{
              'budgetLine.spread.trackerRemaining'
                | transloco: { remaining: amountText(t.remainingToProvision) }
            }}
          </span>
          <span
            class="ph-no-capture text-body-small font-medium text-on-surface"
            data-testid="spread-provision-per-month"
          >
            {{
              'budgetLine.spread.trackerPerRemainingMonth'
                | transloco: { perMonth: amountText(t.perRemainingMonth) }
            }}
          </span>
        }
      </div>
    }

    <div class="flex flex-col gap-2">
      @for (vm of occurrences(); track vm.occurrence.budgetLineId) {
        <div
          class="flex items-center justify-between gap-3 rounded-xl
                 bg-surface-container-low"
          [class.p-4]="density() === 'comfortable'"
          [class.p-3]="density() === 'compact'"
          [class.opacity-60]="vm.isPast"
          [attr.data-testid]="'spread-occurrence-' + vm.occurrence.budgetLineId"
          [attr.data-current]="vm.isViewed"
          [attr.data-past]="vm.isPast"
        >
          <div class="min-w-0 flex items-center gap-2">
            <span
              class="text-body-medium font-medium capitalize"
              [class.line-through]="vm.isChecked"
              [class.text-on-surface-variant]="vm.isChecked"
            >
              {{
                monthDates().get(vm.occurrence.budgetLineId)
                  | date: 'MMMM yyyy' : undefined : locale()
              }}
            </span>
            @if (vm.isViewed) {
              <span
                class="text-label-small font-medium rounded-full px-2 py-0.5
                       bg-primary-container text-on-primary-container shrink-0"
                data-testid="spread-current-marker"
              >
                @if (isCurrentPeriod()) {
                  {{ 'budgetLine.spread.currentMonth' | transloco }}
                } @else {
                  {{ 'budgetLine.spread.viewedMonth' | transloco }}
                }
              </span>
            }
          </div>
          @if (vm.occurrence.transactionCount > 0) {
            <!-- Réalisé avec dépense réelle : consommé en avant, prévu barré
                 (le plan a été remplacé par le réel). Le prévu barré est un
                 texte : à sa petite taille, l'unité réduite de pulpe-amount
                 deviendrait illisible. -->
            <span
              class="ph-no-capture whitespace-nowrap inline-flex items-baseline gap-1.5"
            >
              <span class="text-body-medium font-semibold">
                <pulpe-amount
                  [value]="vm.occurrence.consumed"
                  [currency]="currency()"
                />
              </span>
              <span class="text-label-small text-on-surface-variant">/</span>
              <span
                class="text-label-small text-on-surface-variant line-through"
              >
                {{ amountText(vm.occurrence.amount) }}
              </span>
            </span>
          } @else {
            <span
              class="ph-no-capture text-body-medium font-semibold whitespace-nowrap"
              [class.line-through]="vm.isChecked"
              [class.text-on-surface-variant]="vm.isChecked"
            >
              <pulpe-amount
                [value]="vm.occurrence.amount"
                [currency]="currency()"
              />
            </span>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpreadOccurrencesList {
  readonly occurrences = input.required<readonly SpreadOccurrenceViewModel[]>();
  readonly tracker = input.required<SpreadTracker | null>();
  readonly currency = input.required<SupportedCurrency>();
  readonly locale = input.required<string>();
  readonly density = input<'comfortable' | 'compact'>('comfortable');
  /** True when the viewed budget IS the live current budget period. */
  readonly isCurrentPeriod = input<boolean>(false);

  // One stable Date per occurrence, rebuilt only when the list changes — keeps
  // the `date` pipe from re-formatting a fresh ref on every change detection.
  protected readonly monthDates = computed(
    () =>
      new Map(
        this.occurrences().map((vm) => [
          vm.occurrence.budgetLineId,
          new Date(vm.occurrence.year, vm.occurrence.month - 1, 1),
        ]),
      ),
  );

  protected readonly ordinal = computed(() => {
    const index = this.tracker()?.currentIndex ?? 0;
    return index === 1 ? '1er' : `${index}e`;
  });

  protected amountText(value: number): string {
    return formatAmount(value, this.currency());
  }

  /** Asked at the cent: a leftover under a cent is "goal reached", not "0 left". */
  protected isZeroAtCent(value: number): boolean {
    return Math.round(value * 100) === 0;
  }
}
