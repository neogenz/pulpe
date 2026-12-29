import { Component, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe } from '@jsverse/transloco';
import { type TransactionCreate } from 'pulpe-shared';

import {
  CreateAllocatedTransactionForm,
  type CreateAllocatedTransactionData,
} from './form';

/** The amount field, which a withdrawal realization opens on and selects. */
export const AMOUNT_FIELD_SELECTOR = '[inputmode="decimal"]';

@Component({
  selector: 'pulpe-create-allocated-transaction-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    TranslocoPipe,
    CreateAllocatedTransactionForm,
  ],
  template: `
    <h2
      mat-dialog-title
      class="ph-no-capture amounts-visible text-headline-small"
    >
      {{
        'budget.newTransactionTitle' | transloco: { name: data.budgetLine.name }
      }}
    </h2>

    <mat-dialog-content>
      <pulpe-create-allocated-transaction-form
        #form
        class="block pt-4"
        [data]="data"
        (created)="close($event)"
        (focusin)="selectPrefilledAmount($event)"
      />
    </mat-dialog-content>

    @if (form.request.refusal(); as error) {
      <p
        role="alert"
        class="text-error text-body-small px-6 pb-2"
        data-testid="transaction-submit-error"
      >
        {{ error }}
      </p>
    }

    <mat-dialog-actions align="end">
      <button
        matButton
        (click)="close()"
        [disabled]="form.request.isSending()"
        data-testid="cancel-transaction"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        (click)="form.submit()"
        [disabled]="!form.canSubmit()"
        data-testid="save-transaction"
      >
        <mat-icon>add</mat-icon>
        {{ 'budget.transactionCreateButton' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
})
export class CreateAllocatedTransactionDialog {
  readonly #dialogRef = inject(
    MatDialogRef<CreateAllocatedTransactionDialog, TransactionCreate>,
  );
  readonly data = inject<CreateAllocatedTransactionData>(MAT_DIALOG_DATA);

  #hasSelectedPrefilledAmount = false;

  // Realizing a withdrawal opens on the prefilled amount (autoFocus set by
  // the dialog service). Chrome and Firefox put the caret at the start on
  // that programmatic focus, so typing "300" over "500" would give "300500".
  // Only that first focus selects: later clicks keep the caret where they land.
  protected selectPrefilledAmount(event: FocusEvent): void {
    const target = event.target;
    if (
      this.#hasSelectedPrefilledAmount ||
      !this.data.withdrawalRealization ||
      !(target instanceof HTMLInputElement) ||
      !target.matches(AMOUNT_FIELD_SELECTOR)
    ) {
      return;
    }
    this.#hasSelectedPrefilledAmount = true;
    target.select();
  }

  protected close(created?: TransactionCreate): void {
    this.#dialogRef.close(created);
  }
}
