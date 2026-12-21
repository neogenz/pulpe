import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import type { LinkedCounterpart } from '../view-models/table-items.view-model';

@Component({
  selector: 'pulpe-counterpart-line',
  imports: [MatIconModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex items-center gap-1 min-w-0 text-on-surface-variant',
    'data-testid': 'counterpart-line',
  },
  template: `
    <mat-icon class="text-sm! shrink-0 h-auto! w-auto!" aria-hidden="true"
      >account_balance_wallet</mat-icon
    >
    <span class="truncate"
      >{{ counterpart().labelKey | transloco }} ·
      <span class="ph-no-capture">{{ counterpart().name }}</span></span
    >
  `,
})
export class CounterpartLine {
  readonly counterpart = input.required<LinkedCounterpart>();
}
