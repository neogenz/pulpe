import { Component, input, output, model } from '@angular/core';
import type { SupportedCurrency } from 'pulpe-shared';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { CurrencySuffix } from '@ui/currency-suffix';

@Component({
  selector: 'pulpe-currency-input',
  imports: [
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    CurrencySuffix,
  ],
  template: `
    <mat-form-field class="w-full" appearance="outline">
      @if (icon()) {
        <mat-icon matPrefix class="mr-3 text-on-surface-variant/70">{{
          icon()
        }}</mat-icon>
      }
      <mat-label class="ph-no-capture">{{ label() }}</mat-label>
      <!-- ngModel gives null for a text the browser cannot read as a number (« 12e »); a
           Signal Forms field would keep the previous amount, and the parents would send it. -->
      <input
        #amountModel="ngModel"
        matInput
        type="number"
        inputmode="decimal"
        class="ph-no-capture"
        [(ngModel)]="value"
        [placeholder]="placeholder()"
        [attr.aria-describedby]="errorId() || null"
        [attr.aria-invalid]="
          errorId() || (amountModel.touched && amountModel.invalid)
            ? 'true'
            : null
        "
        [required]="required()"
        [min]="required() ? 0.01 : 0"
        step="0.01"
        [attr.data-testid]="testId()"
      />
      <pulpe-currency-suffix
        matTextSuffix
        [showSelector]="showCurrencySelector()"
        [currency]="currency()"
        (currencyChange)="currencyChange.emit($event)"
      />
      @if (hint()) {
        <mat-hint class="ph-no-capture">{{ hint() }}</mat-hint>
      }
      @if (
        requiredError() &&
        amountModel.touched &&
        (amountModel.hasError('required') || amountModel.hasError('min'))
      ) {
        <mat-error>{{ requiredError() }}</mat-error>
      }
    </mat-form-field>
  `,
  // The stepper arrows of a number input eat into a narrow field and make its
  // dialog content a few pixels taller on hover.
  styles: `
    input[type='number'] {
      appearance: textfield;
    }
    input[type='number']::-webkit-inner-spin-button,
    input[type='number']::-webkit-outer-spin-button {
      appearance: none;
      margin: 0;
    }
  `,
})
export class CurrencyInput {
  readonly label = input.required<string>();
  readonly value = model<number | null>(null);
  readonly placeholder = input<string>('0.00');
  readonly icon = input<string | null>(null);
  /** Free text under the field. */
  readonly hint = input<string>();
  /** Id of the element carrying this field's error message. Its presence is
   *  what marks the field invalid for assistive tech, so pass it only while
   *  the error is on screen. */
  readonly errorId = input<string>();
  readonly required = input<boolean>(false);
  /** Localized error shown after a required amount has been visited but left
   * empty or non-positive. */
  readonly requiredError = input<string>();
  readonly testId = input<string>('currency-input');
  readonly currency = input<SupportedCurrency>('CHF');
  readonly showCurrencySelector = input<boolean>(false);
  readonly currencyChange = output<SupportedCurrency>();
}
