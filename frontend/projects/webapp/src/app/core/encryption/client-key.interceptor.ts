import { inject } from '@angular/core';
import {
  type HttpErrorResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { API_ERROR_CODES } from 'pulpe-shared';
import { catchError, throwError } from 'rxjs';

import { ApplicationConfiguration } from '@core/config/application-configuration';
import { ROUTES } from '@core/routing/routes-constants';

import { ClientKeyService } from './client-key.service';
import { encryptionSetupGuard } from './encryption-setup.guard';

export const clientKeyInterceptor: HttpInterceptorFn = (req, next) => {
  const clientKeyService = inject(ClientKeyService);
  const config = inject(ApplicationConfiguration);
  const router = inject(Router);

  const clientKeyHex = clientKeyService.clientKeyHex();
  // Empty until /config.json is loaded, and every URL starts with ''.
  const backendApiUrl = config.backendApiUrl();

  if (
    !clientKeyHex ||
    !backendApiUrl ||
    !req.url.startsWith(backendApiUrl) ||
    req.headers.has('X-Client-Key')
  ) {
    return next(req);
  }

  const clonedReq = req.clone({
    headers: req.headers.set('X-Client-Key', clientKeyHex),
  });

  return next(clonedReq).pipe(
    catchError((error: HttpErrorResponse) => {
      if (
        error.status === 400 &&
        error.error?.code === API_ERROR_CODES.ENCRYPTION_KEY_CHECK_FAILED &&
        !carriesTypedKey(req.url) &&
        // A late answer for the old key must not erase the key typed since.
        clientKeyService.clientKeyHex() === clientKeyHex
      ) {
        clientKeyService.clear();
        if (isVaultPage(router)) {
          router.navigate(['/', ROUTES.ENTER_VAULT_CODE]);
        }
      }
      return throwError(() => error);
    }),
  );
};

// These calls check a PIN typed in a form, which shows the refusal itself.
// Making a new recovery key relies on the stored key instead.
function carriesTypedKey(url: string): boolean {
  return (
    url.includes('/encryption/') &&
    !url.endsWith('/encryption/regenerate-recovery')
  );
}

// The assistant consent and PIN setup pages work without a valid key: leaving
// them would lose the request in progress.
function isVaultPage(router: Router): boolean {
  return !!router.routerState.snapshot.root.firstChild?.routeConfig?.canActivate?.includes(
    encryptionSetupGuard,
  );
}
