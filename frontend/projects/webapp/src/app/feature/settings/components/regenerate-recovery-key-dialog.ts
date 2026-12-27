import { Component, inject, signal } from '@angular/core';
import { form, FormRoot, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { LoadingButton } from '@ui/loading-button/loading-button';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import { VaultCodeService } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { ErrorAlert } from '@ui/error-alert';
import { SecretField } from '@ui/secret-field';

@Component({
  selector: 'pulpe-regenerate-recovery-key-dialog',
  imports: [
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    LoadingButton,
    ErrorAlert,
    SecretField,
    TranslocoPipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'settings.regenerateKeyTitle' | transloco }}</h2>

    <mat-dialog-content>
      <div
        class="bg-error-container rounded-2xl p-4 mb-6 flex gap-3 items-start"
      >
        <mat-icon class="text-on-error-container! shrink-0">warning</mat-icon>
        <div class="space-y-1">
          <p class="text-body-medium text-on-error-container font-medium">
            {{ 'settings.regenerateKeyWarningTitle' | transloco }}
          </p>
          <p class="text-body-small text-on-error-container opacity-90">
            {{ 'settings.regenerateKeyWarning' | transloco }}
          </p>
        </div>
      </div>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="regenerate-key-error"
      />

      <form [formRoot]="verificationForm">
        <pulpe-secret-field
          class="mb-2"
          [field]="verificationForm.vaultCode"
          [label]="'settings.pinCodeLabel' | transloco"
          [toggleLabel]="'settings.showPinCode' | transloco"
          [errors]="{
            required: 'settings.pinCodeRequired' | transloco,
            minLength: 'settings.pinCodeLength' | transloco: pinLength,
            maxLength: 'settings.pinCodeLength' | transloco: pinLength,
            pattern: 'settings.pinCodeDigitsOnly' | transloco,
          }"
          subscriptSizing="dynamic"
          testId="verify-vault-code-input"
          numeric
        />
      </form>
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="pulpe-button-48">
      <button matButton mat-dialog-close data-testid="cancel-button">
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        type="button"
        testId="submit-regenerate-button"
        [loading]="verificationForm().submitting()"
        [disabled]="!verificationForm().valid()"
        [loadingText]="'common.loading' | transloco"
        (click)="confirm()"
      >
        {{ 'settings.regenerateKeySubmit' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
})
export class RegenerateRecoveryKeyDialog {
  readonly #logger = inject(Logger);
  readonly #dialogRef = inject(MatDialogRef<RegenerateRecoveryKeyDialog>);
  readonly #vaultCode = inject(VaultCodeService);
  readonly #transloco = inject(TranslocoService);

  protected readonly errorMessage = signal('');
  protected readonly pinLength = { length: VAULT_CODE_LENGTH };

  protected readonly verificationForm = form(
    signal({ vaultCode: '' }),
    (path) => vaultCodeRules(path.vaultCode),
    { submission: { action: () => this.#verifyVaultCode() } },
  );

  protected confirm(): Promise<boolean> {
    return submit(this.verificationForm);
  }

  async #verifyVaultCode(): Promise<void> {
    const { vaultCode } = this.verificationForm().value();
    this.errorMessage.set('');

    try {
      await this.#vaultCode.verify(vaultCode);
      this.#dialogRef.close(true);
    } catch (error) {
      this.#logger.error('Recovery key verification failed', error);
      this.errorMessage.set(this.#transloco.translate('settings.pinIncorrect'));
    }
  }
}
