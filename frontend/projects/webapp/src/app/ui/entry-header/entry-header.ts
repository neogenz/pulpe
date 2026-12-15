import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'pulpe-entry-header',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block text-center mb-8' },
  template: `
    @if (icon(); as name) {
      <mat-icon
        class="text-6xl! w-auto! h-auto! text-primary!"
        aria-hidden="true"
        >{{ name }}</mat-icon
      >
    }
    <h1
      class="text-headline-large md:text-display-small font-bold text-on-surface mb-2 leading-tight"
      [attr.data-testid]="titleTestId()"
    >
      {{ title() }}
    </h1>
    @if (subtitle()) {
      <p class="text-body-large text-on-surface-variant">{{ subtitle() }}</p>
    }
    <ng-content />
  `,
})
export class EntryHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly icon = input<string>();
  readonly titleTestId = input<string>();
}
