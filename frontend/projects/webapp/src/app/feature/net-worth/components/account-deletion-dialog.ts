import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';

export interface AccountDeletionDialogData {
  title: string;
  message: string;
  /** An archived account cannot be archived again. */
  canArchive: boolean;
}

export type AccountDeletionChoice = 'delete' | 'archive' | undefined;

/** Deleting a separated account: its movements return to the budget, so offer to archive instead. */
@Component({
  selector: 'pulpe-account-deletion-dialog',
  host: { 'data-testid': 'account-deletion-dialog' },
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  template: `
    <h2 mat-dialog-title class="ph-no-capture">{{ data.title }}</h2>

    <mat-dialog-content>
      <p
        class="ph-no-capture text-body-large text-on-surface whitespace-pre-line"
        data-testid="account-deletion-message"
      >
        {{ data.message }}
      </p>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton
        (click)="close(undefined)"
        data-testid="account-deletion-cancel-button"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      @if (data.canArchive) {
        <button
          matButton="outlined"
          (click)="close('archive')"
          data-testid="account-deletion-archive-button"
        >
          {{ 'netWorth.archiveInstead' | transloco }}
        </button>
      }
      <button
        matButton="filled"
        class="confirm-warn"
        (click)="close('delete')"
        data-testid="account-deletion-delete-button"
      >
        {{ 'common.delete' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
    }

    .confirm-warn {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountDeletionDialog {
  readonly #dialogRef = inject(MatDialogRef<AccountDeletionDialog>);
  protected readonly data = inject<AccountDeletionDialogData>(MAT_DIALOG_DATA);

  protected close(choice: AccountDeletionChoice): void {
    this.#dialogRef.close(choice);
  }
}
