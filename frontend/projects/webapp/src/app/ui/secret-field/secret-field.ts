import {
  booleanAttribute,
  Component,
  computed,
  input,
  model,
} from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import {
  MatFormFieldModule,
  type SubscriptSizing,
} from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

/** A password or a PIN: masked, with a button to read it when `toggleLabel` is given. */
@Component({
  selector: 'pulpe-secret-field',
  imports: [
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  host: { class: 'inline-flex w-full' },
  template: `
    <mat-form-field
      appearance="outline"
      class="w-full"
      [subscriptSizing]="subscriptSizing()"
    >
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        [class]="
          wideDigits()
            ? 'tabular-nums! text-title-large! tracking-[0.3em]!'
            : ''
        "
        [type]="masked() ? 'password' : 'text'"
        [attr.inputmode]="numeric() ? 'numeric' : null"
        [attr.autocomplete]="autocomplete()"
        [formField]="field()"
        [placeholder]="placeholder()"
        [attr.data-testid]="testId()"
      />
      @if (lockIcon()) {
        <mat-icon matPrefix>lock</mat-icon>
      }
      @if (toggleLabel(); as label) {
        <button
          type="button"
          matIconButton
          matSuffix
          (click)="masked.set(!masked())"
          [attr.aria-label]="label"
          [attr.aria-pressed]="!masked()"
        >
          <mat-icon>{{ masked() ? 'visibility_off' : 'visibility' }}</mat-icon>
        </button>
      }
      @if (hint(); as hint) {
        <mat-hint>{{ hint }}</mat-hint>
      }
      @if (error(); as error) {
        <mat-error>{{ error }}</mat-error>
      }
    </mat-form-field>
  `,
})
export class SecretField {
  readonly field = input.required<FieldTree<string>>();
  readonly label = input.required<string>();
  readonly testId = input.required<string>();
  /**
   * Text of each kind of error, the most useful first: only one shows, once the
   * field is touched. An error that carries its own message needs no entry.
   */
  readonly errors = input<Readonly<Record<string, string>>>({});
  readonly placeholder = input('');
  readonly hint = input<string>();
  readonly autocomplete = input<string>();
  readonly toggleLabel = input<string>();
  readonly subscriptSizing = input<SubscriptSizing>('fixed');
  readonly numeric = input(false, { transform: booleanAttribute });
  readonly wideDigits = input(false, { transform: booleanAttribute });
  readonly lockIcon = input(true);
  /** Two-way, for a second field that has no button and follows this one. */
  readonly masked = model(true);

  protected readonly error = computed(() => {
    const errors = this.field()().errors();
    const kind = Object.keys(this.errors()).find((k) =>
      errors.some((error) => error.kind === k),
    );
    return kind
      ? this.errors()[kind]
      : errors.find((error) => error.message)?.message;
  });
}
