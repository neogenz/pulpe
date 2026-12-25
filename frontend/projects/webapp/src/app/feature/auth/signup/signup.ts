import {
  afterNextRender,
  Component,
  computed,
  inject,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import {
  email,
  form,
  FormField,
  FormRoot,
  minLength,
  pattern,
  required,
  validate,
} from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import * as z from 'zod';

import { AuthCredentialsService, PASSWORD_MIN_LENGTH } from '@core/auth';
import { PostHogService } from '@core/analytics/posthog';
import { Logger } from '@core/logging/logger';
import { ROUTES } from '@core/routing/routes-constants';
import { touchedFieldErrors } from '@core/validators';
import { OAuthButtons } from '@app/pattern/oauth-provider';
import { EntryHeader } from '@ui/entry-header';
import { ErrorAlert } from '@ui/error-alert';
import { LoadingButton } from '@ui/loading-button';
import { OnboardingProgress } from '@ui/onboarding-progress';
import {
  PASSWORD_HAS_LETTER,
  PASSWORD_HAS_NUMBER,
  PasswordCriteria,
} from '@ui/password-criteria';
import { SecretField } from '@ui/secret-field';

@Component({
  selector: 'pulpe-signup',
  imports: [
    FormField,
    FormRoot,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatDividerModule,
    RouterLink,
    OAuthButtons,
    EntryHeader,
    ErrorAlert,
    LoadingButton,
    OnboardingProgress,
    PasswordCriteria,
    SecretField,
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
        <span>{{ 'auth.signup.backToHome' | transloco }}</span>
      </button>

      <pulpe-onboarding-progress class="mt-4 mb-7" [currentStep]="1" />

      <pulpe-entry-header
        [title]="'auth.signup.title' | transloco"
        [subtitle]="'auth.signup.subtitle' | transloco"
      />

      <pulpe-oauth-buttons
        testIdSuffix="signup-button"
        [tracksSignup]="true"
        [disabled]="isBusy()"
        (authError)="errorMessage.set($event)"
        (busyChange)="isOAuthLoading.set($event)"
      />

      <div class="flex items-center gap-4 my-6">
        <mat-divider class="flex-1" />
        <span class="text-body-medium text-on-surface-variant">{{
          'common.or' | transloco
        }}</span>
        <mat-divider class="flex-1" />
      </div>

      <form [formRoot]="signupForm" class="space-y-4" data-testid="signup-form">
        <mat-form-field appearance="outline" class="w-full">
          <mat-label>{{ 'form.emailLabel' | transloco }}</mat-label>
          <input
            #emailInput
            matInput
            type="email"
            autocomplete="email"
            [formField]="signupForm.email"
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

        <!-- Seule l'erreur required a un message ici : minlength/hasNumber/hasLetter
             sont portées par la checklist pulpe-password-criteria ci-dessous. -->
        <pulpe-secret-field
          [field]="signupForm.password"
          [label]="'form.passwordLabel' | transloco"
          [placeholder]="'form.passwordPlaceholder' | transloco"
          [toggleLabel]="'form.showPassword' | transloco"
          [errors]="{ required: 'form.passwordRequired' | transloco }"
          (input)="clearMessages()"
          autocomplete="new-password"
          testId="password-input"
        />

        <pulpe-password-criteria
          [password]="signupForm.password().value()"
          [minLength]="PASSWORD_MIN_LENGTH"
        />

        <pulpe-error-alert [message]="errorMessage()" />

        <pulpe-loading-button
          [loading]="signupForm().submitting()"
          [disabled]="isBusy()"
          [loadingText]="'auth.signup.submitting' | transloco"
          icon="person_add"
          testId="signup-submit-button"
          class="mt-4"
        >
          <span class="ml-2">{{ 'auth.signup.submit' | transloco }}</span>
        </pulpe-loading-button>

        <!-- Consentement implicite (sign-in wrap) — parité iOS. Deux verbes
             distincts volontairement : on ACCEPTE les CGU (contrat), on PREND
             CONNAISSANCE de la politique de confidentialité (information art. 13).
             Les fusionner sous un seul « tu acceptes » est la forme d'acceptation
             groupée que visent l'art. 7(2) RGPD et les LD 2/2019 §20 du CEPD.
             Voir docs/CONSENT.md. -->
        <p
          class="text-body-small text-on-surface-variant text-center mt-3"
          data-testid="implicit-consent"
        >
          {{ 'auth.signup.implicitConsent' | transloco }}
          <a
            [routerLink]="['/', ROUTES.LEGAL, ROUTES.LEGAL_TERMS]"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-2"
          >
            {{ 'auth.signup.termsOfService' | transloco }}
          </a>
          {{ 'auth.signup.privacyAcknowledgement' | transloco }}
          <a
            [routerLink]="['/', ROUTES.LEGAL, ROUTES.LEGAL_PRIVACY]"
            target="_blank"
            rel="noopener noreferrer"
            class="text-primary underline underline-offset-2"
          >
            {{ 'auth.signup.privacyPolicy' | transloco }}</a
          >.
        </p>
      </form>

      <div class="text-center mt-6">
        <p class="text-body-medium text-on-surface-variant">
          {{ 'auth.signup.alreadyAccount' | transloco }}
          <a
            [routerLink]="['/', ROUTES.LOGIN]"
            class="pulpe-inline-signin ml-1"
          >
            {{ 'auth.signup.signin' | transloco }}
          </a>
        </p>
      </div>
    </div>
  `,
})
export default class Signup {
  readonly #authCredentials = inject(AuthCredentialsService);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #postHogService = inject(PostHogService);
  readonly #transloco = inject(TranslocoService);

  protected readonly ROUTES = ROUTES;

  protected readonly isOAuthLoading = signal(false);
  protected readonly errorMessage = signal('');
  // Disables submit when EITHER email submit or an OAuth redirect is
  // in flight — prevents double-submit without freezing the form just because
  // a provider redirect is briefly loading.
  protected readonly isBusy = computed(
    () => this.signupForm().submitting() || this.isOAuthLoading(),
  );

  private readonly emailInput =
    viewChild<ElementRef<HTMLInputElement>>('emailInput');

  constructor() {
    afterNextRender(() => {
      this.emailInput()?.nativeElement.focus();
    });
  }

  protected readonly PASSWORD_MIN_LENGTH = PASSWORD_MIN_LENGTH;

  protected readonly signupForm = form(
    signal({ email: '', password: '' }),
    (path) => {
      required(path.email);
      email(path.email);
      // The server refuses addresses that Angular's own rule accepts, like foo@bar.c.
      validate(path.email, ({ value }) =>
        value() === '' || z.email().safeParse(value()).success
          ? null
          : { kind: 'email' },
      );
      required(path.password);
      minLength(path.password, PASSWORD_MIN_LENGTH);
      pattern(path.password, PASSWORD_HAS_NUMBER);
      pattern(path.password, PASSWORD_HAS_LETTER);
    },
    {
      submission: {
        action: () => this.#signUp(),
        onInvalid: () =>
          this.errorMessage.set(this.#transloco.translate('common.formErrors')),
      },
    },
  );
  protected readonly emailErrors = touchedFieldErrors(
    () => this.signupForm.email,
    'required',
    'email',
  );

  protected clearMessages(): void {
    this.errorMessage.set('');
  }

  async #signUp(): Promise<void> {
    this.clearMessages();

    const { email, password } = this.signupForm().value();

    try {
      const result = await this.#authCredentials.signUpWithEmail(
        email,
        password,
      );

      if (result.success) {
        this.#postHogService.clearPendingSignupMethod();
        this.#postHogService.enableTracking();
        this.#postHogService.captureEvent(ANALYTICS_EVENTS.SIGNUP_COMPLETED, {
          method: 'email',
        });
        // Guard redirects to setup-vault-code where recovery key is set up
        this.#router.navigate(['/', ROUTES.DASHBOARD]);
      } else {
        this.errorMessage.set(
          result.error || this.#transloco.translate('auth.signup.errorDefault'),
        );
      }
    } catch (error) {
      this.#logger.error('Erreur lors de la création du compte:', error);
      this.errorMessage.set(
        this.#transloco.translate('common.somethingWentWrong'),
      );
    }
  }
}
