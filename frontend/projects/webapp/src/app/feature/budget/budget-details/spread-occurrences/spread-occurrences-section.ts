import { Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe } from '@jsverse/transloco';
import { UserSettingsStore } from '@core/user-settings';
import { SpreadOccurrencesList } from '@ui/spread-occurrences-list';
import { CURRENCY_METADATA } from 'pulpe-shared';
import { BudgetDetailsStore } from '../store/budget-details-store';

/** The months of the spread group the page has selected: loading, refusal or list. */
@Component({
  selector: 'pulpe-spread-occurrences-section',
  imports: [
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
    SpreadOccurrencesList,
  ],
  template: `
    @let isInline = placement() === 'inline';
    @if (store.isSpreadOccurrencesLoading()) {
      <div class="flex justify-center" [class]="statePadding()">
        <mat-spinner [diameter]="isInline ? 28 : 36" />
      </div>
    } @else if (store.spreadOccurrencesError()) {
      @if (isInline) {
        <p class="text-body-small text-on-surface-variant">
          {{ 'budgetLine.spread.loadError' | transloco }}
        </p>
      } @else {
        <div
          class="text-center text-on-surface-variant"
          [class]="statePadding()"
        >
          <mat-icon class="mb-2 opacity-50">error_outline</mat-icon>
          <p class="text-body-medium">
            {{ 'budgetLine.spread.loadError' | transloco }}
          </p>
        </div>
      }
    } @else {
      <pulpe-spread-occurrences-list
        [occurrences]="store.spreadOccurrenceViewModels()"
        [tracker]="store.spreadTracker()"
        [currency]="currency()"
        [locale]="locale()"
        [isCurrentPeriod]="store.isViewingCurrentPeriod()"
        [density]="placement() === 'panel' ? 'comfortable' : 'compact'"
      />
    }
  `,
  host: { class: 'block' },
})
export class SpreadOccurrencesSection {
  protected readonly store = inject(BudgetDetailsStore);
  protected readonly currency = inject(UserSettingsStore).currency;
  // Date locale (fr-CH / fr-FR) for month names — NOT numberLocale (de-CH),
  // which would render the spread months in German ("Juni" instead of "juin").
  protected readonly locale = computed(
    () => CURRENCY_METADATA[this.currency()].locale,
  );

  /** `inline`: one block among others in the detail of a forecast. */
  readonly placement = input<'inline' | 'panel' | 'sheet'>('inline');

  protected readonly statePadding = computed(
    () => ({ inline: 'py-4', panel: 'py-10', sheet: 'py-8' })[this.placement()],
  );
}
