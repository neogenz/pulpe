import { Component, signal, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  disabled,
  form,
  FormField,
  FormRoot,
  maxLength,
  required,
} from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Toasts } from '@core/toasts/toasts';
import { firstValueFrom } from 'rxjs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { API_ERROR_CODES } from 'pulpe-shared';

import {
  ClientKeyService,
  EncryptionApi,
  VaultCodeService,
} from '@core/encryption';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { VAULT_CODE_LENGTH, vaultCodeRules } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import {
  fieldsMatch,
  formatRecoveryKeyInput,
  recoveryKeyRules,
  touchedFieldErrors,
} from '@core/validators';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { SecretField } from '@ui/secret-field';
import {
  RecoveryKeyDialog,
  type RecoveryKeyDialogData,
} from '@ui/dialogs/recovery-key-dialog';
import { RememberDeviceField } from '../components/remember-device-field';

export const SUPPORT_URL = 'https://pulpe.app/support';

@Component({
  selector: 'pulpe-recover-vault-code',
  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    RememberDeviceField,
    SecretField,
    TranslocoPipe,
  ],
  template: `
    @if (isRedirecting()) {
      <div
        class="pulpe-entry-card w-full max-w-md"
        data-testid="recover-vault-code-redirecting"
      >
        <div
          class="flex flex-col items-center justify-center py-12 gap-6"
          role="status"
          aria-live="polite"
        >
          <mat-progress-spinner
            mode="indeterminate"
            [diameter]="40"
            [attr.aria-label]="'auth.recoverVaultCode.redirecting' | transloco"
          />
          <p class="text-body-large text-on-surface-variant animate-pulse">
            {{ 'auth.recoverVaultCode.redirecting' | transloco }}
          </p>
        </div>
      </div>
    } @else {
      <div
        class="pulpe-entry-card w-full max-w-md"
        data-testid="recover-vault-code-page"
      >
        <button
          matButton
          [routerLink]="['/', ROUTES.ENTER_VAULT_CODE]"
          class="flex items-center gap-1 text-body-medium text-on-surface-variant hover:text-primary self-start"
        >
          <mat-icon class="text-lg">arrow_back</mat-icon>
          <span>{{ 'common.back' | transloco }}</span>
        </button>

        <pulpe-entry-header
          class="mt-4"
          icon="key"
          [title]="'auth.recoverVaultCode.title' | transloco"
          [subtitle]="'auth.recoverVaultCode.subtitle' | transloco"
        />

        <form
          [formRoot]="form"
          class="space-y-4"
          data-testid="recover-vault-code-form"
        >
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{
              'auth.recoverVaultCode.recoveryKeyLabel' | transloco
            }}</mat-label>
            <input
              matInput
              [formField]="form.recoveryKey"
              data-testid="recovery-key-input"
              (input)="onRecoveryKeyInput($event)"
              placeholder="XXXX-XXXX-XXXX-XXXX-..."
              class="font-mono text-sm uppercase tracking-wide"
              autocomplete="off"
              spellcheck="false"
            />
            <mat-icon matPrefix>key</mat-icon>
            @if (recoveryKeyErrors().required) {
              <mat-error>{{
                'auth.recoverVaultCode.recoveryKeyRequired' | transloco
              }}</mat-error>
            } @else if (recoveryKeyErrors().pattern) {
              <mat-error>{{
                'auth.recoverVaultCode.recoveryKeyInvalidFormat' | transloco
              }}</mat-error>
            }
          </mat-form-field>

          <pulpe-secret-field
            [field]="form.newVaultCode"
            [label]="'auth.recoverVaultCode.newPinLabel' | transloco"
            [placeholder]="
              'auth.recoverVaultCode.newPinPlaceholder' | transloco
            "
            [hint]="'auth.vaultCode.pinHint' | transloco"
            [toggleLabel]="'form.showPassword' | transloco"
            [errors]="{
              required: 'auth.recoverVaultCode.newPinRequired' | transloco,
              minLength: 'auth.vaultCode.pinLength' | transloco,
              maxLength: 'auth.vaultCode.pinLength' | transloco,
              pattern: 'auth.vaultCode.pinPattern' | transloco,
            }"
            (input)="clearError()"
            testId="new-vault-code-input"
            numeric
          />

          <pulpe-secret-field
            [field]="form.confirmCode"
            [label]="'auth.recoverVaultCode.confirmPinLabel' | transloco"
            [placeholder]="
              'auth.recoverVaultCode.confirmPinPlaceholder' | transloco
            "
            [toggleLabel]="'form.showPassword' | transloco"
            [errors]="{
              required: 'auth.recoverVaultCode.confirmPinRequired' | transloco,
              pinsMismatch: 'auth.recoverVaultCode.pinsMismatch' | transloco,
            }"
            (input)="clearError()"
            testId="confirm-vault-code-input"
            numeric
          />

          <pulpe-remember-device-field [field]="form.rememberDevice" />

          <pulpe-error-alert [message]="errorMessage()" />

          <pulpe-loading-button
            [loading]="form().submitting()"
            [disabled]="!form().valid()"
            [loadingText]="'auth.recoverVaultCode.submitting' | transloco"
            icon="lock_reset"
            testId="recover-vault-code-submit-button"
          >
            <span class="ml-2">{{
              'auth.recoverVaultCode.submit' | transloco
            }}</span>
          </pulpe-loading-button>
        </form>

        <div class="text-center mt-4 pt-4 border-t border-outline-variant">
          <p class="text-body-small text-on-surface-variant">
            {{ 'auth.recoverVaultCode.lostRecoveryKey' | transloco }}
            <a
              [href]="supportUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="text-primary hover:underline"
              data-testid="contact-support-link"
            >
              {{ 'auth.recoverVaultCode.contactSupport' | transloco }}
            </a>
          </p>
        </div>
      </div>
    }
  `,
})
export default class RecoverVaultCode {
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #vaultCode = inject(VaultCodeService);
  readonly #router = inject(Router);
  readonly #dialog = inject(MatDialog);
  readonly #toasts = inject(Toasts);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);

  protected readonly ROUTES = ROUTES;
  protected readonly supportUrl = SUPPORT_URL;
  protected readonly isRedirecting = signal(false);
  protected readonly errorMessage = signal('');

  protected readonly form = form(
    signal({
      recoveryKey: '',
      newVaultCode: '',
      confirmCode: '',
      rememberDevice: false,
    }),
    (path) => {
      recoveryKeyRules(path.recoveryKey);
      vaultCodeRules(path.newVaultCode);
      required(path.confirmCode);
      maxLength(path.confirmCode, VAULT_CODE_LENGTH);
      fieldsMatch(path.confirmCode, path.newVaultCode, 'pinsMismatch');
      disabled(path, ({ state }) => state.submitting());
    },
    { submission: { action: () => this.#recover() } },
  );
  protected readonly recoveryKeyErrors = touchedFieldErrors(
    () => this.form.recoveryKey,
    'required',
    'pattern',
  );

  protected onRecoveryKeyInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    // Written on the input too: a refused character leaves the model as it was,
    // so the field alone would keep showing it.
    input.value = formatRecoveryKeyInput(input.value);
    this.form.recoveryKey().value.set(input.value);
    this.clearError();
  }

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #recover(): Promise<void> {
    this.clearError();

    const { recoveryKey, newVaultCode, rememberDevice } = this.form().value();

    let newClientKeyHex: string | undefined;

    try {
      // 1. Derive the new client key
      newClientKeyHex = await this.#vaultCode.deriveKey(newVaultCode);

      // 2. Recover encryption: unwrap DEK with recovery key, rekey with new client key.
      await firstValueFrom(
        this.#encryptionApi.recover$(recoveryKey.trim(), newClientKeyHex),
      );

      // 3. Store new client key for subsequent requests
      this.#clientKeyService.setDirectKey(newClientKeyHex, rememberDevice);

      // 4. Generate and show new recovery key
      await this.#showNewRecoveryKey();

      // 5. Redirect to dashboard
      this.isRedirecting.set(true);
      const navigated = await this.#router.navigate(['/', ROUTES.DASHBOARD]);

      if (!navigated) {
        this.isRedirecting.set(false);
        this.errorMessage.set(
          this.#transloco.translate('auth.vaultCode.redirectFailed'),
        );
      }
    } catch (error) {
      this.#logger.error('Recover vault code failed:', error);

      if (
        isApiError(error) &&
        error.code === API_ERROR_CODES.ENCRYPTION_REKEY_PARTIAL_FAILURE &&
        newClientKeyHex
      ) {
        // Forward recovery: data was re-encrypted successfully (commit point passed),
        // only the post-rekey wrap failed. Vault is accessible with newClientKeyHex,
        // and #showNewRecoveryKey() has its own graceful fallback (snackbar) if
        // regeneration also fails.
        this.#clientKeyService.setDirectKey(newClientKeyHex, rememberDevice);
        await this.#showNewRecoveryKey();
        this.isRedirecting.set(true);
        const navigated = await this.#router.navigate(['/', ROUTES.DASHBOARD]);
        if (!navigated) {
          this.isRedirecting.set(false);
          this.errorMessage.set(
            this.#transloco.translate('auth.vaultCode.redirectFailed'),
          );
        }
        return;
      }

      this.errorMessage.set(
        this.#errorLocalizer.localizeApiError(error, {
          429: 'auth.vaultCode.rateLimited',
          400: 'auth.vaultCode.invalidRecoveryKey',
          other: 'common.somethingWentWrong',
        }),
      );
    } finally {
      this.isRedirecting.set(false);
    }
  }

  async #showNewRecoveryKey(): Promise<void> {
    try {
      const { recoveryKey } = await firstValueFrom(
        this.#encryptionApi.regenerateRecoveryKey$(),
      );

      const dialogData: RecoveryKeyDialogData = { recoveryKey };
      const dialogRef = this.#dialog.open(RecoveryKeyDialog, {
        data: dialogData,
        width: '480px',
        disableClose: true,
      });

      await firstValueFrom(dialogRef.afterClosed());
    } catch (error) {
      this.#logger.warn(
        'Recovery key setup failed after vault code recovery — user can generate later from settings',
        error,
      );
      this.#toasts.show(
        this.#transloco.translate(
          'auth.recoverVaultCode.recoveryKeyGenerationFailed',
        ),
        { action: 'OK', duration: 8000, horizontalPosition: 'center' },
      );
    }
  }
}
