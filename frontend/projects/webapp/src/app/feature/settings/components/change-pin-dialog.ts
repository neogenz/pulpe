import { Component, computed, inject, signal } from '@angular/core';
import {
  form,
  FormField,
  FormRoot,
  maxLength,
  required,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { LoadingButton } from '@ui/loading-button/loading-button';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';

import { API_ERROR_CODES } from 'pulpe-shared';

import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import {
  DERIVE_CLIENT_KEY,
  EncryptionApi,
  ClientKeyService,
} from '@core/encryption';
import { Logger } from '@core/logging/logger';
import { STORAGE_KEYS } from '@core/storage/storage-keys';
import { StorageService } from '@core/storage/storage.service';
import { ErrorAlert } from '@ui/error-alert';
import { fieldsMatch, touchedFieldErrors } from '@core/validators';

@Component({
  selector: 'pulpe-change-pin-dialog',
  imports: [
    FormField,
    FormRoot,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    LoadingButton,
    TranslocoPipe,
    ErrorAlert,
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
          {{
            'settings.changePin.descriptionStep1'
              | transloco: { length: VAULT_CODE_LENGTH }
          }}
        } @else {
          {{
            'settings.changePin.descriptionStep2'
              | transloco: { length: VAULT_CODE_LENGTH }
          }}
        }
      </p>

      <pulpe-error-alert
        [message]="errorMessage()"
        data-testid="change-pin-error"
      />

      @if (step() === 1) {
        <form id="change-old-pin-form" [formRoot]="oldPinForm">
          <mat-form-field
            appearance="outline"
            class="w-full"
            subscriptSizing="dynamic"
          >
            <mat-label>{{
              'settings.changePin.oldPinLabel' | transloco
            }}</mat-label>
            <input
              matInput
              [type]="isOldPinHidden() ? 'password' : 'text'"
              inputmode="numeric"
              [formField]="oldPinForm.oldPin"
              data-testid="change-pin-old-pin-input"
            />
            <mat-icon matPrefix>lock</mat-icon>
            <button
              type="button"
              matIconButton
              matSuffix
              (click)="isOldPinHidden.set(!isOldPinHidden())"
              [attr.aria-label]="
                isOldPinHidden()
                  ? ('settings.changePin.showPin' | transloco)
                  : ('settings.changePin.hidePin' | transloco)
              "
              [attr.aria-pressed]="!isOldPinHidden()"
            >
              <mat-icon>{{
                isOldPinHidden() ? 'visibility_off' : 'visibility'
              }}</mat-icon>
            </button>
            @if (oldPinErrors().required) {
              <mat-error>{{
                'settings.changePin.oldPinRequired' | transloco
              }}</mat-error>
            } @else if (oldPinErrors().minLength || oldPinErrors().maxLength) {
              <mat-error>{{
                'settings.pinCodeLength'
                  | transloco: { length: VAULT_CODE_LENGTH }
              }}</mat-error>
            } @else if (oldPinErrors().pattern) {
              <mat-error>{{
                'settings.pinCodeDigitsOnly' | transloco
              }}</mat-error>
            }
          </mat-form-field>
        </form>
      } @else {
        <form
          id="change-new-pin-form"
          class="space-y-4"
          [formRoot]="newPinForm"
        >
          <mat-form-field
            appearance="outline"
            class="w-full"
            subscriptSizing="dynamic"
          >
            <mat-label>{{
              'settings.changePin.newPinLabel' | transloco
            }}</mat-label>
            <input
              matInput
              [type]="isNewPinHidden() ? 'password' : 'text'"
              inputmode="numeric"
              [formField]="newPinForm.newPin"
              data-testid="change-pin-new-pin-input"
            />
            <mat-icon matPrefix>lock</mat-icon>
            <button
              type="button"
              matIconButton
              matSuffix
              (click)="isNewPinHidden.set(!isNewPinHidden())"
              [attr.aria-label]="
                isNewPinHidden()
                  ? ('settings.changePin.showPin' | transloco)
                  : ('settings.changePin.hidePin' | transloco)
              "
              [attr.aria-pressed]="!isNewPinHidden()"
            >
              <mat-icon>{{
                isNewPinHidden() ? 'visibility_off' : 'visibility'
              }}</mat-icon>
            </button>
            @if (newPinErrors().required) {
              <mat-error>{{
                'settings.changePin.newPinRequired' | transloco
              }}</mat-error>
            } @else if (newPinErrors().minLength || newPinErrors().maxLength) {
              <mat-error>{{
                'settings.pinCodeLength'
                  | transloco: { length: VAULT_CODE_LENGTH }
              }}</mat-error>
            } @else if (newPinErrors().pattern) {
              <mat-error>{{
                'settings.pinCodeDigitsOnly' | transloco
              }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field
            appearance="outline"
            class="w-full"
            subscriptSizing="dynamic"
          >
            <mat-label>{{
              'auth.vaultCode.confirmPinLabel' | transloco
            }}</mat-label>
            <input
              matInput
              [type]="isNewPinHidden() ? 'password' : 'text'"
              inputmode="numeric"
              [formField]="newPinForm.confirmPin"
              data-testid="change-pin-confirm-pin-input"
            />
            <mat-icon matPrefix>lock</mat-icon>
            @if (confirmPinErrors().required) {
              <mat-error>{{
                'auth.vaultCode.confirmPinRequired' | transloco
              }}</mat-error>
            } @else if (confirmPinErrors().pinsMismatch) {
              <mat-error>{{
                'auth.vaultCode.pinsMismatch' | transloco
              }}</mat-error>
            }
          </mat-form-field>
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
          {{ 'settings.changePin.next' | transloco }}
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
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);

  protected readonly step = signal<1 | 2>(1);
  protected readonly isSubmitting = computed(
    () => this.oldPinForm().submitting() || this.newPinForm().submitting(),
  );
  protected readonly errorMessage = signal('');
  protected readonly isOldPinHidden = signal(true);
  protected readonly isNewPinHidden = signal(true);

  #salt = '';
  #kdfIterations = 0;
  #oldClientKey = '';

  protected readonly VAULT_CODE_LENGTH = VAULT_CODE_LENGTH;

  protected readonly oldPinForm = form(
    signal({ oldPin: '' }),
    (path) => vaultCodeRules(path.oldPin),
    { submission: { action: () => this.#verifyOldPin() } },
  );
  protected readonly oldPinErrors = touchedFieldErrors(
    () => this.oldPinForm.oldPin,
    'required',
    'minLength',
    'maxLength',
    'pattern',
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
  protected readonly newPinErrors = touchedFieldErrors(
    () => this.newPinForm.newPin,
    'required',
    'minLength',
    'maxLength',
    'pattern',
  );
  protected readonly confirmPinErrors = touchedFieldErrors(
    () => this.newPinForm.confirmPin,
    'required',
    'pinsMismatch',
  );

  async #verifyOldPin(): Promise<void> {
    const { oldPin } = this.oldPinForm().value();

    this.errorMessage.set('');

    try {
      const { salt, kdfIterations } = await firstValueFrom(
        this.#encryptionApi.getSalt$(),
      );
      this.#salt = salt;
      this.#kdfIterations = kdfIterations;
      this.#oldClientKey = await this.#deriveClientKey(
        oldPin,
        salt,
        kdfIterations,
      );
      await firstValueFrom(
        this.#encryptionApi.validateKey$(this.#oldClientKey),
      );
      this.oldPinForm().reset({ oldPin: '' });
      this.step.set(2);
    } catch (error) {
      this.#clearSensitiveState();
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
    if (!this.#salt || !this.#kdfIterations || !this.#oldClientKey) {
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
      newClientKey = await this.#deriveClientKey(
        newPin,
        this.#salt,
        this.#kdfIterations,
      );

      const response = await firstValueFrom(
        this.#encryptionApi.changePin$(this.#oldClientKey, newClientKey),
      );

      this.#clientKeyService.setDirectKey(newClientKey, hasLocalKey);

      this.newPinForm().reset({ newPin: '', confirmPin: '' });
      this.#clearSensitiveState();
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
      this.#clearSensitiveState();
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

    this.#clearSensitiveState();
    this.step.set(1);
    if (code === API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED) {
      this.oldPinForm().reset({ oldPin: '' });
    } else {
      this.#logger.error('PIN change failed', error);
    }
  }

  #clearSensitiveState(): void {
    this.#oldClientKey = '';
    this.#salt = '';
    this.#kdfIterations = 0;
  }
}
