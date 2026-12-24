import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';

import { AuthStore } from './auth-store';
import { ROUTES } from '@core/routing/routes-constants';

/**
 * Prevents authenticated users from accessing routes.
 *
 * This guard is intended for public-only pages like login or registration.
 * If the user is authenticated, it redirects them to the dashboard.
 * Child route guards (hasBudgetGuard) will handle further routing decisions.
 */
export const publicGuard: CanActivateFn = () => {
  const authStore = inject(AuthStore);
  const router = inject(Router);

  return authStore.isAuthenticated()
    ? router.createUrlTree(['/', ROUTES.DASHBOARD])
    : true;
};
