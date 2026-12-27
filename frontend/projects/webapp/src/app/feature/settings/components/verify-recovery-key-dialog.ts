import { Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LoadingButton } from '@ui/loading-button/loading-button';
import { Toasts } from '@core/toasts/toasts';
import { firstValueFrom } from 'rxjs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { isExpectedBusinessApiError } from '@core/api/http-expected-business-noise';
import { EncryptionApi } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import {
  formatRecoveryKeyInput,
  recoveryKeyRules,
  touchedFieldErrors,
} from '@core/validators';
import { ErrorAlert } from '@ui/error-alert';

@Component({
  selector: 'pulpe-verify-recovery-key-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    LoadingButton,
    ErrorAlert,
    TranslocoPipe,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ 'settings.verifyRecoveryKeyTitle' | transloco }}
    </h2>

    <mat-dialog-content>
      <p class="text-body-medium text-on-surface-variant mb-4">
        {{ 'settings.verifyRecoveryKeyHint' | transloco }}
      </p>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="verify-recovery-key-dialog-error"
      />

      <form [formRoot]="verifyRecoveryForm">
        <mat-form-field
          appearance="outline"
          class="w-full"
          subscriptSizing="dynamic"
        >
          <mat-label>{{
            'settings.verifyRecoveryKeyLabel' | transloco
          }}</mat-label>
          <input
            matInput
            [formField]="verifyRecoveryForm.recoveryKey"
            data-testid="verify-recovery-key-dialog-input"
            autocomplete="off"
            spellcheck="false"
            (input)="formatRecoveryKeyAsUserTypes($event)"
          />
          @if (recoveryKeyErrors().pattern) {
            <mat-error>{{
              'auth.recoverVaultCode.recoveryKeyInvalidFormat' | transloco
            }}</mat-error>
          } @else if (recoveryKeyErrors().required) {
            <mat-error>{{
              'auth.recoverVaultCode.recoveryKeyRequired' | transloco
            }}</mat-error>
          }
        </mat-form-field>
      </form>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="pulpe-button-48">
      <button
        matButton
        mat-dialog-close
        data-testid="verify-recovery-key-dialog-cancel"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        testId="verify-recovery-key-dialog-submit"
        type="button"
        [loading]="verifyRecoveryForm().submitting()"
        [disabled]="verifyRecoveryForm().invalid()"
        [loadingText]="'common.loading' | transloco"
        (click)="confirm()"
      >
        {{ 'settings.verifyRecoveryKeySubmit' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
})
export class VerifyRecoveryKeyDialog {
  readonly #logger = inject(Logger);
  readonly #dialogRef = inject(MatDialogRef<VerifyRecoveryKeyDialog>);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #apiErrorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);
  readonly #toasts = inject(Toasts);

  protected readonly verifyRecoveryForm = form(
    signal({ recoveryKey: '' }),
    (path) => recoveryKeyRules(path.recoveryKey),
    { submission: { action: () => this.#verifyRecoveryKey() } },
  );
  protected readonly recoveryKeyErrors = touchedFieldErrors(
    () => this.verifyRecoveryForm.recoveryKey,
    'required',
    'pattern',
  );
  protected readonly errorMessage = signal('');

  protected formatRecoveryKeyAsUserTypes(event: Event): void {
    const input = event.target as HTMLInputElement;
    // Written on the input too: a refused character leaves the model as it was,
    // so the field alone would keep showing it.
    input.value = formatRecoveryKeyInput(input.value);
    this.verifyRecoveryForm.recoveryKey().value.set(input.value);
  }

  protected confirm(): Promise<boolean> {
    return submit(this.verifyRecoveryForm);
  }

  async #verifyRecoveryKey(): Promise<void> {
    this.errorMessage.set('');

    const { recoveryKey } = this.verifyRecoveryForm().value();

    try {
      await firstValueFrom(this.#encryptionApi.verifyRecoveryKey$(recoveryKey));
      this.#toasts.show(
        this.#transloco.translate('settings.verifyRecoveryKeySuccess'),
        { action: 'OK', duration: 4000 },
      );
      this.#dialogRef.close(true);
    } catch (error) {
      const message = this.#apiErrorLocalizer.localizeApiError(error);
      this.errorMessage.set(message);
      if (!isExpectedBusinessApiError(error)) {
        this.#logger.error('Recovery key verification failed', error);
      }
    }
  }
}
