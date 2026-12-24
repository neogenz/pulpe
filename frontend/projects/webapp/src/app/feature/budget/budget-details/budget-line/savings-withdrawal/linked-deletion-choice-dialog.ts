import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslocoPipe } from '@jsverse/transloco';
import type { BudgetLineSavingsWithdrawalDeleteQuery } from 'pulpe-shared';

export type LinkedDeletionChoice =
  BudgetLineSavingsWithdrawalDeleteQuery['scope'];

export interface LinkedDeletionChoiceDialogData {
  readonly amount: string;
  readonly incomeMonth: string;
  readonly savingMonth: string;
}

/**
 * PUL-292 (CA9) — three-way choice for deleting one half of a savings-withdrawal
 * couple. `ConfirmationDialog` is strictly binary, so this is a dedicated dialog
 * (never hijack its `cancelText`).
 */
@Component({
  selector: 'pulpe-linked-deletion-choice-dialog',
  host: { 'data-testid': 'linked-deletion-choice-dialog' },
  imports: [MatDialogModule, MatButtonModule, TranslocoPipe],
  template: `
    @let heading = 'budget.savingsWithdrawal.deleteTitle' | transloco;
    <h2 mat-dialog-title>{{ heading }}</h2>

    <mat-dialog-content>
      <p
        class="ph-no-capture whitespace-pre-line text-body-large text-on-surface"
      >
        {{ 'budget.savingsWithdrawal.deleteMessage' | transloco: data }}
      </p>
    </mat-dialog-content>

    <mat-dialog-actions class="choices gap-2">
      <button
        matButton="outlined"
        class="w-full"
        (click)="chooseRepayment()"
        data-testid="linked-deletion-delete-repayment"
      >
        {{ 'budget.savingsWithdrawal.deleteRepayment' | transloco }}
      </button>
      <button
        matButton="filled"
        class="warn-theme w-full"
        (click)="choosePair()"
        data-testid="linked-deletion-delete-pair"
      >
        {{ 'budget.savingsWithdrawal.deletePair' | transloco }}
      </button>
      <button matButton (click)="cancel()" data-testid="linked-deletion-cancel">
        {{ 'budget.savingsWithdrawal.deleteCancel' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
    }

    .choices {
      flex-direction: column;
      align-items: stretch;
    }
  `,
})
export class LinkedDeletionChoiceDialog {
  readonly #dialogRef =
    inject<MatDialogRef<LinkedDeletionChoiceDialog, LinkedDeletionChoice>>(
      MatDialogRef,
    );
  protected readonly data =
    inject<LinkedDeletionChoiceDialogData>(MAT_DIALOG_DATA);

  protected chooseRepayment(): void {
    this.#dialogRef.close('repayment');
  }

  protected choosePair(): void {
    this.#dialogRef.close('pair');
  }

  protected cancel(): void {
    this.#dialogRef.close();
  }
}
