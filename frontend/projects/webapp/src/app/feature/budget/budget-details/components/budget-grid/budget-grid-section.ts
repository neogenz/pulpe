import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { BudgetDetailsStore } from '../../store/budget-details-store';

/**
 * Collapsible section group for budget categories
 *
 * Visual structure:
 * ┌──────────────────────────────────────────────────────────────┐
 * │  📥 Revenus (3)                                    [▼]       │
 * ├──────────────────────────────────────────────────────────────┤
 * │ ┌─────────────┐ ┌─────────────┐ ┌─────────────┐              │
 * │ │   Card 1    │ │   Card 2    │ │   Card 3    │              │
 * │ └─────────────┘ └─────────────┘ └─────────────┘              │
 * └──────────────────────────────────────────────────────────────┘
 */
@Component({
  selector: 'pulpe-budget-grid-section',
  imports: [MatExpansionModule, MatIconModule],
  template: `
    <mat-expansion-panel
      [expanded]="expanded()"
      (opened)="store.setSectionExpanded(foldKey(), true)"
      (closed)="store.setSectionExpanded(foldKey(), false)"
    >
      <mat-expansion-panel-header
        class="!bg-surface-container !rounded-corner-large hover:!bg-surface-container-high"
      >
        <mat-panel-title>
          <div class="flex items-center gap-2">
            <mat-icon class="text-lg text-on-surface-variant">{{
              icon()
            }}</mat-icon>
            <span class="text-title-medium font-semibold">{{ title() }}</span>
            <span class="text-label-medium text-on-surface-variant">
              ({{ itemCount() }})
            </span>
          </div>
        </mat-panel-title>
      </mat-expansion-panel-header>

      <!-- Grid container for cards -->
      <div
        class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-4 items-stretch"
      >
        <ng-content />
      </div>
    </mat-expansion-panel>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  host: { class: 'pulpe-budget-grid-section' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BudgetGridSection {
  readonly title = input.required<string>();
  /** Identifies this fold state in the store; the same title can appear in several grids. */
  readonly foldKey = input.required<string>();
  readonly icon = input.required<string>();
  readonly itemCount = input.required<number>();

  protected readonly store = inject(BudgetDetailsStore);
  protected readonly expanded = computed(
    () => !this.store.collapsedSections().has(this.foldKey()),
  );
}
