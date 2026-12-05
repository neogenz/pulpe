import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';

@Component({
  selector: 'pulpe-loading-button',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      [matButton]="variant()"
      [color]="color()"
      [type]="type()"
      [class]="buttonClass()"
      [attr.data-testid]="testId()"
      [attr.aria-describedby]="describedBy()"
      [disabled]="loading() || disabled()"
    >
      @if (loading()) {
        <div class="flex items-center justify-center">
          <mat-progress-spinner
            mode="indeterminate"
            [diameter]="20"
            [attr.aria-label]="loadingText()"
            role="progressbar"
            class="pulpe-loading-indicator pulpe-loading-small mr-2 shrink-0"
          />
          <span aria-live="polite">{{ loadingText() }}</span>
        </div>
      } @else {
        <div class="flex items-center justify-center">
          @if (icon()) {
            <mat-icon>{{ icon() }}</mat-icon>
          }
          <ng-content />
        </div>
      }
    </button>
  `,
})
export class LoadingButton {
  readonly loading = input(false);
  readonly disabled = input(false);
  readonly variant = input<'filled' | 'outlined' | 'tonal' | ''>('filled');
  readonly color = input<'primary' | 'accent' | 'warn'>('primary');
  readonly type = input<'button' | 'submit'>('submit');
  readonly loadingText = input.required<string>();
  readonly icon = input<string>();
  readonly testId = input<string>();
  /** Id of the element that describes the button, read after its name. */
  readonly describedBy = input<string | null>(null);
  readonly fullWidth = input(true);

  protected readonly buttonClass = computed(() =>
    this.fullWidth() ? 'h-12 w-full' : 'h-12',
  );
}
