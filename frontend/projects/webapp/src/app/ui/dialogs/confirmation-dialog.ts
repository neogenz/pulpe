import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  type MatDialog,
  type MatDialogConfig,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

export interface ConfirmationDialogData {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  confirmColor?: 'primary' | 'accent' | 'warn';
  /** A second way out, between the two others: the dialog closes with `'alternative'`. */
  alternativeText?: string;
}

@Component({
  selector: 'pulpe-confirmation-dialog',
  host: { 'data-testid': 'confirmation-dialog' },
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  template: `
    <h2 mat-dialog-title class="ph-no-capture">{{ data.title }}</h2>

    <mat-dialog-content>
      <p
        class="ph-no-capture text-body-large text-on-surface whitespace-pre-line"
      >
        {{ data.message }}
      </p>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        (click)="onCancel()"
        data-testid="confirmation-cancel-button"
      >
        {{ data.cancelText || ('common.cancel' | transloco) }}
      </button>
      @if (data.alternativeText) {
        <button
          matButton="outlined"
          (click)="onAlternative()"
          data-testid="confirmation-alternative-button"
        >
          {{ data.alternativeText }}
        </button>
      }
      <button
        matButton="filled"
        [class.warn-theme]="data.confirmColor === 'warn'"
        (click)="onConfirm()"
        data-testid="confirmation-confirm-button"
      >
        {{ data.confirmText || ('common.confirm' | transloco) }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class ConfirmationDialog {
  readonly #dialogRef = inject(MatDialogRef<ConfirmationDialog>);
  protected readonly data = inject<ConfirmationDialogData>(MAT_DIALOG_DATA);

  protected onConfirm(): void {
    this.#dialogRef.close(true);
  }

  protected onAlternative(): void {
    this.#dialogRef.close('alternative');
  }

  protected onCancel(): void {
    this.#dialogRef.close(false);
  }
}

/** True only on the confirm button: Escape and a click outside mean no. */
export async function confirm(
  dialog: MatDialog,
  data: ConfirmationDialogData,
  config?: Omit<MatDialogConfig, 'data'>,
): Promise<boolean> {
  const dialogRef = dialog.open(ConfirmationDialog, {
    width: '400px',
    ...config,
    data,
  });
  return (await firstValueFrom(dialogRef.afterClosed())) === true;
}
