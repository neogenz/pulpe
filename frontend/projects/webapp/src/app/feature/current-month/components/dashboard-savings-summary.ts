import { Component, computed, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { TranslocoPipe } from '@jsverse/transloco';
import { moneyDifference, type SupportedCurrency } from 'pulpe-shared';
import { SectionHeader } from '@ui/section-header/section-header';
import { AppCurrencyPipe } from '@core/currency';
import { StateCard } from '@ui/state-card/state-card';

@Component({
  selector: 'pulpe-dashboard-savings-summary',
  imports: [
    SectionHeader,
    AppCurrencyPipe,
    MatIconModule,
    MatButtonModule,
    TranslocoPipe,
    StateCard,
  ],
  template: `
    <div class="flex flex-col w-full h-full">
      <pulpe-section-header
        class="mb-4"
        icon="savings"
        [title]="'currentMonth.savingsSectionTitle' | transloco"
      >
        <p class="text-body-small text-on-surface-variant font-medium mt-0.5">
          <!-- The count needs a plan: money recorded without any saving
               forecast would read « 0 sur 0 ». -->
          @if (isComplete()) {
            {{ 'currentMonth.savingsAllDone' | transloco }}
          } @else if (hasPlan()) {
            <!-- No plural resolver is configured for transloco, so a count
                     of one renders literally: "0 sur 1 mises de côté". -->
            @if (totalCount() === 1) {
              {{
                'dashboard.savingsSummarySingular'
                  | transloco: { count: checkedCount() }
              }}
            } @else {
              {{
                'dashboard.savingsSummary'
                  | transloco: { count: checkedCount(), total: totalCount() }
              }}
            }
          } @else if (hasSavings()) {
            {{ 'currentMonth.savingsUnplanned' | transloco }}
          } @else {
            {{ 'currentMonth.savingsNone' | transloco }}
          }
        </p>

        <ng-container ngProjectAs="[action]">
          <!-- Without savings the panel below already offers the same
               action. -->
          @if (hasSavings()) {
            <button matButton (click)="viewSavingsGoals.emit()">
              {{ 'currentMonth.savingsViewGoals' | transloco }}
            </button>
          }
        </ng-container>
      </pulpe-section-header>

      <div
        class="bg-surface-container-low rounded-3xl p-5 flex-1 flex flex-col justify-center"
      >
        @if (isComplete()) {
          <div class="flex flex-col items-center justify-center py-6 gap-2">
            <div
              class="w-16 h-16 rounded-full bg-financial-savings/10 text-financial-savings flex items-center justify-center mb-2"
            >
              <mat-icon class="size-9! text-[36px]!" aria-hidden="true"
                >check_circle</mat-icon
              >
            </div>
            <h3
              class="text-title-medium font-medium text-on-surface-variant text-center"
            >
              {{ 'currentMonth.savingsDoneTitle' | transloco }}
            </h3>
            <p class="text-body-medium text-on-surface-variant text-center">
              {{ 'currentMonth.savingsDoneMessage' | transloco }}
            </p>
          </div>
        } @else if (hasSavings()) {
          <!-- A ratio needs a plan to divide by. -->
          @if (hasPlan()) {
            <!-- The name only: aria-valuenow already says the number. -->
            <div
              class="w-full h-2.5 bg-financial-savings/10 rounded-full overflow-hidden mb-4"
              role="progressbar"
              [attr.aria-valuenow]="progressPercentage()"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-label]="'currentMonth.savingsSectionTitle' | transloco"
            >
              <div
                class="h-full bg-financial-savings rounded-full motion-safe:transition-[width] motion-safe:duration-(--pulpe-motion-slow) motion-safe:ease-standard"
                [style.width.%]="progressPercentage()"
              ></div>
            </div>
          }
          <div class="flex justify-between items-baseline">
            <p class="text-body-medium text-on-surface">
              {{ 'currentMonth.savingsAmountText' | transloco }}
              <!-- tabular-nums keeps both numbers in place when the left one
                   changes. -->
              <span
                class="font-bold text-financial-savings tabular-nums whitespace-nowrap ph-no-capture"
              >
                {{ totalRealized() | appCurrency: currency() }}
              </span>
              @if (hasPlan()) {
                {{ 'dashboard.on' | transloco }}
                <span class="tabular-nums whitespace-nowrap ph-no-capture">{{
                  totalPlanned() | appCurrency: currency()
                }}</span>
                {{ 'currentMonth.savingsPlanned' | transloco }}
              } @else {
                {{ 'currentMonth.savingsThisMonth' | transloco }}
              }
            </p>
          </div>
        } @else {
          <pulpe-state-card
            variant="empty"
            [compact]="true"
            [title]="'currentMonth.savingsEmptyTitle' | transloco"
          >
            <button
              matButton="outlined"
              class="mt-4"
              (click)="viewSavingsGoals.emit()"
            >
              <mat-icon aria-hidden="true">flag</mat-icon>
              {{ 'currentMonth.savingsSetFirstGoal' | transloco }}
            </button>
          </pulpe-state-card>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class DashboardSavingsSummary {
  readonly totalPlanned = input.required<number>();
  readonly totalRealized = input.required<number>();
  readonly checkedCount = input.required<number>();
  readonly totalCount = input.required<number>();
  readonly currency = input<SupportedCurrency>('CHF');

  readonly viewSavingsGoals = output<void>();

  protected readonly progressPercentage = computed(() => {
    const planned = this.totalPlanned();
    if (planned === 0) return 0;
    return Math.min(Math.round((this.totalRealized() / planned) * 100), 100);
  });

  protected readonly hasSavings = computed(
    () => this.totalPlanned() > 0 || this.totalRealized() > 0,
  );

  // Money set aside and money planned are two different questions, and only the
  // second one has a count and a ratio behind it.
  protected readonly hasPlan = computed(() => this.totalPlanned() > 0);

  readonly allLinesPointed = input(false);

  // Compares the amounts, because the rounded percentage hides the last 5 CHF
  // of 1'000, and needs a plan, because without one any amount is enough. The
  // lines must be pointed too: money recorded without a line reaches the total
  // while the line still waits in the list. `checkedCount` counts such a line
  // as met, so it cannot tell.
  protected readonly isComplete = computed(
    () =>
      this.totalPlanned() > 0 &&
      moneyDifference(this.totalRealized(), this.totalPlanned()) >= 0 &&
      this.allLinesPointed(),
  );
}
