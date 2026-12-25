import { Component, inject, signal } from '@angular/core';
import {
  MatDialogRef,
  MatDialogModule,
  MAT_DIALOG_DATA,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import {
  form,
  FormField,
  FormRoot,
  maxLength,
  min,
  required,
} from '@angular/forms/signals';
import { TranslocoPipe } from '@jsverse/transloco';
import type { OnboardingTransaction } from './complete-profile-store';
import {
  NAME_MAX_LENGTH,
  type SupportedCurrency,
  type TransactionKind,
} from 'pulpe-shared';
import { requiredText, touchedFieldErrors } from '@core/validators';
import { CurrencySuffix } from '@ui/currency-suffix';

export interface AddCustomExpenseDialogData {
  readonly currency: SupportedCurrency;
}

@Component({
  selector: 'pulpe-add-custom-expense-dialog',
  imports: [
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatButtonToggleModule,
    FormField,
    FormRoot,
    TranslocoPipe,
    CurrencySuffix,
  ],
  template: `
    <h2 mat-dialog-title class="text-headline-small">
      {{ 'completeProfile.customExpense.dialogTitle' | transloco }}
    </h2>

    <mat-dialog-content>
      <form [formRoot]="expenseForm" class="flex flex-col gap-4 density-1">
        <mat-button-toggle-group
          [formField]="expenseForm.type"
          [hideSingleSelectionIndicator]="true"
          class="w-full"
          [attr.aria-label]="
            'completeProfile.customExpense.kindToggleAriaLabel' | transloco
          "
          data-testid="custom-expense-kind"
        >
          <mat-button-toggle value="expense" class="flex-1">
            {{ 'completeProfile.customExpense.kindExpense' | transloco }}
          </mat-button-toggle>
          <mat-button-toggle value="saving" class="flex-1">
            {{ 'completeProfile.customExpense.kindSaving' | transloco }}
          </mat-button-toggle>
          <mat-button-toggle value="income" class="flex-1">
            {{ 'completeProfile.customExpense.kindIncome' | transloco }}
          </mat-button-toggle>
        </mat-button-toggle-group>

        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="w-full"
        >
          <mat-label>{{
            'completeProfile.customExpense.nameLabel' | transloco
          }}</mat-label>
          <input
            matInput
            [formField]="expenseForm.name"
            [placeholder]="
              'completeProfile.customExpense.namePlaceholder' | transloco
            "
            data-testid="custom-expense-name"
          />
        </mat-form-field>

        <mat-form-field
          appearance="outline"
          subscriptSizing="dynamic"
          class="w-full ph-no-capture"
        >
          <mat-label class="ph-no-capture">{{
            'completeProfile.customExpense.amountLabel' | transloco
          }}</mat-label>
          <input
            matInput
            type="number"
            [formField]="expenseForm.amount"
            placeholder="0.00"
            step="0.01"
            inputmode="decimal"
            data-testid="custom-expense-amount"
          />
          <pulpe-currency-suffix matTextSuffix [currency]="currency" />
          @if (amountErrors().required || amountErrors().parse) {
            <mat-error>{{
              'completeProfile.customExpense.amountRequired' | transloco
            }}</mat-error>
          } @else if (amountErrors().min) {
            <mat-error>{{
              'completeProfile.customExpense.amountMin' | transloco
            }}</mat-error>
          }
        </mat-form-field>
      </form>
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      <button matButton (click)="cancel()" data-testid="custom-expense-cancel">
        {{ 'common.cancel' | transloco }}
      </button>
      <button
        matButton="filled"
        (click)="submit()"
        [disabled]="!expenseForm().valid()"
        data-testid="custom-expense-submit"
      >
        <mat-icon>add</mat-icon>
        {{ 'common.add' | transloco }}
      </button>
    </mat-dialog-actions>
  `,
})
export class AddCustomExpenseDialog {
  readonly #dialogRef = inject(MatDialogRef<AddCustomExpenseDialog>);
  protected readonly currency =
    inject<AddCustomExpenseDialogData>(MAT_DIALOG_DATA).currency;

  protected readonly model = signal({
    type: 'expense' as TransactionKind,
    name: '',
    amount: null as number | null,
  });
  protected readonly expenseForm = form(this.model, (path) => {
    requiredText(path.name);
    maxLength(path.name, NAME_MAX_LENGTH);
    required(path.amount);
    min(path.amount, 0.01);
  });
  protected readonly amountErrors = touchedFieldErrors(
    () => this.expenseForm.amount,
    'required',
    'parse',
    'min',
  );

  protected submit(): void {
    const { name, amount, type } = this.model();
    if (!this.expenseForm().valid() || amount === null) return;
    const transaction: OnboardingTransaction = {
      name: name.trim(),
      amount,
      type,
      expenseType: 'fixed',
      isRecurring: true,
    };
    this.#dialogRef.close(transaction);
  }

  protected cancel(): void {
    this.#dialogRef.close();
  }
}
