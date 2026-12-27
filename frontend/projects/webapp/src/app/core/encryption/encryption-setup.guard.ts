import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { ClientKeyService } from './client-key.service';
import { EncryptionApi } from './encryption-api';
import { AuthStore } from '@core/auth/auth-store';
import { isApiError } from '@core/api/api-error';
import { ROUTES } from '@core/routing/routes-constants';

export const encryptionSetupGuard: CanActivateFn = () => {
  const clientKeyService = inject(ClientKeyService);
  const authStore = inject(AuthStore);
  const encryptionApi = inject(EncryptionApi);
  const router = inject(Router);

  // Demo mode bypasses vault code setup - demo data is ephemeral and public
  if (authStore.isDemo()) return true;

  const key = clientKeyService.clientKeyHex();

  if (!authStore.user()?.user_metadata?.['vaultCodeConfigured']) {
    // Only a key in memory is stale here: without one, the key this device
    // remembers after a sign-out is still in local storage and must stay.
    if (key) clientKeyService.clear();
    return router.createUrlTree(['/', ROUTES.SETUP_VAULT_CODE]);
  }

  if (!key) return router.createUrlTree(['/', ROUTES.ENTER_VAULT_CODE]);
  if (!clientKeyService.needsServerValidation()) return true;

  // Validate stale localStorage keys against the server before granting access.
  // Prevents data corruption when vault code was changed on another device.
  return encryptionApi.validateKey$(key).pipe(
    map(() => {
      clientKeyService.markValidated();
      return true;
    }),
    catchError((error: unknown) => {
      if (isApiError(error) && error.status === 429) {
        // Optimistic passthrough: don't block the user, but don't fake validation.
        // Cache is NOT written — needsServerValidation stays true. On the next
        // full page load, the guard will re-attempt. This is safe: 429 responses
        // are cheap, and validation will succeed once the rate-limit window clears.
        return of(true);
      }
      clientKeyService.clear();
      return of(router.createUrlTree(['/', ROUTES.ENTER_VAULT_CODE]));
    }),
  );
};
