import { Component, inject, signal } from '@angular/core';
import {
  form,
  FormField,
  FormRoot,
  minLength,
  required,
  submit,
  type TreeValidationResult,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LoadingButton } from '@ui/loading-button/loading-button';
import { firstValueFrom } from 'rxjs';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import {
  AuthSessionService,
  AuthStore,
  PASSWORD_MIN_LENGTH,
  VAULT_CODE_LENGTH,
  vaultCodeRules,
} from '@core/auth';
import { DERIVE_CLIENT_KEY, EncryptionApi } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { ErrorAlert } from '@ui/error-alert';

@Component({
  selector: 'pulpe-delete-account-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    LoadingButton,
    ErrorAlert,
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
          <mat-form-field
            appearance="outline"
            class="w-full mb-2"
            subscriptSizing="dynamic"
          >
            <mat-label>{{ 'settings.pinCodeLabel' | transloco }}</mat-label>
            <input
              matInput
              [type]="isVaultCodeHidden() ? 'password' : 'text'"
              inputmode="numeric"
              [formField]="vaultCodeForm.vaultCode"
              data-testid="delete-confirm-vault-code-input"
            />
            <mat-icon matPrefix>lock</mat-icon>
            <button
              type="button"
              matIconButton
              matSuffix
              (click)="isVaultCodeHidden.set(!isVaultCodeHidden())"
              [attr.aria-label]="showPinLabel"
              [attr.aria-pressed]="!isVaultCodeHidden()"
            >
              <mat-icon>{{
                isVaultCodeHidden() ? 'visibility_off' : 'visibility'
              }}</mat-icon>
            </button>
            @if (vaultCodeErrors().required) {
              <mat-error>{{
                'settings.pinCodeRequired' | transloco
              }}</mat-error>
            } @else if (
              vaultCodeErrors().minLength || vaultCodeErrors().maxLength
            ) {
              <mat-error>{{
                'settings.pinCodeLength'
                  | transloco: { length: VAULT_CODE_LENGTH }
              }}</mat-error>
            } @else if (vaultCodeErrors().pattern) {
              <mat-error>{{
                'settings.pinCodeDigitsOnly' | transloco
              }}</mat-error>
            }
          </mat-form-field>
        </form>
      } @else {
        <form [formRoot]="deleteForm">
          <mat-form-field
            appearance="outline"
            class="w-full"
            subscriptSizing="dynamic"
          >
            <mat-label>{{ 'settings.password' | transloco }}</mat-label>
            <input
              matInput
              [type]="isPasswordHidden() ? 'password' : 'text'"
              [formField]="deleteForm.password"
              autocomplete="current-password"
              data-testid="delete-confirm-password-input"
              [placeholder]="passwordPlaceholder"
            />
            <mat-icon matPrefix>lock</mat-icon>
            <button
              type="button"
              matIconButton
              matSuffix
              (click)="isPasswordHidden.set(!isPasswordHidden())"
              [attr.aria-label]="showPasswordLabel"
              [attr.aria-pressed]="!isPasswordHidden()"
            >
              <mat-icon>{{
                isPasswordHidden() ? 'visibility_off' : 'visibility'
              }}</mat-icon>
            </button>
            @if (passwordErrors().required) {
              <mat-error>{{
                'settings.passwordRequired' | transloco
              }}</mat-error>
            } @else if (passwordErrors().minLength) {
              <mat-error>{{
                'settings.passwordMinLength'
                  | transloco: { min: PASSWORD_MIN_LENGTH }
              }}</mat-error>
            } @else if (deleteForm.password().getError('incorrect'); as error) {
              <mat-error>{{ error.message }}</mat-error>
            }
          </mat-form-field>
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
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);
  readonly #transloco = inject(TranslocoService);

  protected readonly showPasswordLabel = this.#transloco.translate(
    'settings.showPassword',
  );
  protected readonly showPinLabel = this.#transloco.translate(
    'settings.showPinCode',
  );
  protected readonly passwordPlaceholder = this.#transloco.translate(
    'settings.passwordPlaceholder',
  );

  protected readonly isOAuthOnly = this.#authStore.isOAuthOnly;
  protected readonly errorMessage = signal('');
  protected readonly isPasswordHidden = signal(true);
  protected readonly isVaultCodeHidden = signal(true);

  protected readonly PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;
  protected readonly VAULT_CODE_LENGTH = VAULT_CODE_LENGTH;

  protected readonly deleteForm = form(
    signal({ password: '' }),
    (path) => {
      required(path.password);
      minLength(path.password, PASSWORD_MIN_LENGTH);
    },
    { submission: { action: () => this.#verifyPassword() } },
  );
  protected readonly passwordErrors = touchedFieldErrors(
    () => this.deleteForm.password,
    'required',
    'minLength',
  );

  protected readonly vaultCodeForm = form(
    signal({ vaultCode: '' }),
    (path) => vaultCodeRules(path.vaultCode),
    { submission: { action: () => this.#verifyVaultCode() } },
  );
  protected readonly vaultCodeErrors = touchedFieldErrors(
    () => this.vaultCodeForm.vaultCode,
    'required',
    'minLength',
    'maxLength',
    'pattern',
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
      const { salt, kdfIterations } = await firstValueFrom(
        this.#encryptionApi.getSalt$(),
      );
      const clientKeyHex = await this.#deriveClientKey(
        vaultCode,
        salt,
        kdfIterations,
      );
      await firstValueFrom(this.#encryptionApi.validateKey$(clientKeyHex));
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
