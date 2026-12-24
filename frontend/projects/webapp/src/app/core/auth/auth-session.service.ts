import { Service, inject, DestroyRef } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import {
  isAuthRetryableFetchError,
  type Session,
  type SupabaseClient,
  type AuthError,
} from '@supabase/supabase-js';
import { ANALYTICS_EVENTS } from 'pulpe-shared';
import { ApplicationConfiguration } from '../config/application-configuration';
import { Logger } from '../logging/logger';
import { AuthStore, type AuthSessionState } from './auth-store';
import { AuthErrorLocalizer } from './auth-error-localizer';
import { AUTH_ERROR_KEYS, SCHEDULED_DELETION_PARAMS } from './auth-constants';
import { isE2EMode, type E2EWindow } from './e2e-window';
import { OPEN_LOGIN_PAGE } from './open-login-page';
import { SUPABASE_CLIENT_FACTORY } from './supabase-client-factory';
import { ROUTES } from '@core/routing/routes-constants';
import { PostHogService } from '../analytics/posthog';
import { ClientKeyService } from '../encryption/client-key.service';
import { StorageService } from '../storage/storage.service';

export type SignOutSource =
  | 'user_initiated'
  | 'vault_code'
  | 'demo_exit'
  | 'scheduled_deletion'
  | 'account_blocked'
  | 'session_expired'
  | 'refresh_failed';

interface DecodedJwt {
  readonly sub: string;
  readonly exp: number;
}

export interface AuthResult {
  success: boolean;
  error?: string;
}

@Service()
export class AuthSessionService {
  readonly #authStore = inject(AuthStore);
  readonly #router = inject(Router);
  readonly #applicationConfig = inject(ApplicationConfiguration);
  readonly #errorLocalizer = inject(AuthErrorLocalizer);
  readonly #logger = inject(Logger);
  readonly #createSupabaseClient = inject(SUPABASE_CLIENT_FACTORY);
  readonly #clientKey = inject(ClientKeyService);
  readonly #postHog = inject(PostHogService);
  readonly #storage = inject(StorageService);
  readonly #openLoginPage = inject(OPEN_LOGIN_PAGE);
  readonly #transloco = inject(TranslocoService);
  readonly #destroyRef = inject(DestroyRef);

  #supabaseClient: SupabaseClient | null = null;
  #authSubscription: (() => void) | null = null;
  #initPromise: Promise<void> | null = null;
  #refreshPromise: Promise<boolean> | null = null;
  #signOutPromise: Promise<void> | null = null;

  getClient(): SupabaseClient {
    if (!this.#supabaseClient) {
      throw new Error('Supabase client not initialized');
    }
    return this.#supabaseClient;
  }

  initializeAuthState(): Promise<void> {
    if (this.#supabaseClient) {
      this.#logger.debug('Auth already initialized, skipping');
      return Promise.resolve();
    }
    return (this.#initPromise ??=
      this.#initializeSupabaseSessionTracking().finally(() => {
        this.#initPromise = null;
      }));
  }

  async setSession(session: {
    access_token: string;
    refresh_token: string;
  }): Promise<AuthResult> {
    const decoded = this.#decodeJwt(session.access_token);
    if (!decoded) {
      this.#logger.warn('setSession rejected: malformed access token');
      return {
        success: false,
        error: this.#transloco.translate(
          AUTH_ERROR_KEYS.UNEXPECTED_SESSION_ERROR,
        ),
      };
    }

    if (decoded.exp * 1000 <= Date.now()) {
      this.#logger.warn('setSession rejected: access token expired');
      return {
        success: false,
        error: this.#transloco.translate(AUTH_ERROR_KEYS.SESSION_EXPIRED),
      };
    }

    try {
      this.#logger.info('Applying session', { userId: decoded.sub });

      const { data, error } = await this.getClient().auth.setSession(session);

      if (error) {
        return {
          success: false,
          error: this.#errorLocalizer.localizeAuthError(error),
        };
      }

      if (!data.session) {
        this.#logger.warn('setSession returned no session without error');
        this.#updateAuthStateFromSession(null);
        return {
          success: false,
          error: this.#transloco.translate(AUTH_ERROR_KEYS.SESSION_EXPIRED),
        };
      }

      this.#updateAuthStateFromSession(data.session);
      return { success: true };
    } catch (error) {
      this.#logger.error('Error setting session:', error);
      return {
        success: false,
        error: this.#transloco.translate(
          AUTH_ERROR_KEYS.UNEXPECTED_SESSION_ERROR,
        ),
      };
    }
  }

  async verifyPassword(password: string): Promise<AuthResult> {
    const email = this.#authStore.user()?.email;
    if (!email) {
      return {
        success: false,
        error: this.#transloco.translate(AUTH_ERROR_KEYS.USER_NOT_CONNECTED),
      };
    }

    return this.#run('Error verifying password:', (auth) =>
      auth.signInWithPassword({ email, password }),
    );
  }

  async updatePassword(newPassword: string): Promise<AuthResult> {
    if (isE2EMode()) {
      this.#logger.info(
        '🎭 Mode test E2E: Simulation du changement de mot de passe',
      );
      return { success: true };
    }

    return this.#run('Error updating password:', (auth) =>
      auth.updateUser({ password: newPassword }),
    );
  }

  signOut(source: SignOutSource): Promise<void> {
    return (this.#signOutPromise ??= this.#performSignOut(source).finally(
      () => {
        this.#signOutPromise = null;
      },
    ));
  }

  async #performSignOut(source: SignOutSource): Promise<void> {
    try {
      if (isE2EMode()) {
        this.#logger.debug('🎭 Mode test E2E: Simulation du logout');
        return;
      }

      if (!this.#supabaseClient) {
        return;
      }

      try {
        this.#postHog.captureEvent(ANALYTICS_EVENTS.LOGOUT_COMPLETED, {
          source,
        });
      } catch (trackingError) {
        this.#logger.error(
          'Erreur inattendue lors du tracking de déconnexion:',
          trackingError,
        );
      }

      // Local scope preserves other devices, including iOS. Global revocation
      // is reserved for server-side account deletion.
      const { error } = await this.#supabaseClient.auth.signOut({
        scope: 'local',
      });
      if (error) throw error;
    } catch (error) {
      this.#logger.error('Erreur lors de la déconnexion:', error);
      // auth-js keeps the stored session when its server does not answer, and
      // the login page would then open the account again.
      await this.#supabaseClient?.auth['_removeSession']();
    } finally {
      this.#clearLocalAuthStateAndUserData();
    }
  }

  resetPasswordForEmail(email: string): Promise<AuthResult> {
    return this.#run('Error sending password reset email:', (auth) =>
      auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      }),
    );
  }

  async #run(
    errorLog: string,
    call: (
      auth: SupabaseClient['auth'],
    ) => Promise<{ error: AuthError | null }>,
  ): Promise<AuthResult> {
    try {
      const { error } = await call(this.getClient().auth);
      return error
        ? {
            success: false,
            error: this.#errorLocalizer.localizeAuthError(error),
          }
        : { success: true };
    } catch (error) {
      this.#logger.error(errorLog, error);
      return {
        success: false,
        error: this.#transloco.translate(
          AUTH_ERROR_KEYS.UNEXPECTED_SESSION_ERROR,
        ),
      };
    }
  }

  refreshSession(): Promise<boolean> {
    return (this.#refreshPromise ??=
      this.#refreshSessionAndUpdateState().finally(() => {
        this.#refreshPromise = null;
      }));
  }

  async #initializeSupabaseSessionTracking(): Promise<void> {
    const url = this.#applicationConfig.supabaseUrl();
    const key = this.#applicationConfig.supabaseAnonKey();

    if (!url || !key) {
      throw new Error('Configuration Supabase manquante après initialisation');
    }

    this.#supabaseClient = this.#createSupabaseClient(url, key);

    if (isE2EMode()) {
      const mockState = this.#getE2EMockState();
      if (mockState) {
        this.#logger.debug(
          '🎭 Mode test E2E détecté, utilisation des mocks auth',
        );
        this.#authStore.set(this.#sessionStateFromMock(mockState));
        return;
      }
    }

    try {
      const {
        data: { session },
        error,
      } = await this.#supabaseClient.auth.getSession();

      if (error) {
        this.#logger.error(
          'Erreur lors de la récupération de la session:',
          error,
        );
        this.#updateAuthStateFromSession(null);
        return;
      }

      this.#updateAuthStateFromSession(session);

      const { data } = this.#supabaseClient.auth.onAuthStateChange(
        (event, session) => {
          this.#handleAuthEvent(event, session);
        },
      );

      this.#authSubscription = () => data.subscription.unsubscribe();
      this.#destroyRef.onDestroy(() => this.#authSubscription?.());
    } catch (error) {
      this.#logger.error(
        "Erreur lors de l'initialisation de l'authentification:",
        error,
      );
      this.#updateAuthStateFromSession(null);
    }
  }

  async #refreshSessionAndUpdateState(): Promise<boolean> {
    const { data, error } = await this.getClient().auth.refreshSession();

    if (error) {
      if (isAuthRetryableFetchError(error)) {
        throw error;
      }
      this.#logger.error(
        'Erreur lors du rafraîchissement de la session:',
        error,
      );
      return false;
    }

    this.#updateAuthStateFromSession(data.session ?? null);
    return !!data.session;
  }

  #handleAuthEvent(event: string, session: Session | null): void {
    this.#logger.debug('Auth event:', { event, session: session?.user?.id });

    if (
      (event === 'SIGNED_IN' ||
        event === 'TOKEN_REFRESHED' ||
        event === 'USER_UPDATED') &&
      session?.user?.app_metadata?.['scheduledDeletionAt']
    ) {
      const deletionDate = session.user.app_metadata['scheduledDeletionAt'];
      this.#logger.warn(
        'User account scheduled for deletion detected, signing out',
        { userId: session.user.id },
      );
      const queryParams = {
        [SCHEDULED_DELETION_PARAMS.REASON]:
          SCHEDULED_DELETION_PARAMS.REASON_VALUE,
        [SCHEDULED_DELETION_PARAMS.DATE]: String(deletionDate),
      };
      const wasSignedIn = this.#authStore.isAuthenticated();
      this.signOut('scheduled_deletion').finally(() => {
        // Not signed in yet: the login page itself is showing the message.
        if (wasSignedIn) this.#openLoginPage(queryParams);
        else this.#router.navigate(['/', ROUTES.LOGIN], { queryParams });
      });
      return;
    }

    switch (event) {
      case 'SIGNED_IN':
      case 'TOKEN_REFRESHED':
      case 'PASSWORD_RECOVERY':
      case 'USER_UPDATED':
        this.#updateAuthStateFromSession(session);
        break;
      case 'SIGNED_OUT':
        this.#leaveEndedSession();
        break;
    }
  }

  /** The session ended without `signOut`: in another tab, or refused by the server. */
  #leaveEndedSession(): void {
    if (this.#signOutPromise || !this.#authStore.isAuthenticated()) return;

    this.#clearLocalAuthStateAndUserData();
    this.#openLoginPage(
      this.#refreshPromise ? { reason: 'session_expired' } : undefined,
    );
  }

  #clearLocalAuthStateAndUserData(): void {
    this.#updateAuthStateFromSession(null);
    for (const clear of [
      () => this.#clientKey.clearPreservingDeviceTrust(),
      () => this.#postHog.reset(),
      () => this.#storage.clearAllUserData(),
    ]) {
      try {
        clear();
      } catch (error) {
        this.#logger.error('Sign-out left some account data behind:', error);
      }
    }
  }

  #updateAuthStateFromSession(session: Session | null): void {
    this.#authStore.set(
      session
        ? { phase: 'authenticated', session }
        : { phase: 'unauthenticated' },
    );
  }

  #sessionStateFromMock(mock: {
    session: Session | null;
    isLoading: boolean;
  }): AuthSessionState {
    if (mock.session) return { phase: 'authenticated', session: mock.session };
    if (mock.isLoading) return { phase: 'booting' };
    return { phase: 'unauthenticated' };
  }

  #getE2EMockState() {
    return (window as E2EWindow).__E2E_MOCK_AUTH_STATE__;
  }

  #decodeJwt(token: string): DecodedJwt | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
      const payload = JSON.parse(
        atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')),
      );
      if (typeof payload.exp !== 'number' || typeof payload.sub !== 'string') {
        return null;
      }
      return payload;
    } catch {
      return null;
    }
  }
}
