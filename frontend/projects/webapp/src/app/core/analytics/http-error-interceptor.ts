import type {
  HttpInterceptorFn,
  HttpErrorResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { isExpectedBusinessHttpError } from '@core/api/http-expected-business-noise';
import { errorResponseSchema, REQUEST_ID_HEADER } from 'pulpe-shared';
import { PostHogService } from './posthog';
import { sanitizeUrl } from './posthog-sanitizer';

/** 401/403 are handled by authInterceptor (token refresh, redirect) — not bugs */
const AUTH_HANDLED_STATUSES = new Set([401, 403]);

/** Reports failed requests to PostHog, which cleans the context before sending it. */
export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  const postHogService = inject(PostHogService);

  return next(req).pipe(
    tap({
      error: (error: HttpErrorResponse) => {
        if (
          AUTH_HANDLED_STATUSES.has(error.status) ||
          isExpectedBusinessHttpError(error)
        ) {
          return;
        }

        // Partial: the maintenance answer has a code but not the usual fields.
        const body = errorResponseSchema.partial().safeParse(error.error).data;
        const code = technicalLabel(body?.code);
        const errorName = technicalLabel(body?.error);
        const label = ['HTTP', error.status, code, errorName]
          .filter(Boolean)
          .join(':');
        const exception = new Error(label);
        exception.name = label;

        postHogService.captureException(exception, {
          source: 'http_interceptor',
          httpMethod: req.method,
          httpStatus: error.status,
          httpUrl: error.url ?? undefined,
          errorName: label,
          request_id: req.headers.get(REQUEST_ID_HEADER) ?? undefined,
          backendErrorCode: code,
          backendErrorName: errorName,
          backendStatusCode: body?.statusCode,
          backendMethod: body?.method,
          backendPath: body?.path && sanitizeUrl(body.path),
          backendSuccess: body?.success,
        });
      },
    }),
  );
};

// Keeps a sentence, which may hold private words, out of the exception name.
function technicalLabel(value: string | undefined): string | undefined {
  return value && /^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(value)
    ? value
    : undefined;
}
