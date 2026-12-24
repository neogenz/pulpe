import { MAT_SNACK_BAR_DEFAULT_OPTIONS } from '@angular/material/snack-bar';
import {
  type Routes,
  provideRouter,
  withAutoCleanupInjectors,
  withComponentInputBinding,
  withInMemoryScrolling,
  withRouterConfig,
  withViewTransitions,
  TitleStrategy,
} from '@angular/router';
import { ViewportScroller } from '@angular/common';
import { withChunkReloadRecovery } from './routing/navigation-error-handler';

import {
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  inject,
  Injector,
  runInInjectionContext,
} from '@angular/core';
import {
  provideLottieOptions,
  provideCacheableAnimationLoader,
} from 'ngx-lottie';
import { provideLocale } from './locale';
import { provideAngularMaterial } from './angular-material';
import { provideAuth } from './auth/auth-providers';
import { AuthSessionService } from './auth/auth-session.service';
import { PageViewportScroller } from './routing/page-viewport-scroller';
import { PulpeTitleStrategy } from './routing/title-strategy';
import { AppVersionStore } from './app-version/app-version-store';
import { ApplicationConfiguration } from './config/application-configuration';
import { PostHogService } from './analytics/posthog';
import { AnalyticsIdentitySync } from './analytics/analytics-identity-sync';
import { provideGlobalErrorHandler } from './analytics/global-error-handler';
import { Logger } from './logging/logger';
import { provideSplashRemoval } from './lifecycle/splash-removal';
import { ClientKeyService } from './encryption/client-key.service';
import { PreloadService } from './preload/preload.service';
import { ResumeRefreshService } from './lifecycle/resume-refresh.service';
import { ThemeService } from './theme/theme.service';
import { provideAppTransloco } from './i18n/transloco-config';
import { provideZiflux, withDevtools } from 'ngx-ziflux';

function provideLottie() {
  return [
    provideLottieOptions({
      player: () => import('lottie-web'),
    }),
    provideCacheableAnimationLoader(),
  ];
}

export function provideCore({ routes }: { routes: Routes }) {
  return [
    // global error handling: zoneless Angular has no zone.js to report them
    provideBrowserGlobalErrorListeners(),

    // Snackbars last 5s unless a call sets its own (undo window, long errors)
    { provide: MAT_SNACK_BAR_DEFAULT_OPTIONS, useValue: { duration: 5000 } },

    provideRouter(
      routes,
      withRouterConfig({
        onSameUrlNavigation: 'reload',
        urlUpdateStrategy: 'eager',
        canceledNavigationResolution: 'computed',
      }),
      withComponentInputBinding(),
      // Without it a feature's route-provided store outlives the page and keeps refetching.
      withAutoCleanupInjectors(),
      withInMemoryScrolling({
        anchorScrolling: 'enabled',
        scrollPositionRestoration: 'enabled',
      }),
      withViewTransitions({ skipInitialTransition: true }),
      withChunkReloadRecovery(),
    ),

    // Scroll restoration targets the element that actually scrolls — APRÈS le router
    { provide: ViewportScroller, useClass: PageViewportScroller },

    // Custom title strategy - APRÈS le router
    { provide: TitleStrategy, useExisting: PulpeTitleStrategy },

    // HTTP Client must be provided before anything that uses it
    ...provideAuth(),

    // SWR caching layer for resource API
    provideZiflux({ staleTime: 30_000, expireTime: 300_000 }, withDevtools()),

    // Global error handler with PostHog integration (needs HttpClient via PostHogService)
    provideGlobalErrorHandler(),

    // Remove splash screen once first navigation completes (or after timeout)
    provideSplashRemoval(),

    // perform initialization, has to be last
    // Sequential initialization with explicit order
    provideAppInitializer(async () => {
      const applicationConfig = inject(ApplicationConfiguration);
      const postHogService = inject(PostHogService);
      const authSession = inject(AuthSessionService);
      const analyticsIdentitySync = inject(AnalyticsIdentitySync);
      const clientKeyService = inject(ClientKeyService);
      const resumeRefresh = inject(ResumeRefreshService);
      const appVersionStore = inject(AppVersionStore);
      const injector = inject(Injector);
      const logger = inject(Logger);

      // Force instantiation — effect() inside will preload data when authenticated
      // Must be called before any await to stay in injection context
      inject(PreloadService);
      inject(ThemeService);
      resumeRefresh.initialize();

      // 0. Restore client encryption key from sessionStorage (if available)
      clientKeyService.initialize();

      // 1. Charger la configuration d'abord (requise par PostHog et Auth)
      await applicationConfig.initialize();

      // 1b. Force-update gate : non-bloquant, fail-open (requiert backendApiUrl)
      appVersionStore.initialize();

      // 2. Initialiser PostHog et Auth en parallèle (les deux ne dépendent que de la config)
      const initPostHog = async () => {
        try {
          await postHogService.initialize();
          runInInjectionContext(injector, () => {
            analyticsIdentitySync.initializeAnalyticsTracking();
            logger.debug('Analytics service ready', {
              isActive: analyticsIdentitySync.isActive(),
            });
          });
        } catch (postHogError) {
          if (applicationConfig.isDevelopment()) {
            throw postHogError;
          }
          logger.warn(
            'PostHog initialization failed, continuing without analytics',
            postHogError,
          );
        }
      };

      try {
        await Promise.all([initPostHog(), authSession.initializeAuthState()]);
      } catch (error) {
        logger.error("Erreur lors de l'initialisation", error);
        throw error;
      }
    }),

    ...provideLocale(),
    ...provideAngularMaterial(),
    ...provideLottie(),
    ...provideAppTransloco(),
  ];
}
