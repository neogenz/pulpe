import { Component, input } from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'pulpe-remember-device-field',
  imports: [FormField, MatCheckboxModule, TranslocoPipe],
  host: { class: 'flex flex-col' },
  template: `
    <mat-checkbox [formField]="field()" data-testid="remember-device-checkbox">
      <span class="text-body-medium text-on-surface">
        {{ 'auth.vaultCode.rememberDevice' | transloco }}
      </span>
    </mat-checkbox>
    <p
      class="pl-10 text-body-small text-on-surface-variant"
      data-testid="remember-device-hint"
    >
      {{ 'auth.vaultCode.rememberDeviceHint' | transloco }}
    </p>
  `,
})
export class RememberDeviceField {
  readonly field = input.required<FieldTree<boolean>>();
}
