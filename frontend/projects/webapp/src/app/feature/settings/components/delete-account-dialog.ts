import { Component, inject, signal } from '@angular/core';
import {
  form,
  FormRoot,
  minLength,
  required,
  submit,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { LoadingButton } from '@ui/loading-button/loading-button';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import {
  AuthSessionService,
  AuthStore,
  VAULT_CODE_LENGTH,
  vaultCodeRules,
} from '@core/auth';
import { VaultCodeService } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { ErrorAlert } from '@ui/error-alert';
import { SecretField } from '@ui/secret-field';
import { PASSWORD_MIN_LENGTH } from 'pulpe-shared';

@Component({
  selector: 'pulpe-delete-account-dialog',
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
    <div class="flex items-center justify-between pr-2">
      <h2 mat-dialog-title>{{ 'settings.deleteAccountTitle' | transloco }}</h2>
      <button
        matIconButton
        mat-dialog-close
        [aria-label]="'common.close' | transloco"
        class="text-outline! shrink-0"
      >
        <mat-icon>close</mat-icon>
      </button>
    </div>

    <mat-dialog-content>
      <p class="text-body-medium text-on-surface-variant mb-6">
        {{ 'settings.deleteAccountWarning' | transloco }}
      </p>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="delete-account-error"
      />

      @if (isOAuthOnly()) {
        <form [formRoot]="vaultCodeForm">
          <pulpe-secret-field
            class="mb-2"
            [field]="vaultCodeForm.vaultCode"
            [label]="'settings.pinCodeLabel' | transloco"
            [toggleLabel]="'settings.showPinCode' | transloco"
            [errors]="{
              required: 'settings.pinCodeRequired' | transloco,
              minLength: 'settings.pinCodeLength' | transloco: pinLength,
              maxLength: 'settings.pinCodeLength' | transloco: pinLength,
              pattern: 'settings.pinCodeDigitsOnly' | transloco,
            }"
            subscriptSizing="dynamic"
            testId="delete-confirm-vault-code-input"
            numeric
          />
        </form>
      } @else {
        <form [formRoot]="deleteForm">
          <pulpe-secret-field
            [field]="deleteForm.password"
            [label]="'settings.password' | transloco"
            [placeholder]="'settings.passwordPlaceholder' | transloco"
            [toggleLabel]="'settings.showPassword' | transloco"
            [errors]="{
              required: 'settings.passwordRequired' | transloco,
              minLength:
                'settings.passwordMinLength'
                | transloco: { min: PASSWORD_MIN_LENGTH },
            }"
            autocomplete="current-password"
            subscriptSizing="dynamic"
            testId="delete-confirm-password-input"
          />
        </form>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="pulpe-button-48 gap-2">
      <button matButton mat-dialog-close>
        {{ 'common.cancel' | transloco }}
      </button>
      <pulpe-loading-button
        [fullWidth]="false"
        class="warn-theme"
        type="button"
        testId="confirm-delete-account-button"
        [loading]="vaultCodeForm().submitting() || deleteForm().submitting()"
        [disabled]="
          isOAuthOnly() ? !vaultCodeForm().valid() : !deleteForm().valid()
        "
        [loadingText]="'common.loading' | transloco"
        (click)="confirm()"
      >
        {{ 'settings.deleteAccountConfirm' | transloco }}
      </pulpe-loading-button>
    </mat-dialog-actions>
  `,
  styles: `
    :host {
      display: block;
    }
  `,
})
export class DeleteAccountDialog {
  readonly #logger = inject(Logger);
  readonly #dialogRef = inject(MatDialogRef<DeleteAccountDialog>);
  readonly #authSession = inject(AuthSessionService);
  readonly #authStore = inject(AuthStore);
  readonly #vaultCode = inject(VaultCodeService);
  readonly #transloco = inject(TranslocoService);

  protected readonly isOAuthOnly = this.#authStore.isOAuthOnly;
  protected readonly errorMessage = signal('');

  protected readonly PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;
  protected readonly pinLength = { length: VAULT_CODE_LENGTH };

  protected readonly deleteForm = form(
    signal({ password: '' }),
    (path) => {
      required(path.password);
      minLength(path.password, PASSWORD_MIN_LENGTH);
    },
    { submission: { action: () => this.#verifyPassword() } },
  );
  protected readonly vaultCodeForm = form(
    signal({ vaultCode: '' }),
    (path) => vaultCodeRules(path.vaultCode),
    { submission: { action: () => this.#verifyVaultCode() } },
  );

  protected confirm(): Promise<boolean> {
    return this.isOAuthOnly()
      ? submit(this.vaultCodeForm)
      : submit(this.deleteForm);
  }

  async #verifyVaultCode(): Promise<void> {
    const { vaultCode } = this.vaultCodeForm().value();
    this.errorMessage.set('');

    try {
      await this.#vaultCode.verify(vaultCode);
      this.#dialogRef.close(true);
    } catch (error) {
      this.#logger.error(
        'Vault code verification failed for account deletion',
        error,
      );
      this.errorMessage.set(this.#transloco.translate('settings.pinIncorrect'));
    }
  }

  async #verifyPassword(): Promise<TreeValidationResult> {
    const { password } = this.deleteForm().value();
    this.errorMessage.set('');

    try {
      const verifyResult = await this.#authSession.verifyPassword(password);
      if (!verifyResult.success) {
        return {
          kind: 'incorrect',
          message:
            verifyResult.error ??
            this.#transloco.translate('settings.passwordIncorrect'),
          fieldTree: this.deleteForm.password,
        };
      }

      this.#dialogRef.close(true);
    } catch (error) {
      this.#logger.error('Account deletion verification failed', error);
      this.errorMessage.set(
        this.#transloco.translate('settings.deleteAccountVerificationFailed'),
      );
    }
  }
}
