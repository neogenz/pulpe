import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'pulpe-early-adopter-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, TranslocoPipe],
  template: `
    <div class="flex flex-col items-center gap-4 p-6">
      <div class="early-adopter-icon">
        <mat-icon>auto_awesome</mat-icon>
      </div>

      <h2 class="text-headline-small text-center">
        {{ 'earlyAdopter.title' | transloco }}
      </h2>

      <p class="text-body-medium text-on-surface-variant text-center max-w-xs">
        {{ 'earlyAdopter.message' | transloco }}
      </p>

      <p
        class="text-body-small text-on-surface-variant/70 text-center italic max-w-xs"
      >
        {{ 'earlyAdopter.signature' | transloco }}
      </p>

      <button
        matButton="tonal"
        (click)="close()"
        data-testid="early-adopter-close-button"
      >
        {{ 'earlyAdopter.close' | transloco }}
      </button>
    </div>
  `,
  styles: `
    .early-adopter-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: var(--mat-sys-tertiary-container);
    }

    .early-adopter-icon mat-icon {
      font-size: 32px;
      width: 32px;
      height: 32px;
      color: var(--mat-sys-on-tertiary-container);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EarlyAdopterDialog {
  readonly #dialogRef = inject(MatDialogRef<EarlyAdopterDialog>);

  protected close(): void {
    this.#dialogRef.close();
  }
}
