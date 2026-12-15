import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'pulpe-section-header',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Below 360px the action takes its own line: a title and a 161px button do not share 288px.
  template: `
    <div
      class="px-1 flex items-center justify-between gap-3 max-[360px]:flex-col max-[360px]:items-start"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div
          class="w-10 h-10 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center shrink-0"
        >
          <mat-icon aria-hidden="true">{{ icon() }}</mat-icon>
        </div>
        <div class="min-w-0">
          <h2 class="text-title-medium font-bold text-on-surface leading-tight">
            {{ title() }}
          </h2>
          <ng-content />
        </div>
      </div>
      <ng-content select="[action]" />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class SectionHeader {
  readonly icon = input.required<string>();
  readonly title = input.required<string>();
}
