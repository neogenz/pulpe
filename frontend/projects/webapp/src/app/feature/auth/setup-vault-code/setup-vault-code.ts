import { Component, signal, inject, computed } from '@angular/core';
import { Router } from '@angular/router';
import {
  disabled,
  form,
  FormRoot,
  maxLength,
  required,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import {
  AuthStore,
  AuthSessionService,
  VAULT_CODE_LENGTH,
  vaultCodeRules,
} from '@core/auth';
import {
  ClientKeyService,
  EncryptionApi,
  VaultCodeService,
} from '@core/encryption';
import { ROUTES } from '@core/routing/routes-constants';
import { fieldsMatch } from '@core/validators';
import { Logger } from '@core/logging/logger';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { OnboardingProgress } from '@ui/onboarding-progress';
import { SecretField } from '@ui/secret-field';
import {
  RecoveryKeyDialog,
  type RecoveryKeyDialogData,
} from '@ui/dialogs/recovery-key-dialog';
import { LogoutFlow } from '@pattern/logout/logout-flow';
import { PostHogService } from '@core/analytics';
import { isApiError } from '@core/api/api-error';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';
import { RememberDeviceField } from '../components/remember-device-field';

@Component({
  selector: 'pulpe-setup-vault-code',
  imports: [
    FormRoot,
    MatButtonModule,
    MatIconModule,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    OnboardingProgress,
    RememberDeviceField,
    SecretField,
    TranslocoPipe,
  ],
  template: `
    <div
      class="pulpe-entry-card w-full max-w-md"
      data-testid="setup-vault-code-page"
    >
      <!-- Same height as the back link of the signup step, so the stepper does not jump between steps. -->
      <div class="h-10" aria-hidden="true"></div>

      <pulpe-onboarding-progress class="mt-4 mb-7" [currentStep]="2" />

      <pulpe-entry-header
        icon="lock"
        [title]="'auth.vaultCode.setupTitle' | transloco"
        [subtitle]="'auth.vaultCode.setupSubtitle' | transloco"
      >
        @if (userEmail(); as email) {
          <p
            class="ph-no-capture amounts-visible mt-4 inline-flex max-w-full items-center justify-center gap-2 text-label-medium text-on-surface-variant"
            data-testid="authenticated-email"
            [title]="email"
          >
            <mat-icon class="size-5! shrink-0 text-lg! leading-5!"
              >person</mat-icon
            >
            <span class="truncate" data-testid="authenticated-email-label">{{
              'auth.onboarding.signedInAs' | transloco: { email }
            }}</span>
          </p>
        }
      </pulpe-entry-header>

      <form
        [formRoot]="form"
        class="space-y-4"
        data-testid="setup-vault-code-form"
      >
        <pulpe-secret-field
          [field]="form.vaultCode"
          [label]="'auth.vaultCode.setupPinLabel' | transloco"
          [placeholder]="'auth.vaultCode.setupPinLabel' | transloco"
          [hint]="'auth.vaultCode.pinHint' | transloco"
          [toggleLabel]="'form.showPassword' | transloco"
          [errors]="{
            required: 'auth.vaultCode.pinRequired' | transloco,
            minLength: 'auth.vaultCode.pinLength' | transloco,
            maxLength: 'auth.vaultCode.pinLength' | transloco,
            pattern: 'auth.vaultCode.pinPattern' | transloco,
          }"
          (input)="clearError()"
          testId="vault-code-input"
          numeric
          wideDigits
        />

        <pulpe-secret-field
          class="mt-4"
          [field]="form.confirmCode"
          [label]="'auth.vaultCode.confirmPinLabel' | transloco"
          [placeholder]="'auth.vaultCode.confirmPinPlaceholder' | transloco"
          [toggleLabel]="'form.showPassword' | transloco"
          [errors]="{
            required: 'auth.vaultCode.confirmPinRequired' | transloco,
            pinsMismatch: 'auth.vaultCode.pinsMismatch' | transloco,
          }"
          (input)="clearError()"
          testId="confirm-vault-code-input"
          numeric
          wideDigits
        />

        <pulpe-remember-device-field [field]="form.rememberDevice" />

        <pulpe-error-alert [message]="errorMessage()" />

        <pulpe-loading-button
          [loading]="form().submitting()"
          [disabled]="!form().valid()"
          [loadingText]="'auth.vaultCode.setupSubmitting' | transloco"
          icon="arrow_forward"
          testId="setup-vault-code-submit-button"
        >
          <span class="ml-2">{{
            'auth.vaultCode.setupSubmit' | transloco
          }}</span>
        </pulpe-loading-button>
      </form>

      <div class="text-center mt-4 pt-4 border-t border-outline-variant">
        <button
          matButton
          type="button"
          (click)="onLogout()"
          [disabled]="isLoggingOut()"
          data-testid="setup-vault-code-logout-button"
        >
          <mat-icon>logout</mat-icon>
          {{ 'layout.logout' | transloco }}
        </button>
      </div>
    </div>
  `,
})
export default class SetupVaultCode {
  readonly #authStore = inject(AuthStore);
  readonly #authSession = inject(AuthSessionService);
  readonly #logoutFlow = inject(LogoutFlow);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #encryptionApi = inject(EncryptionApi);
  readonly #vaultCode = inject(VaultCodeService);
  readonly #router = inject(Router);
  readonly #dialog = inject(MatDialog);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #transloco = inject(TranslocoService);
  readonly #recoveryKeyConfirmed = signal(false);

  protected readonly ROUTES = ROUTES;
  protected readonly isLoggingOut = this.#logoutFlow.isRunning;
  protected readonly errorMessage = signal('');
  protected readonly userEmail = computed(() =>
    this.#authStore.user()?.email?.trim(),
  );

  protected readonly form = form(
    signal({ vaultCode: '', confirmCode: '', rememberDevice: false }),
    (path) => {
      vaultCodeRules(path.vaultCode);
      required(path.confirmCode);
      maxLength(path.confirmCode, VAULT_CODE_LENGTH);
      fieldsMatch(path.confirmCode, path.vaultCode, 'pinsMismatch');
      // The recovery key is shown once: a retry after it only finishes the setup.
      disabled(
        path,
        ({ state }) => state.submitting() || this.#recoveryKeyConfirmed(),
      );
    },
    { submission: { action: () => this.#setUp() } },
  );

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #setUp(): Promise<void> {
    this.clearError();

    try {
      if (!this.#recoveryKeyConfirmed()) {
        const { vaultCode, rememberDevice } = this.form().value();
        const clientKeyHex = await this.#vaultCode.deriveKey(vaultCode);

        this.#clientKeyService.setDirectKey(clientKeyHex, rememberDevice);
        await this.#showRecoveryKey(clientKeyHex);
        this.#recoveryKeyConfirmed.set(true);
      }

      const { error } = await this.#authSession
        .getClient()
        .auth.updateUser({ data: { vaultCodeConfigured: true } });
      if (error) throw error;

      this.#postHogService.captureEvent(ANALYTICS_EVENTS.PIN_SETUP_COMPLETED);

      await this.#router.navigate(['/', ROUTES.DASHBOARD]);
    } catch (error) {
      this.#logger.error('Setup vault code failed:', error);
      this.errorMessage.set(
        this.#transloco.translate('common.somethingWentWrong'),
      );
    }
  }

  async #showRecoveryKey(clientKeyHex: string): Promise<void> {
    let recoveryKey: string;
    try {
      ({ recoveryKey } = await firstValueFrom(
        this.#encryptionApi.setupRecoveryKey$(),
      ));
    } catch (error) {
      if (
        !isApiError(error) ||
        error.code !== API_ERROR_CODES.RECOVERY_KEY_ALREADY_EXISTS
      ) {
        this.#clientKeyService.clear();
        throw error;
      }

      try {
        await firstValueFrom(this.#encryptionApi.validateKey$(clientKeyHex));
      } catch (validationError) {
        this.#clientKeyService.clear();
        throw validationError;
      }

      ({ recoveryKey } = await firstValueFrom(
        this.#encryptionApi.regenerateRecoveryKey$(),
      ));
    }

    const dialogData: RecoveryKeyDialogData = { recoveryKey };
    const dialogRef = this.#dialog.open(RecoveryKeyDialog, {
      data: dialogData,
      width: '480px',
      disableClose: true,
    });

    await firstValueFrom(dialogRef.afterClosed());
  }

  protected onLogout(): Promise<void> {
    return this.#logoutFlow.run('vault_code');
  }
}
