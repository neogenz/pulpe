import { Component, signal, inject, effect } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  disabled,
  form,
  FormRoot,
  minLength,
  required,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { AuthSessionService, AuthStore } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { SecretField } from '@ui/secret-field';
import { fieldsMatch } from '@core/validators';
import { PASSWORD_MIN_LENGTH } from 'pulpe-shared';

@Component({
  selector: 'pulpe-reset-password',
  imports: [
    FormRoot,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    SecretField,
    TranslocoPipe,
  ],
  template: `
    <div
      class="pulpe-entry-card w-full max-w-md"
      data-testid="reset-password-page"
    >
      @if (!isSessionValid()) {
        <div class="text-center space-y-6" data-testid="invalid-link-message">
          <mat-icon class="text-6xl! w-auto! h-auto! warn-theme"
            >link_off</mat-icon
          >
          <h1
            class="text-headline-large md:text-display-small font-bold text-on-surface leading-tight"
          >
            {{ 'auth.resetPassword.invalidLink' | transloco }}
          </h1>
          <p class="text-body-medium text-on-surface-variant">
            {{ 'auth.resetPassword.invalidLinkMessage' | transloco }}
          </p>
          <a
            [routerLink]="['/', ROUTES.FORGOT_PASSWORD]"
            matButton="filled"
            class="w-full"
            data-testid="back-to-forgot-password-button"
          >
            {{ 'auth.resetPassword.requestNewLink' | transloco }}
          </a>
        </div>
      } @else if (isOAuthOnly()) {
        <div class="text-center space-y-6" data-testid="oauth-user-blocked">
          <mat-icon class="text-6xl! w-auto! h-auto! warn-theme"
            >block</mat-icon
          >
          <h1
            class="text-headline-large md:text-display-small font-bold text-on-surface leading-tight"
          >
            {{ 'auth.resetPassword.oauthTitle' | transloco }}
          </h1>
          <p class="text-body-medium text-on-surface-variant">
            {{ 'auth.resetPassword.oauthMessage' | transloco }}
          </p>
          <a
            [routerLink]="['/', ROUTES.LOGIN]"
            matButton="filled"
            class="w-full"
            data-testid="back-to-login-button"
          >
            {{ 'auth.resetPassword.backToLogin' | transloco }}
          </a>
        </div>
      } @else {
        <button
          matButton
          [routerLink]="['/', ROUTES.LOGIN]"
          class="flex items-center gap-1 text-body-medium text-on-surface-variant hover:text-primary self-start"
        >
          <mat-icon class="text-lg">arrow_back</mat-icon>
          <span>{{ 'auth.resetPassword.backToLogin' | transloco }}</span>
        </button>

        <pulpe-entry-header
          class="mt-4"
          [title]="'pageTitle.resetPassword' | transloco"
          [subtitle]="'auth.resetPassword.subtitle' | transloco"
        />

        <form
          [formRoot]="form"
          class="space-y-4"
          data-testid="reset-password-form"
        >
          <pulpe-secret-field
            [field]="form.newPassword"
            [label]="'form.newPasswordLabel' | transloco"
            [placeholder]="'form.newPasswordPlaceholder' | transloco"
            [hint]="'form.passwordMinLengthHint' | transloco"
            [toggleLabel]="'form.showPassword' | transloco"
            [errors]="{
              required: 'form.newPasswordRequired' | transloco,
              minLength: 'form.passwordMinLength' | transloco,
            }"
            (input)="clearError()"
            testId="new-password-input"
          />

          <pulpe-secret-field
            [field]="form.confirmPassword"
            [label]="'form.confirmPasswordLabel' | transloco"
            [placeholder]="'form.confirmPasswordPlaceholder' | transloco"
            [toggleLabel]="'form.showPassword' | transloco"
            [errors]="{
              required: 'form.confirmPasswordRequired' | transloco,
              passwordsMismatch: 'form.passwordsMismatch' | transloco,
            }"
            (input)="clearError()"
            testId="confirm-password-input"
          />

          <pulpe-error-alert [message]="errorMessage()" />

          <pulpe-loading-button
            [loading]="form().submitting()"
            [disabled]="!form().valid()"
            [loadingText]="'auth.resetPassword.submitting' | transloco"
            icon="lock_reset"
            testId="reset-password-submit-button"
          >
            <span class="ml-2">{{
              'auth.resetPassword.submit' | transloco
            }}</span>
          </pulpe-loading-button>
        </form>
      }
    </div>
  `,
})
export default class ResetPassword {
  readonly #authSession = inject(AuthSessionService);
  readonly #authStore = inject(AuthStore);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;
  protected readonly errorMessage = signal('');

  protected readonly isSessionValid = this.#authStore.isAuthenticated;
  protected readonly isOAuthOnly = this.#authStore.isOAuthOnly;

  protected readonly form = form(
    signal({ newPassword: '', confirmPassword: '' }),
    (path) => {
      required(path.newPassword);
      minLength(path.newPassword, PASSWORD_MIN_LENGTH);
      required(path.confirmPassword);
      fieldsMatch(path.confirmPassword, path.newPassword, 'passwordsMismatch');
      disabled(path, ({ state }) => state.submitting());
    },
    { submission: { action: () => this.#resetPassword() } },
  );

  constructor() {
    effect(() => {
      if (!this.#authStore.isAuthenticated()) {
        this.#logger.warn(
          'Reset password: no valid session after token exchange',
        );
      }
    });
  }

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #resetPassword(): Promise<void> {
    this.clearError();

    const { newPassword } = this.form().value();

    try {
      const passwordResult =
        await this.#authSession.updatePassword(newPassword);
      if (!passwordResult.success) {
        this.errorMessage.set(
          passwordResult.error ||
            this.#transloco.translate('auth.resetPassword.errorDefault'),
        );
        return;
      }

      this.#router.navigate(['/', ROUTES.DASHBOARD]);
    } catch (error) {
      this.#logger.error('Reset password failed:', error);
      this.errorMessage.set(
        this.#transloco.translate('common.somethingWentWrong'),
      );
    }
  }
}
