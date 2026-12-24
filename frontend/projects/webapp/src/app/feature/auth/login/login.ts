import {
  afterNextRender,
  Component,
  computed,
  inject,
  LOCALE_ID,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  email,
  form,
  FormField,
  FormRoot,
  minLength,
  required,
} from '@angular/forms/signals';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDividerModule } from '@angular/material/divider';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import {
  AuthCredentialsService,
  formatDeletionDate,
  PASSWORD_MIN_LENGTH,
  SCHEDULED_DELETION_PARAMS,
  SIGNED_OUT_REASON_KEYS,
} from '@core/auth';
import { OAuthProviderButton } from '@app/pattern/oauth-provider';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { touchedFieldErrors } from '@core/validators';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';

@Component({
  selector: 'pulpe-login',

  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatDividerModule,
    RouterLink,
    OAuthProviderButton,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    TranslocoPipe,
  ],
  template: `
    <div class="pulpe-entry-card w-full max-w-md">
      <button
        matButton
        [routerLink]="['/', ROUTES.WELCOME]"
        class="flex items-center gap-1 text-body-medium text-on-surface-variant hover:text-primary self-start"
      >
        <mat-icon class="text-lg">arrow_back</mat-icon>
        <span>{{ 'auth.login.backToHome' | transloco }}</span>
      </button>

      <pulpe-entry-header
        class="mt-4"
        [title]="'auth.login.title' | transloco"
        [subtitle]="'auth.login.subtitle' | transloco"
      />

      <div class="flex flex-col gap-3">
        <pulpe-oauth-provider-button
          [provider]="'apple'"
          testId="apple-login-button"
          [returnUrl]="destination()"
          [disabled]="isBusy()"
          (authError)="errorMessage.set($event)"
          (loadingChange)="isOAuthLoading.set($event)"
        />
        <pulpe-oauth-provider-button
          [provider]="'google'"
          testId="google-login-button"
          [returnUrl]="destination()"
          [disabled]="isBusy()"
          (authError)="errorMessage.set($event)"
          (loadingChange)="isOAuthLoading.set($event)"
        />
      </div>

      <div class="flex items-center gap-4 my-6">
        <mat-divider class="flex-1" />
        <span class="text-body-medium text-on-surface-variant">{{
          'common.or' | transloco
        }}</span>
        <mat-divider class="flex-1" />
      </div>

      <form [formRoot]="loginForm" class="space-y-4" data-testid="login-form">
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'form.emailLabel' | transloco }}</mat-label>
          <input
            #emailInput
            matInput
            type="email"
            [formField]="loginForm.email"
            data-testid="email-input"
            (input)="clearMessages()"
            [placeholder]="'form.emailPlaceholder' | transloco"
          />
          <mat-icon matPrefix>email</mat-icon>
          @if (emailErrors().required) {
            <mat-error>{{ 'form.emailRequired' | transloco }}</mat-error>
          } @else if (emailErrors().email) {
            <mat-error>{{ 'form.emailInvalid' | transloco }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'form.passwordLabel' | transloco }}</mat-label>
          <input
            matInput
            [type]="isPasswordHidden() ? 'password' : 'text'"
            [formField]="loginForm.password"
            data-testid="password-input"
            (input)="clearMessages()"
            [placeholder]="'form.passwordPlaceholder' | transloco"
          />
          <mat-icon matPrefix>lock</mat-icon>
          <button
            type="button"
            matIconButton
            matSuffix
            (click)="togglePasswordVisibility()"
            [attr.aria-label]="'form.showPassword' | transloco"
            [attr.aria-pressed]="!isPasswordHidden()"
          >
            <mat-icon>{{
              isPasswordHidden() ? 'visibility_off' : 'visibility'
            }}</mat-icon>
          </button>
          @if (passwordErrors().required) {
            <mat-error>{{ 'form.passwordRequired' | transloco }}</mat-error>
          } @else if (passwordErrors().minLength) {
            <mat-error>{{ 'form.passwordMinLength' | transloco }}</mat-error>
          }
        </mat-form-field>

        <div class="flex justify-end -mt-4">
          <a
            [routerLink]="['/', ROUTES.FORGOT_PASSWORD]"
            class="pulpe-hit-area text-body-small text-primary hover:underline"
            data-testid="forgot-password-link"
          >
            {{ 'auth.login.forgotPassword' | transloco }}
          </a>
        </div>

        <pulpe-error-alert [message]="errorMessage()" />

        <pulpe-loading-button
          [loading]="loginForm().submitting()"
          [disabled]="isBusy()"
          [loadingText]="'auth.login.submitting' | transloco"
          icon="login"
          testId="login-submit-button"
        >
          <span class="ml-2">{{ 'auth.login.submit' | transloco }}</span>
        </pulpe-loading-button>
      </form>

      <div class="text-center mt-6">
        <p class="text-body-medium text-on-surface-variant">
          {{ 'auth.login.noAccount' | transloco }}
          <a
            [routerLink]="['/', ROUTES.SIGNUP]"
            class="pulpe-inline-signin ml-1"
          >
            {{ 'auth.login.createAccount' | transloco }}
          </a>
        </p>
      </div>
    </div>
  `,
})
export default class Login {
  readonly #authCredentials = inject(AuthCredentialsService);
  readonly #locale = inject(LOCALE_ID);
  readonly #router = inject(Router);
  readonly #route = inject(ActivatedRoute);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;
  protected readonly isPasswordHidden = signal(true);
  protected readonly isOAuthLoading = signal(false);
  protected readonly errorMessage = signal('');
  // Disables submit when EITHER email submit or Google OAuth is in
  // flight — prevents double-submit without freezing the form just because
  // Google redirect is briefly loading.
  protected readonly isBusy = computed(
    () => this.loginForm().submitting() || this.isOAuthLoading(),
  );

  private readonly emailInput =
    viewChild<ElementRef<HTMLInputElement>>('emailInput');

  constructor() {
    const reason = this.#route.snapshot.queryParamMap.get(
      SCHEDULED_DELETION_PARAMS.REASON,
    );
    const date = this.#route.snapshot.queryParamMap.get(
      SCHEDULED_DELETION_PARAMS.DATE,
    );
    if (reason === SCHEDULED_DELETION_PARAMS.REASON_VALUE && date) {
      this.errorMessage.set(
        this.#transloco.translate('auth.scheduledDeletion', {
          date: formatDeletionDate(date, this.#locale),
        }),
      );
    } else if (reason && Object.hasOwn(SIGNED_OUT_REASON_KEYS, reason)) {
      this.errorMessage.set(
        this.#transloco.translate(
          SIGNED_OUT_REASON_KEYS[reason as keyof typeof SIGNED_OUT_REASON_KEYS],
        ),
      );
    }

    afterNextRender(() => {
      this.emailInput()?.nativeElement.focus();
    });
  }

  protected readonly loginForm = form(
    signal({ email: '', password: '' }),
    (path) => {
      required(path.email);
      email(path.email);
      required(path.password);
      minLength(path.password, PASSWORD_MIN_LENGTH);
    },
    {
      submission: {
        action: () => this.#signIn(),
        onInvalid: () =>
          this.errorMessage.set(this.#transloco.translate('common.formErrors')),
      },
    },
  );
  protected readonly emailErrors = touchedFieldErrors(
    () => this.loginForm.email,
    'required',
    'email',
  );
  protected readonly passwordErrors = touchedFieldErrors(
    () => this.loginForm.password,
    'required',
    'minLength',
  );

  protected togglePasswordVisibility(): void {
    this.isPasswordHidden.set(!this.isPasswordHidden());
  }

  protected clearMessages(): void {
    this.errorMessage.set('');
  }

  /**
   * Where to land after signing in: back to the page the guard interrupted,
   * otherwise the dashboard. Only an in-app path is honoured — a value that
   * does not start with a single slash would be an open redirect.
   */
  protected destination(): string {
    const returnUrl = this.#route.snapshot.queryParamMap.get('returnUrl');
    return returnUrl?.startsWith('/') && !returnUrl.startsWith('//')
      ? returnUrl
      : `/${ROUTES.DASHBOARD}`;
  }

  async #signIn(): Promise<void> {
    this.clearMessages();

    const { email, password } = this.loginForm().value();

    try {
      const result = await this.#authCredentials.signInWithEmail(
        email,
        password,
      );

      if (result.success) {
        this.#router.navigateByUrl(this.destination());
      } else {
        this.errorMessage.set(
          result.error || this.#transloco.translate('auth.login.errorDefault'),
        );
      }
    } catch (error) {
      this.#logger.error('Erreur lors de la connexion:', error);
      this.errorMessage.set(
        this.#transloco.translate('common.somethingWentWrong'),
      );
    }
  }
}
