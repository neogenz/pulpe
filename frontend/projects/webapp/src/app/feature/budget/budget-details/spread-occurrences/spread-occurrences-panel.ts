import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslocoPipe } from '@jsverse/transloco';
import { BudgetDetailsStore } from '../store/budget-details-store';
import { SpreadOccurrencesSection } from './spread-occurrences-section';

/**
 * PUL-17 Lot C — read-only cross-month view of a spread group's occurrences.
 *
 * Thin desktop side-panel shell (~480px, slides from the right) over the shared
 * `pulpe-spread-occurrences-list`: header + close + loading/error, then the ui
 * list. The mobile bottom-sheet variant lives in
 * `spread-occurrences-bottom-sheet.ts`; both read the same occurrences from
 * `BudgetDetailsStore` and share the view-model builder.
 */
@Component({
  selector: 'pulpe-spread-occurrences-panel',
  imports: [
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    MatTooltipModule,
    TranslocoPipe,
    SpreadOccurrencesSection,
  ],
  template: `
    <div class="h-full flex flex-col bg-surface">
      <!-- Header -->
      <div class="p-5 border-b border-outline-variant">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0 flex items-center gap-3">
            <mat-icon class="text-primary! shrink-0">timelapse</mat-icon>
            <h2 class="text-title-large font-semibold ph-no-capture">
              {{
                'budgetLine.spread.panelTitle'
                  | transloco: { count: store.spreadOccurrences().length }
              }}
            </h2>
          </div>
          <button
            matIconButton
            (click)="close()"
            [matTooltip]="'common.close' | transloco"
            [attr.aria-label]="'common.close' | transloco"
            class="shrink-0"
          >
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </div>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto p-5">
        <pulpe-spread-occurrences-section placement="panel" />
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export class SpreadOccurrencesPanel {
  readonly #dialogRef = inject(MatDialogRef<SpreadOccurrencesPanel>);
  protected readonly store = inject(BudgetDetailsStore);

  protected close(): void {
    this.#dialogRef.close();
  }
}
