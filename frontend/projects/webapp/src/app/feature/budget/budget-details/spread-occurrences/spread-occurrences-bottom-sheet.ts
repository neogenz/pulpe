import { Component, inject } from '@angular/core';
import { MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { BudgetDetailsStore } from '../store/budget-details-store';
import { SpreadOccurrencesSection } from './spread-occurrences-section';

/**
 * PUL-17 Lot C — mobile bottom-sheet variant of the spread occurrences view.
 * Thin shell over the shared `pulpe-spread-occurrences-list` (compact density);
 * same data + view-model as the desktop side-panel; read-only.
 */
@Component({
  selector: 'pulpe-spread-occurrences-bottom-sheet',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    SpreadOccurrencesSection,
  ],
  template: `
    <div class="flex flex-col gap-4 pb-6">
      <div
        class="w-9 h-1 bg-outline-variant rounded-sm mx-auto mt-3 mb-1"
      ></div>

      <!-- Header -->
      <div class="flex justify-between items-center gap-3">
        <div class="min-w-0 flex items-center gap-2">
          <mat-icon class="text-primary! shrink-0">timelapse</mat-icon>
          <h2 class="text-title-large text-on-surface m-0 ph-no-capture">
            {{
              'budgetLine.spread.panelTitle'
                | transloco: { count: store.spreadOccurrences().length }
            }}
          </h2>
        </div>
        <button
          matIconButton
          (click)="close()"
          [attr.aria-label]="'common.close' | transloco"
        >
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <!-- Body -->
      <pulpe-spread-occurrences-section
        placement="sheet"
        class="max-h-[60vh] overflow-y-auto"
      />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class SpreadOccurrencesBottomSheet {
  readonly #bottomSheetRef = inject(
    MatBottomSheetRef<SpreadOccurrencesBottomSheet>,
  );
  protected readonly store = inject(BudgetDetailsStore);

  protected close(): void {
    this.#bottomSheetRef.dismiss();
  }
}
