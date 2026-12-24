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
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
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
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';

@Component({
  selector: 'pulpe-login',

  imports: [
    ReactiveFormsModule,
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

      <form
        [formGroup]="loginForm"
        (ngSubmit)="signIn()"
        class="space-y-4"
        data-testid="login-form"
      >
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'form.emailLabel' | transloco }}</mat-label>
          <input
            #emailInput
            matInput
            type="email"
            formControlName="email"
            data-testid="email-input"
            (input)="clearMessages()"
            [placeholder]="'form.emailPlaceholder' | transloco"
            [disabled]="isBusy()"
          />
          <mat-icon matPrefix>email</mat-icon>
          @if (
            loginForm.get('email')?.invalid && loginForm.get('email')?.touched
          ) {
            <mat-error>
              @if (loginForm.get('email')?.hasError('required')) {
                {{ 'form.emailRequired' | transloco }}
              } @else if (loginForm.get('email')?.hasError('email')) {
                {{ 'form.emailInvalid' | transloco }}
              }
            </mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'form.passwordLabel' | transloco }}</mat-label>
          <input
            matInput
            [type]="isPasswordHidden() ? 'password' : 'text'"
            formControlName="password"
            data-testid="password-input"
            (input)="clearMessages()"
            [placeholder]="'form.passwordPlaceholder' | transloco"
            [disabled]="isBusy()"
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
          @if (
            loginForm.get('password')?.invalid &&
            loginForm.get('password')?.touched
          ) {
            <mat-error>
              @if (loginForm.get('password')?.hasError('required')) {
                {{ 'form.passwordRequired' | transloco }}
              } @else if (loginForm.get('password')?.hasError('minlength')) {
                {{ 'form.passwordMinLength' | transloco }}
              }
            </mat-error>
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
          [loading]="isSubmitting()"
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
  readonly #formBuilder = inject(FormBuilder);
  readonly #locale = inject(LOCALE_ID);
  readonly #router = inject(Router);
  readonly #route = inject(ActivatedRoute);
  readonly #logger = inject(Logger);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;
  protected readonly isPasswordHidden = signal(true);
  protected readonly isSubmitting = signal(false);
  protected readonly isOAuthLoading = signal(false);
  protected readonly errorMessage = signal('');
  // Disables inputs + submit when EITHER email submit or Google OAuth is in
  // flight — prevents double-submit without freezing the form just because
  // Google redirect is briefly loading.
  protected readonly isBusy = computed(
    () => this.isSubmitting() || this.isOAuthLoading(),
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

  protected readonly loginForm = this.#formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: [
      '',
      [Validators.required, Validators.minLength(PASSWORD_MIN_LENGTH)],
    ],
  });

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

  protected async signIn(): Promise<void> {
    if (!this.loginForm.valid) {
      this.loginForm.markAllAsTouched();
      this.errorMessage.set(this.#transloco.translate('common.formErrors'));
      return;
    }

    this.isSubmitting.set(true);
    this.clearMessages();

    const { email, password } = this.loginForm.getRawValue();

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
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
