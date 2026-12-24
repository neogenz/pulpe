import { Component, inject, signal } from '@angular/core';
import { form, FormField, FormRoot, submit } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LoadingButton } from '@ui/loading-button/loading-button';
import { firstValueFrom } from 'rxjs';

import { TranslocoService, TranslocoPipe } from '@jsverse/transloco';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import { DERIVE_CLIENT_KEY, EncryptionApi } from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { ErrorAlert } from '@ui/error-alert';

@Component({
  selector: 'pulpe-regenerate-recovery-key-dialog',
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
            [formField]="verificationForm.vaultCode"
            data-testid="verify-vault-code-input"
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
            <mat-error>{{ 'settings.pinCodeRequired' | transloco }}</mat-error>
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
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);
  readonly #transloco = inject(TranslocoService);

  protected readonly showPinLabel = this.#transloco.translate(
    'settings.showPinCode',
  );

  protected readonly errorMessage = signal('');
  protected readonly isVaultCodeHidden = signal(true);
  protected readonly VAULT_CODE_LENGTH = VAULT_CODE_LENGTH;

  protected readonly verificationForm = form(
    signal({ vaultCode: '' }),
    (path) => vaultCodeRules(path.vaultCode),
    { submission: { action: () => this.#verifyVaultCode() } },
  );
  protected readonly vaultCodeErrors = touchedFieldErrors(
    () => this.verificationForm.vaultCode,
    'required',
    'minLength',
    'maxLength',
    'pattern',
  );

  protected confirm(): Promise<boolean> {
    return submit(this.verificationForm);
  }

  async #verifyVaultCode(): Promise<void> {
    const { vaultCode } = this.verificationForm().value();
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
      this.#logger.error('Recovery key verification failed', error);
      this.errorMessage.set(this.#transloco.translate('settings.pinIncorrect'));
    }
  }
}
