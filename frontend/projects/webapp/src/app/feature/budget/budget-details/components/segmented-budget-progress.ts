import { Component, computed, input } from '@angular/core';
import type { BudgetConsumptionState } from '../view-models/budget-item-constants';

@Component({
  selector: 'pulpe-segmented-budget-progress',
  template: `
    <div class="flex gap-0.5" [style.height.px]="height()">
      @for (i of segments(); track i) {
        <div
          class="flex-1 rounded-full transition-colors"
          [class.bg-secondary]="
            i <= filledSegmentCount() && consumptionState() === 'healthy'
          "
          [class.bg-financial-warning]="
            i <= filledSegmentCount() && consumptionState() === 'near-limit'
          "
          [class.bg-financial-over-budget]="
            consumptionState() === 'over-budget'
          "
          [class.bg-outline-variant/40]="
            consumptionState() !== 'over-budget' && i > filledSegmentCount()
          "
        ></div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class SegmentedBudgetProgress {
  readonly percentage = input.required<number>();
  readonly consumptionState = input.required<BudgetConsumptionState>();
  readonly segmentCount = input(10);
  readonly height = input(6);

  protected readonly segments = computed(() =>
    Array.from({ length: this.segmentCount() }, (_, i) => i + 1),
  );

  protected readonly segmentValue = computed(() => 100 / this.segmentCount());

  protected readonly filledSegmentCount = computed(
    () => this.percentage() / this.segmentValue(),
  );
}
