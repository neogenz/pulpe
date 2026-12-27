import { Service, inject, effect, computed, signal } from '@angular/core';
import { ANALYTICS_PROPERTIES } from 'pulpe-shared';
import { AuthStore } from '../auth/auth-store';
import { PostHogService } from './posthog';
import { Logger } from '../logging/logger';
import { UserSettingsStore } from '../user-settings/user-settings-store';
import type { Properties } from 'posthog-js';

// Trim + reject empty so re-identify can't overwrite a known-good
// email/name with `undefined` (posthog-js serializes that as null).
function pickNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Tells PostHog who is signed in and with which settings. Events go through `PostHogService`. */
@Service()
export class AnalyticsIdentitySync {
  readonly #authStore = inject(AuthStore);
  readonly #postHogService = inject(PostHogService);
  readonly #logger = inject(Logger);
  readonly #userSettingsStore = inject(UserSettingsStore);

  // Tracks whether `identify(userId)` has fired this session. Person property
  // updates are gated on this flag — mirrors the iOS `isIdentified` guard.
  readonly #isIdentified = signal(false);

  readonly isActive = computed(
    () =>
      this.#postHogService.isInitialized() &&
      this.#postHogService.isEnabled() &&
      this.#postHogService.diagnosticSharingEnabled(),
  );

  /** Needs an injection context: the two effects live as long as the app. */
  initializeAnalyticsTracking(): void {
    effect(() => {
      const active = this.isActive();
      const isAuthenticated = this.#authStore.isAuthenticated();
      const isLoading = this.#authStore.isLoading();
      const user = this.#authStore.user();

      if (active && isAuthenticated && user) {
        this.#postHogService.enableTracking();

        // Identify carries the user identity (email, name, supabase_user_id)
        // plus stable session flags (early adopter, demo). Settings are
        // pushed separately via `$set` from the effect below —
        // they are heavier signal deps that
        // would otherwise re-fire identify on every settings tick or PostHog
        // `flagsVersion` bump (feedback loop with this same identify call).
        const isDemo = this.#authStore.isDemo();
        const userMetadata = user.user_metadata as
          | Record<string, unknown>
          | undefined;

        // Privacy policy commits to "prénom" only (legal/privacy-policy.ts).
        // iOS pushes user.firstName — keep webapp aligned. Do NOT fall back
        // to `full_name`/`name` from OAuth providers: Google returns the
        // full given+family name there, which would breach the policy.
        const firstName = pickNonEmptyString(userMetadata?.['firstName']);
        const userEmail = pickNonEmptyString(user.email);

        const identifyProperties: Properties = {
          [ANALYTICS_PROPERTIES.SUPABASE_USER_ID]: user.id,
          [ANALYTICS_PROPERTIES.EARLY_ADOPTER]:
            this.#authStore.isEarlyAdopter(),
          ...(userEmail && { [ANALYTICS_PROPERTIES.EMAIL]: userEmail }),
          ...(firstName && { [ANALYTICS_PROPERTIES.NAME]: firstName }),
          ...(isDemo && { is_demo: true }),
        };

        this.#postHogService.identify(user.id, identifyProperties);
        this.#isIdentified.set(true);
        this.#postHogService.capturePendingSignupCompleted();
        this.#logger.debug('User identified for analytics', {
          userId: user.id,
          isDemo,
        });
      } else if (!active || (!isAuthenticated && !isLoading)) {
        // Identity reset belongs to explicit logout or the local opt-out.
        this.#isIdentified.set(false);
      }
    });

    effect(() => {
      const userSettings = this.#userSettingsStore.settings();
      const locale = this.#userSettingsStore.locale();

      if (userSettings) {
        this.#postHogService.setLocale(locale);
      }

      // Skip until identify has fired and settings have actually loaded.
      // Without this guard a user with `currency = EUR` would briefly land
      // on the CHF cohort before the settings resource resolves.
      if (!this.#isIdentified() || !userSettings) {
        return;
      }

      this.#postHogService.setPersonProperties({
        [ANALYTICS_PROPERTIES.CURRENCY]: userSettings.currency,
        [ANALYTICS_PROPERTIES.SHOW_CURRENCY_SELECTOR]:
          userSettings.showCurrencySelector,
        [ANALYTICS_PROPERTIES.LOCALE]: locale,
      });
    });
  }
}
