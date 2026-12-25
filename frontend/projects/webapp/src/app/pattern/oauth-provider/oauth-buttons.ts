import { Component, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { PostHogService } from '@core/analytics/posthog';
import {
  AUTH_ERROR_KEYS,
  AuthOAuthService,
  type OAuthProvider,
} from '@core/auth';
import { Logger } from '@core/logging/logger';

const PROVIDERS: { id: OAuthProvider; labelKey: string }[] = [
  { id: 'apple', labelKey: 'auth.continueWithApple' },
  { id: 'google', labelKey: 'auth.continueWithGoogle' },
];

@Component({
  selector: 'pulpe-oauth-buttons',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslocoPipe,
  ],
  host: { class: 'pulpe-button-48 flex flex-col gap-3' },
  template: `
    @for (provider of PROVIDERS; track provider.id) {
      <button
        matButton="outlined"
        type="button"
        class="w-full"
        [class.pulpe-apple-signin]="provider.id === 'apple'"
        [attr.data-testid]="provider.id + '-' + testIdSuffix()"
        [disabled]="!!leavingFor() || disabled()"
        (click)="signIn(provider.id)"
      >
        @if (leavingFor() === provider.id) {
          <div class="flex items-center justify-center">
            <mat-progress-spinner
              mode="indeterminate"
              [diameter]="20"
              [attr.aria-label]="'auth.oauthLoading' | transloco"
              role="progressbar"
              class="pulpe-loading-indicator mr-2"
            ></mat-progress-spinner>
            <span aria-live="polite">{{
              'auth.oauthLoading' | transloco
            }}</span>
          </div>
        } @else {
          <div class="flex items-center justify-center gap-2">
            <mat-icon [svgIcon]="provider.id" />
            <span>{{ provider.labelKey | transloco }}</span>
          </div>
        }
      </button>
    }
  `,
})
export class OAuthButtons {
  readonly #authOAuth = inject(AuthOAuthService);
  readonly #transloco = inject(TranslocoService);
  readonly #logger = inject(Logger);
  readonly #postHog = inject(PostHogService);

  readonly testIdSuffix = input.required<string>();
  readonly returnUrl = input<string>();
  // Le parent gèle le bouton pendant qu'un autre submit est en vol (email,
  // demo/turnstile) : un redirect OAuth abandonnerait un compte peut-être
  // déjà créé côté serveur.
  readonly disabled = input(false);
  /**
   * On the pages that create an account: remembers the provider, so
   * `capturePendingSignupCompleted` can emit signup_completed after the OAuth
   * redirect. Without it, that signup is invisible to the funnel.
   */
  readonly tracksSignup = input(false);

  readonly busyChange = output<boolean>();
  readonly authError = output<string>();

  protected readonly PROVIDERS = PROVIDERS;
  protected readonly leavingFor = signal<OAuthProvider | null>(null);

  protected async signIn(provider: OAuthProvider): Promise<void> {
    if (this.disabled() || this.leavingFor()) return;
    this.leavingFor.set(provider);
    this.busyChange.emit(true);
    if (this.tracksSignup()) {
      this.#postHog.setPendingSignupMethod(provider);
      this.#postHog.captureEvent(ANALYTICS_EVENTS.SIGNUP_STARTED, {
        method: provider,
      });
    }

    try {
      const result = await this.#authOAuth.signInWithOAuth(
        provider,
        this.returnUrl(),
      );

      if (!result.success) this.#fail(result.error);
    } catch (err) {
      this.#logger.error(`${provider} OAuth error`, err);
      this.#fail();
    } finally {
      // Pas de clear ici : le succès OAuth passe par ce point avant que le
      // redirect n'emporte la page — effacer tue le signup_completed lu au
      // retour. La clé est consommée à la lecture ; l'échec avéré passe par #fail.
      this.leavingFor.set(null);
      this.busyChange.emit(false);
    }
  }

  #fail(
    message = this.#transloco.translate(AUTH_ERROR_KEYS.OAUTH_CONNECTION_ERROR),
  ): void {
    if (this.tracksSignup()) this.#postHog.clearPendingSignupMethod();
    this.authError.emit(message);
  }
}
