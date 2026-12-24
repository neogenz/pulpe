import { Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'pulpe-spread-month-chips',
  imports: [TranslocoPipe],
  template: `
    @if (months().length > 0) {
      <div
        role="group"
        [attr.aria-label]="'budget.spreadMonthsLabel' | transloco"
        class="flex flex-wrap gap-2"
        [attr.data-testid]="testIdPrefix() + '-months-grid'"
      >
        @for (month of months(); track month.key) {
          <button
            type="button"
            class="spread-month-chip"
            [class.is-selected]="month.isSelected"
            [attr.aria-pressed]="month.isSelected"
            (click)="toggled.emit(month.key)"
            [attr.data-testid]="testIdPrefix() + '-month-' + month.key"
          >
            {{ month.label }}
          </button>
        }
      </div>
    }
  `,
  styles: `
    /* No box of its own: with no month to show, the column of the dialog keeps a single gap. */
    :host {
      display: contents;
    }

    .spread-month-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 4.5rem;
      min-height: 2.75rem;
      padding: 0.375rem 0.75rem;
      border-radius: var(--mat-sys-corner-full);
      border: 1px solid var(--mat-sys-outline);
      color: var(--mat-sys-on-surface-variant);
      font: var(--mat-sys-label-large);
      cursor: pointer;
      transition:
        background-color 150ms var(--pulpe-ease-standard),
        color 150ms var(--pulpe-ease-standard),
        border-color 150ms var(--pulpe-ease-standard);

      &.is-selected {
        background-color: var(--mat-sys-primary);
        border-color: var(--mat-sys-primary);
        color: var(--mat-sys-on-primary);
        text-decoration: none;
      }

      &:not(.is-selected) {
        text-decoration: line-through;
      }

      &:focus-visible {
        outline: 2px solid var(--mat-sys-primary);
        outline-offset: 2px;
      }
    }
  `,
})
export class SpreadMonthChips {
  readonly months =
    input.required<
      readonly { key: string; label: string; isSelected: boolean }[]
    >();
  readonly testIdPrefix = input.required<string>();
  readonly toggled = output<string>();
}
