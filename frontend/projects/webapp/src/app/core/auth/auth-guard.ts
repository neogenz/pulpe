import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { ROUTES } from '@core/routing/routes-constants';
import { AuthStore } from './auth-store';

/**
 * Protects routes from unauthenticated access.
 *
 * This guard is intended for private pages that require a logged-in user.
 * If the user is not authenticated, it redirects them to the login page.
 *
 * The session is already resolved here: the first navigation starts after the
 * app initializer has awaited `initializeAuthState()`.
 *
 * The attempted URL travels to the login page as `returnUrl`: a page reached by
 * a link from outside the app (the OAuth consent screen an agent sends the user
 * to) would otherwise be lost, and signing in would land on the dashboard.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const authStore = inject(AuthStore);
  const router = inject(Router);

  const toLogin = () =>
    router.createUrlTree([ROUTES.LOGIN], {
      queryParams: { returnUrl: state.url },
    });

  return authStore.isAuthenticated() ? true : toLogin();
};
