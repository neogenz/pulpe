import { Component, signal, inject, computed } from '@angular/core';
import { Router } from '@angular/router';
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
import { MatCheckboxModule } from '@angular/material/checkbox';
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
  DERIVE_CLIENT_KEY,
  EncryptionApi,
} from '@core/encryption';
import { ROUTES } from '@core/routing/routes-constants';
import { fieldsMatch, touchedFieldErrors } from '@core/validators';
import { Logger } from '@core/logging/logger';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { OnboardingProgress } from '@ui/onboarding-progress';
import {
  RecoveryKeyDialog,
  type RecoveryKeyDialogData,
} from '@ui/dialogs/recovery-key-dialog';
import { LogoutFlow } from '@pattern/logout/logout-flow';
import { PostHogService } from '@core/analytics';
import { isApiError } from '@core/api/api-error';
import { ANALYTICS_EVENTS, API_ERROR_CODES } from 'pulpe-shared';

@Component({
  selector: 'pulpe-setup-vault-code',
  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    OnboardingProgress,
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
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{
            'auth.vaultCode.setupPinLabel' | transloco
          }}</mat-label>
          <input
            matInput
            class="tabular-nums! text-title-large! tracking-[0.3em]!"
            [type]="isCodeHidden() ? 'password' : 'text'"
            inputmode="numeric"
            [formField]="form.vaultCode"
            data-testid="vault-code-input"
            (input)="clearError()"
            [placeholder]="'auth.vaultCode.setupPinLabel' | transloco"
          />
          <mat-icon matPrefix>lock</mat-icon>
          <button
            type="button"
            matIconButton
            matSuffix
            (click)="isCodeHidden.set(!isCodeHidden())"
            [attr.aria-label]="'form.showPassword' | transloco"
            [attr.aria-pressed]="!isCodeHidden()"
          >
            <mat-icon>{{
              isCodeHidden() ? 'visibility_off' : 'visibility'
            }}</mat-icon>
          </button>
          <mat-hint>{{ 'auth.vaultCode.pinHint' | transloco }}</mat-hint>
          @if (vaultCodeErrors().required) {
            <mat-error>{{
              'auth.vaultCode.pinRequired' | transloco
            }}</mat-error>
          } @else if (
            vaultCodeErrors().minLength || vaultCodeErrors().maxLength
          ) {
            <mat-error>{{ 'auth.vaultCode.pinLength' | transloco }}</mat-error>
          } @else if (vaultCodeErrors().pattern) {
            <mat-error>{{ 'auth.vaultCode.pinPattern' | transloco }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="w-full mt-4">
          <mat-label>{{
            'auth.vaultCode.confirmPinLabel' | transloco
          }}</mat-label>
          <input
            matInput
            class="tabular-nums! text-title-large! tracking-[0.3em]!"
            [type]="isConfirmCodeHidden() ? 'password' : 'text'"
            inputmode="numeric"
            [formField]="form.confirmCode"
            data-testid="confirm-vault-code-input"
            (input)="clearError()"
            [placeholder]="'auth.vaultCode.confirmPinPlaceholder' | transloco"
          />
          <mat-icon matPrefix>lock</mat-icon>
          <button
            type="button"
            matIconButton
            matSuffix
            (click)="isConfirmCodeHidden.set(!isConfirmCodeHidden())"
            [attr.aria-label]="'form.showPassword' | transloco"
            [attr.aria-pressed]="!isConfirmCodeHidden()"
          >
            <mat-icon>{{
              isConfirmCodeHidden() ? 'visibility_off' : 'visibility'
            }}</mat-icon>
          </button>
          @if (confirmCodeErrors().required) {
            <mat-error>{{
              'auth.vaultCode.confirmPinRequired' | transloco
            }}</mat-error>
          } @else if (confirmCodeErrors().pinsMismatch) {
            <mat-error>{{
              'auth.vaultCode.pinsMismatch' | transloco
            }}</mat-error>
          }
        </mat-form-field>

        <div class="flex flex-col">
          <mat-checkbox
            [formField]="form.rememberDevice"
            data-testid="remember-device-checkbox"
          >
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
        </div>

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
  readonly #deriveClientKey = inject(DERIVE_CLIENT_KEY);
  readonly #router = inject(Router);
  readonly #dialog = inject(MatDialog);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #transloco = inject(TranslocoService);
  readonly #recoveryKeyConfirmed = signal(false);

  protected readonly ROUTES = ROUTES;
  protected readonly isLoggingOut = this.#logoutFlow.isRunning;
  protected readonly errorMessage = signal('');
  protected readonly isCodeHidden = signal(true);
  protected readonly isConfirmCodeHidden = signal(true);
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
  protected readonly vaultCodeErrors = touchedFieldErrors(
    () => this.form.vaultCode,
    'required',
    'minLength',
    'maxLength',
    'pattern',
  );
  protected readonly confirmCodeErrors = touchedFieldErrors(
    () => this.form.confirmCode,
    'required',
    'pinsMismatch',
  );

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #setUp(): Promise<void> {
    this.clearError();

    try {
      if (!this.#recoveryKeyConfirmed()) {
        const { vaultCode, rememberDevice } = this.form().value();
        const { salt, kdfIterations } = await firstValueFrom(
          this.#encryptionApi.getSalt$(),
        );
        const clientKeyHex = await this.#deriveClientKey(
          vaultCode,
          salt,
          kdfIterations,
        );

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
