import {
  afterNextRender,
  Component,
  inject,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  email,
  form,
  FormField,
  FormRoot,
  required,
} from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import { AuthSessionService } from '@core/auth';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';

@Component({
  selector: 'pulpe-forgot-password',
  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    TranslocoPipe,
  ],
  template: `
    <div
      class="pulpe-entry-card w-full max-w-md"
      data-testid="forgot-password-page"
    >
      <button
        matButton
        [routerLink]="['/', ROUTES.LOGIN]"
        class="flex items-center gap-1 text-body-medium text-on-surface-variant hover:text-primary self-start"
      >
        <mat-icon class="text-lg">arrow_back</mat-icon>
        <span>{{ 'auth.forgotPassword.backToLogin' | transloco }}</span>
      </button>

      <pulpe-entry-header
        class="mt-4"
        [title]="'auth.forgotPassword.title' | transloco"
        [subtitle]="
          isSuccess() ? '' : ('auth.forgotPassword.subtitle' | transloco)
        "
      />

      @if (!isSuccess()) {
        <form
          [formRoot]="form"
          class="space-y-4"
          data-testid="forgot-password-form"
        >
          <mat-form-field appearance="outline" class="w-full">
            <mat-label>{{ 'form.emailLabel' | transloco }}</mat-label>
            <input
              #emailInput
              matInput
              type="email"
              [formField]="form.email"
              data-testid="email-input"
              (input)="clearError()"
              [placeholder]="'form.emailPlaceholder' | transloco"
            />
            <mat-icon matPrefix>email</mat-icon>
            @if (emailErrors().required) {
              <mat-error>{{ 'form.emailRequired' | transloco }}</mat-error>
            } @else if (emailErrors().email) {
              <mat-error>{{ 'form.emailInvalid' | transloco }}</mat-error>
            }
          </mat-form-field>

          <pulpe-error-alert [message]="errorMessage()" />

          <pulpe-loading-button
            [loading]="form().submitting()"
            [loadingText]="'auth.forgotPassword.submitting' | transloco"
            icon="send"
            testId="forgot-password-submit-button"
          >
            <span class="ml-2">{{
              'auth.forgotPassword.submit' | transloco
            }}</span>
          </pulpe-loading-button>
        </form>
      } @else {
        <div
          class="text-center space-y-6"
          data-testid="forgot-password-success"
        >
          <mat-icon class="text-6xl! w-auto! h-auto! text-primary!"
            >mark_email_read</mat-icon
          >
          <p class="text-body-large text-on-surface">
            {{ 'auth.forgotPassword.successMessage' | transloco }}
          </p>
          <p class="text-body-medium text-on-surface-variant">
            {{ 'auth.forgotPassword.checkSpam' | transloco }}
          </p>
          <button
            [routerLink]="['/', ROUTES.LOGIN]"
            matButton
            class="w-full"
            data-testid="back-to-login-button"
          >
            {{ 'auth.forgotPassword.backToLogin' | transloco }}
          </button>
        </div>
      }
    </div>
  `,
})
export default class ForgotPassword {
  readonly #authSession = inject(AuthSessionService);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;
  protected readonly errorMessage = signal('');
  protected readonly isSuccess = signal(false);

  private readonly emailInput =
    viewChild<ElementRef<HTMLInputElement>>('emailInput');

  constructor() {
    afterNextRender(() => {
      this.emailInput()?.nativeElement.focus();
    });
  }

  protected readonly form = form(
    signal({ email: '' }),
    (path) => {
      required(path.email);
      email(path.email);
    },
    { submission: { action: () => this.#sendResetLink() } },
  );
  protected readonly emailErrors = touchedFieldErrors(
    () => this.form.email,
    'required',
    'email',
  );

  protected clearError(): void {
    this.errorMessage.set('');
  }

  async #sendResetLink(): Promise<void> {
    this.clearError();

    const { email } = this.form().value();

    try {
      const result = await this.#authSession.resetPasswordForEmail(email);

      if (result.success) {
        this.isSuccess.set(true);
      } else {
        this.errorMessage.set(
          result.error ||
            this.#transloco.translate('auth.forgotPassword.errorDefault'),
        );
      }
    } catch (error) {
      this.#logger.error('Error sending reset email:', error);
      this.errorMessage.set(
        this.#transloco.translate('common.somethingWentWrong'),
      );
    }
  }
}
