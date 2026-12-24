import { Service, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  type DemoSessionCreate,
  demoSessionCreateSchema,
  demoSessionResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { isApiError } from '@core/api/api-error';
import { ROUTES } from '@core/routing/routes-constants';
import { Logger } from '@core/logging/logger';
import { AuthSessionService } from '@core/auth/auth-session.service';
import { ClientKeyService } from '@core/encryption/client-key.service';
import { DEMO_CLIENT_KEY } from '@core/encryption/crypto.utils';

/**
 * Service responsible for initializing demo mode
 *
 * Creates an ephemeral demo session by calling the backend endpoint
 * and storing the returned JWT tokens in Supabase client
 */
@Service()
export class DemoInitializerService {
  readonly #api = inject(ApiClient);
  readonly #router = inject(Router);
  readonly #logger = inject(Logger);
  readonly #authSession = inject(AuthSessionService);
  readonly #clientKeyService = inject(ClientKeyService);
  readonly #transloco = inject(TranslocoService);

  readonly #isInitializing = signal(false);
  readonly isInitializing = this.#isInitializing.asReadonly();

  /**
   * Start a demo session, then open the dashboard.
   *
   * @param turnstileToken - Cloudflare Turnstile response token for anti-bot verification
   */
  async startDemoSession(turnstileToken: string): Promise<void> {
    if (this.#isInitializing()) {
      this.#logger.warn('Demo session initialization already in progress');
      return;
    }

    this.#isInitializing.set(true);

    try {
      this.#logger.info('Starting demo session...');

      // Call backend to create demo user and session with Turnstile token
      const payload: DemoSessionCreate = { turnstileToken };
      const response = await firstValueFrom(
        this.#api.post$(
          '/demo/session',
          payload,
          demoSessionResponseSchema,
          demoSessionCreateSchema,
        ),
      );

      const session = response.data.session;

      this.#logger.info('Demo session created', {
        userId: session.user.id,
        email: session.user.email,
      });

      // Before the session: preload and settings start as soon as it is set.
      this.#clientKeyService.setDirectKey(DEMO_CLIENT_KEY);
      const sessionResult = await this.#authSession.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });

      if (!sessionResult.success) {
        this.#clientKeyService.clear();
        throw new Error(
          sessionResult.error || 'Failed to set authentication session',
        );
      }

      this.#logger.info('Demo mode activated successfully');

      // Redirect to dashboard
      await this.#router.navigate(['/', ROUTES.DASHBOARD]);
    } catch (error) {
      this.#logger.error('Failed to start demo session', { error });

      // Provide specific error messages based on error type
      if (isApiError(error)) {
        if (error.status === 0) {
          throw new Error(
            this.#transloco.translate('errors.serverUnreachable'),
          );
        } else if (error.status >= 500) {
          throw new Error(this.#transloco.translate('errors.serverProblem'));
        } else if (error.status === 429) {
          throw new Error(this.#transloco.translate('errors.tooManyAttempts'));
        }
      }

      // Re-throw original error for other cases
      throw error;
    } finally {
      this.#isInitializing.set(false);
    }
  }

  /**
   * Exit demo mode and sign out the user
   */
  async exitDemoMode(): Promise<void> {
    await this.#authSession.signOut('demo_exit');
    this.#logger.info('Demo mode exited and user signed out');
  }
}
