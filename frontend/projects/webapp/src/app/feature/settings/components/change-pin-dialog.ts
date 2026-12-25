import { Component, computed, inject, signal } from '@angular/core';
import { form, FormRoot, maxLength, required } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { LoadingButton } from '@ui/loading-button/loading-button';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

import { API_ERROR_CODES } from 'pulpe-shared';

import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import {
  ClientKeyService,
  EncryptionApi,
  VaultCodeService,
} from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { STORAGE_KEYS } from '@core/storage/storage-keys';
import { StorageService } from '@core/storage/storage.service';
import { ErrorAlert } from '@ui/error-alert';
import { SecretField } from '@ui/secret-field';
import { fieldsMatch } from '@core/validators';

@Component({
  selector: 'pulpe-change-pin-dialog',
  imports: [
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    LoadingButton,
    TranslocoPipe,
    ErrorAlert,
    SecretField,
  ],
  template: `
    <h2 mat-dialog-title class="pb-2!">
      @if (step() === 1) {
        {{ 'settings.changePin.title' | transloco }}
      } @else {
        {{ 'settings.changePin.titleNewPin' | transloco }}
      }
    </h2>

    <mat-dialog-content>
      <p class="text-body-medium text-on-surface-variant mb-4">
        @if (step() === 1) {
          {{ 'settings.changePin.descriptionStep1' | transloco: pinLength }}
        } @else {
          {{ 'settings.changePin.descriptionStep2' | transloco: pinLength }}
        }
      </p>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="change-pin-error"
      />

      @if (step() === 1) {
        <form id="change-old-pin-form" [formRoot]="oldPinForm">
          <pulpe-secret-field
            [field]="oldPinForm.oldPin"
            [label]="'settings.changePin.oldPinLabel' | transloco"
            [toggleLabel]="
              (isOldPinHidden()
                ? 'settings.changePin.showPin'
                : 'settings.changePin.hidePin'
              ) | transloco
            "
            [(masked)]="isOldPinHidden"
            [errors]="{
              required: 'settings.changePin.oldPinRequired' | transloco,
              minLength: 'settings.pinCodeLength' | transloco: pinLength,
              maxLength: 'settings.pinCodeLength' | transloco: pinLength,
              pattern: 'settings.pinCodeDigitsOnly' | transloco,
            }"
            subscriptSizing="dynamic"
            testId="change-pin-old-pin-input"
            numeric
          />
        </form>
      } @else {
        <form
          id="change-new-pin-form"
          class="space-y-4"
          [formRoot]="newPinForm"
        >
          <pulpe-secret-field
            [field]="newPinForm.newPin"
            [label]="'settings.changePin.newPinLabel' | transloco"
            [toggleLabel]="
              (isNewPinHidden()
                ? 'settings.changePin.showPin'
                : 'settings.changePin.hidePin'
              ) | transloco
            "
            [(masked)]="isNewPinHidden"
            [errors]="{
              required: 'settings.changePin.newPinRequired' | transloco,
              minLength: 'settings.pinCodeLength' | transloco: pinLength,
              maxLength: 'settings.pinCodeLength' | transloco: pinLength,
              pattern: 'settings.pinCodeDigitsOnly' | transloco,
            }"
            subscriptSizing="dynamic"
            testId="change-pin-new-pin-input"
            numeric
          />
          <pulpe-secret-field
            [field]="newPinForm.confirmPin"
            [label]="'auth.vaultCode.confirmPinLabel' | transloco"
            [masked]="isNewPinHidden()"
            [errors]="{
              required: 'auth.vaultCode.confirmPinRequired' | transloco,
              pinsMismatch: 'auth.vaultCode.pinsMismatch' | transloco,
            }"
            subscriptSizing="dynamic"
            testId="change-pin-confirm-pin-input"
            numeric
          />
        </form>
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end" class="pulpe-button-48">
      <button
        matButton
        mat-dialog-close
        data-testid="change-pin-cancel-button"
        [disabled]="isSubmitting()"
      >
        {{ 'common.cancel' | transloco }}
      </button>
      @if (step() === 1) {
        <pulpe-loading-button
          [fullWidth]="false"
          testId="change-pin-submit-button"
          form="change-old-pin-form"
          [loading]="isSubmitting()"
          [disabled]="!oldPinForm().valid()"
          [loadingText]="'common.loading' | transloco"
        >
          {{ 'common.next' | transloco }}
        </pulpe-loading-button>
      } @else {
        <pulpe-loading-button
          [fullWidth]="false"
          testId="change-pin-submit-button"
          form="change-new-pin-form"
          [loading]="isSubmitting()"
          [disabled]="!newPinForm().valid()"
          [loadingText]="'common.loading' | transloco"
        >
          {{ 'common.confirm' | transloco }}
        </pulpe-loading-button>
      }
    </mat-dialog-actions>
  `,
})
export class ChangePinDialog {
  readonly #dialogRef = inject(MatDialogRef<ChangePinDialog>);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #logger = inject(Logger);
  readonly #storage = inject(StorageService);
  readonly #transloco = inject(TranslocoService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);
  readonly #vaultCode = inject(VaultCodeService);

  protected readonly step = signal<1 | 2>(1);
  protected readonly isSubmitting = computed(
    () => this.oldPinForm().submitting() || this.newPinForm().submitting(),
  );
  protected readonly errorMessage = signal('');
  protected readonly isOldPinHidden = signal(true);
  protected readonly isNewPinHidden = signal(true);

  #oldClientKey = '';

  protected readonly pinLength = { length: VAULT_CODE_LENGTH };

  protected readonly oldPinForm = form(
    signal({ oldPin: '' }),
    (path) => vaultCodeRules(path.oldPin),
    { submission: { action: () => this.#verifyOldPin() } },
  );

  protected readonly newPinForm = form(
    signal({ newPin: '', confirmPin: '' }),
    (path) => {
      vaultCodeRules(path.newPin);
      required(path.confirmPin);
      maxLength(path.confirmPin, VAULT_CODE_LENGTH);
      fieldsMatch(path.confirmPin, path.newPin, 'pinsMismatch');
    },
    { submission: { action: () => this.#changePin() } },
  );

  async #verifyOldPin(): Promise<void> {
    const { oldPin } = this.oldPinForm().value();

    this.errorMessage.set('');

    try {
      this.#oldClientKey = await this.#vaultCode.verify(oldPin);
      this.oldPinForm().reset({ oldPin: '' });
      this.step.set(2);
    } catch (error) {
      const isExpected =
        isApiError(error) &&
        (error.code === API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED ||
          error.status === 429);
      if (!isExpected) {
        this.#logger.error('Failed to fetch salt for PIN change', error);
      }
      this.errorMessage.set(
        this.#errorLocalizer.localizeApiError(error, {
          [API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED]:
            'settings.changePin.incorrectPin',
          429: 'settings.changePin.rateLimited',
          other: 'settings.changePin.genericError',
        }),
      );
    }
  }

  async #changePin(): Promise<void> {
    if (!this.#oldClientKey) {
      this.errorMessage.set(
        this.#transloco.translate('settings.changePin.genericError'),
      );
      this.step.set(1);
      return;
    }

    const { newPin } = this.newPinForm().value();

    this.#dialogRef.disableClose = true;
    this.errorMessage.set('');

    let newClientKey: string | undefined;
    const hasLocalKey = !!this.#storage.get(
      STORAGE_KEYS.VAULT_CLIENT_KEY_LOCAL,
    );

    try {
      newClientKey = await this.#vaultCode.deriveKey(newPin);

      const response = await firstValueFrom(
        this.#encryptionApi.changePin$(this.#oldClientKey, newClientKey),
      );

      this.#clientKeyService.setDirectKey(newClientKey, hasLocalKey);

      this.newPinForm().reset({ newPin: '', confirmPin: '' });
      this.#oldClientKey = '';
      this.#dialogRef.close({ recoveryKey: response.recoveryKey });
    } catch (error) {
      this.#handlePinChangeError(error, newClientKey, hasLocalKey);
    } finally {
      this.#dialogRef.disableClose = false;
    }
  }

  #handlePinChangeError(
    error: unknown,
    newClientKey: string | undefined,
    hasLocalKey: boolean,
  ): void {
    const { code, status } = isApiError(error) ? error : {};

    if (
      code === API_ERROR_CODES.ENCRYPTION_REKEY_PARTIAL_FAILURE &&
      newClientKey
    ) {
      this.#clientKeyService.setDirectKey(newClientKey, hasLocalKey);
      this.#oldClientKey = '';
      this.#dialogRef.close({ recoveryKey: null });
      return;
    }

    this.errorMessage.set(
      this.#errorLocalizer.localizeApiError(error, {
        [API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED]:
          'settings.changePin.incorrectOldPin',
        [API_ERROR_CODES.ENCRYPTION_SAME_KEY]: 'settings.changePin.samePin',
        [API_ERROR_CODES.ENCRYPTION_REKEY_FAILED]:
          'settings.changePin.rekeyFailed',
        429: 'settings.changePin.rateLimited',
        other: 'settings.changePin.changeFailed',
      }),
    );

    const canRetryFromHere =
      code === API_ERROR_CODES.ENCRYPTION_SAME_KEY ||
      code === API_ERROR_CODES.ENCRYPTION_REKEY_FAILED ||
      status === 429;
    if (canRetryFromHere) return;

    this.#oldClientKey = '';
    this.step.set(1);
    if (code === API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED) {
      this.oldPinForm().reset({ oldPin: '' });
    } else {
      this.#logger.error('PIN change failed', error);
    }
  }
}
