import { inject } from '@angular/core';
import {
  type HttpInterceptorFn,
  type HttpRequest,
  type HttpEvent,
  type HttpErrorResponse,
  type HttpHandlerFn,
} from '@angular/common/http';
import { Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { API_ERROR_CODES } from 'pulpe-shared';
import { type Observable, throwError, from, switchMap, catchError } from 'rxjs';
import { AuthSessionService } from './auth-session.service';
import { AuthStore } from './auth-store';
import { ApplicationConfiguration } from '../config/application-configuration';
import { ROUTES } from '../routing/routes-constants';
import { AUTH_ERROR_KEYS, SIGNED_OUT_REASON_KEYS } from './auth-constants';
import { OPEN_LOGIN_PAGE } from './open-login-page';

interface InterceptorContext {
  readonly req: HttpRequest<unknown>;
  readonly next: HttpHandlerFn;
  readonly session: AuthSessionService;
  readonly authStore: AuthStore;
  readonly router: Router;
  readonly transloco: TranslocoService;
  readonly openLoginPage: (queryParams: Record<string, string>) => void;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const session = inject(AuthSessionService);
  const authStore = inject(AuthStore);
  const applicationConfig = inject(ApplicationConfiguration);
  const router = inject(Router);
  const transloco = inject(TranslocoService);
  const openLoginPage = inject(OPEN_LOGIN_PAGE);

  if (!shouldInterceptRequest(req.url, applicationConfig.backendApiUrl())) {
    return next(req);
  }

  const ctx: InterceptorContext = {
    req,
    next,
    session,
    authStore,
    router,
    transloco,
    openLoginPage,
  };

  return next(addAuthToken(req, authStore)).pipe(
    catchError((error: HttpErrorResponse) => handleAuthError(error, ctx)),
  );
};

function shouldInterceptRequest(url: string, backendApiUrl: string): boolean {
  if (!backendApiUrl) return false;
  return url.startsWith(backendApiUrl);
}

function addAuthToken(
  req: HttpRequest<unknown>,
  authStore: AuthStore,
): HttpRequest<unknown> {
  const accessToken = authStore.session()?.access_token;
  if (!accessToken) return req;
  return req.clone({
    headers: req.headers.set('Authorization', `Bearer ${accessToken}`),
  });
}

function handleAuthError(
  error: HttpErrorResponse,
  ctx: InterceptorContext,
): Observable<HttpEvent<unknown>> {
  if (error.status === 401 && ctx.authStore.isAuthenticated()) {
    return from(ctx.session.refreshSession()).pipe(
      catchError((error: unknown) =>
        isAuthRetryableFetchError(error)
          ? throwError(() => error)
          : signOutAndOpenLogin(ctx, 'refresh_failed'),
      ),
      switchMap((refreshed) =>
        refreshed
          ? ctx.next(addAuthToken(ctx.req, ctx.authStore))
          : signOutAndOpenLogin(ctx, 'session_expired'),
      ),
    );
  }

  // A 401 with nothing left to refresh: this tab is already signed out. Left to
  // the feature, it would end as an error card that blames the network and a
  // retry that can only 401 again.
  if (error.status === 401) {
    ctx.router.navigate(['/', ROUTES.LOGIN]);
    return throwError(() => error);
  }

  if (
    error.status === 403 &&
    error.error?.code === API_ERROR_CODES.AUTH_CLIENT_KEY_MISSING
  ) {
    if (
      ctx.router.url.includes(ROUTES.ENTER_VAULT_CODE) ||
      !ctx.authStore.isAuthenticated()
    ) {
      return throwError(() => error);
    }
    ctx.router.navigate(['/', ROUTES.ENTER_VAULT_CODE]);
    return throwError(
      () =>
        new Error(ctx.transloco.translate(AUTH_ERROR_KEYS.CLIENT_KEY_MISSING)),
    );
  }

  if (
    error.status === 403 &&
    error.error?.code === API_ERROR_CODES.USER_ACCOUNT_BLOCKED
  ) {
    return signOutAndOpenLogin(ctx, 'account_blocked');
  }

  return throwError(() => error);
}

function signOutAndOpenLogin(
  ctx: InterceptorContext,
  reason: keyof typeof SIGNED_OUT_REASON_KEYS,
): Observable<never> {
  return from(ctx.session.signOut(reason)).pipe(
    switchMap(() => {
      ctx.openLoginPage({ reason });
      return throwError(
        () =>
          new Error(ctx.transloco.translate(SIGNED_OUT_REASON_KEYS[reason])),
      );
    }),
  );
}
