import { Component, inject, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MatDialogModule,
  MatDialogRef,
  MAT_DIALOG_DATA,
} from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { TranslocoPipe } from '@jsverse/transloco';
import { EditTransactionForm } from './edit-transaction-form';
import { MOVEMENT_EFFECT_BLOCK_ID } from '@app/pattern/movement-effect/movement-effect-block';
import { type Transaction, type TransactionUpdate } from 'pulpe-shared';
import { DialogScrollEdges } from '@ui/dialogs/dialog-scroll-edges';
import { injectInPlaceSubmit } from '../../utils/in-place-submit';

export interface EditTransactionDialogData {
  transaction: Transaction;
  minDate: Date;
  maxDate: Date;
  /**
   * PUL-329 QA fix — the dialog submits itself and awaits the verdict: it
   * closes once this resolves. A refusal (e.g. 422 insufficient balance) shows
   * inside and leaves the typed values intact.
   */
  submit: (update: TransactionUpdate) => Promise<void>;
}

@Component({
  selector: 'pulpe-edit-transaction-dialog',
  providers: [
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: {
        appearance: 'outline',
      },
    },
  ],
  imports: [
    DialogScrollEdges,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    TranslocoPipe,
    EditTransactionForm,
  ],
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{ 'transactionForm.editTitle' | transloco }}
    </h2>

    <mat-dialog-content pulpeScrollEdges>
      <pulpe-edit-transaction-form
        #editForm
        class="block pt-4"
        [transaction]="data.transaction"
        [minDate]="data.minDate"
        [maxDate]="data.maxDate"
        (updateTransaction)="request.submit($event)"
        role="main"
        [attr.aria-label]="'transactionForm.editFormAriaLabel' | transloco"
      />
    </mat-dialog-content>

    @if (request.refusal(); as error) {
      <p role="alert" class="text-error text-body-small px-6 pb-2">
        {{ error }}
      </p>
    }

    <mat-dialog-actions align="end" class="gap-2">
      <button
        matButton="outlined"
        type="button"
        (click)="closeDialog()"
        [disabled]="editForm.isUpdating() || request.isSending()"
        [attr.aria-label]="'transactionForm.cancelAriaLabel' | transloco"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        type="button"
        [disabled]="!editForm.canSubmit() || request.isSending()"
        [attr.aria-describedby]="effectBlockId"
        (click)="submitForm()"
        [attr.aria-label]="'transactionForm.saveAriaLabel' | transloco"
      >
        <mat-icon aria-hidden="true">
          {{
            editForm.isUpdating() || request.isSending()
              ? 'hourglass_empty'
              : 'save'
          }}
        </mat-icon>
        {{ 'common.save' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
})
export class EditTransactionDialog {
  readonly #dialogRef = inject(
    MatDialogRef<EditTransactionDialog, TransactionUpdate>,
  );
  protected readonly data = inject<EditTransactionDialogData>(MAT_DIALOG_DATA);
  protected readonly editForm =
    viewChild.required<EditTransactionForm>('editForm');

  protected readonly effectBlockId = MOVEMENT_EFFECT_BLOCK_ID;
  protected readonly request = injectInPlaceSubmit<TransactionUpdate>(
    (update) => this.data.submit(update),
    (update) => this.#dialogRef.close(update),
  );

  protected closeDialog(): void {
    this.#dialogRef.close();
  }

  protected submitForm(): void {
    const form = this.editForm();
    if (form.canSubmit()) {
      form.onSubmit();
    }
  }
}
