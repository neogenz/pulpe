import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Service, InjectionToken } from '@angular/core';
import { defer, type Observable, throwError, timer } from 'rxjs';
import { catchError, map, retry } from 'rxjs/operators';
import { type ZodType } from 'zod';
import { ApplicationConfiguration } from '../config/application-configuration';
import { Logger } from '../logging/logger';
import { normalizeApiError } from './api-error';

/** Base backoff for transient GET retries — tests collapse it to 0. */
export const API_RETRY_BASE_DELAY_MS = new InjectionToken<number>(
  'API_RETRY_BASE_DELAY_MS',
  { factory: () => 400 },
);

const TRANSIENT_RETRY_COUNT = 2;

/** Self-healing failures: network blip, 5xx, timeout, rate-limit. */
function isTransientError(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status === 0 ||
      error.status >= 500 ||
      error.status === 408 ||
      error.status === 429)
  );
}

@Service()
export class ApiClient {
  readonly #http = inject(HttpClient);
  readonly #config = inject(ApplicationConfiguration);
  readonly #logger = inject(Logger);
  readonly #retryBaseDelayMs = inject(API_RETRY_BASE_DELAY_MS);

  get #baseUrl(): string {
    return this.#config.backendApiUrl();
  }

  get$<T>(path: string, schema: ZodType<T>): Observable<T> {
    return this.#http.get<unknown>(`${this.#baseUrl}${path}`).pipe(
      this.#retryTransient<unknown>(),
      map((res) => schema.parse(res)),
      catchError((error) => this.#handleError(error)),
    );
  }

  /**
   * Reads are idempotent — absorb transient failures with a short backoff
   * (400ms, 1.2s) instead of surfacing an error screen for a condition the
   * next attempt resolves. Mutations are NEVER replayed here.
   */
  #retryTransient<T>() {
    return retry<T>({
      count: TRANSIENT_RETRY_COUNT,
      delay: (error, retryCount) => {
        if (!isTransientError(error)) return throwError(() => error);
        return timer(this.#retryBaseDelayMs * 3 ** (retryCount - 1));
      },
    });
  }

  /**
   * `headers` is for one-off request-scoped headers (a vault key proven for a
   * single call); the interceptors still add the session ones.
   */
  post$<TRes, TReq = unknown>(
    path: string,
    body: TReq,
    responseSchema: ZodType<TRes>,
    requestSchema?: ZodType<TReq>,
    headers?: Record<string, string>,
  ): Observable<TRes> {
    return this.#mutate(
      'POST',
      path,
      () => (requestSchema ? requestSchema.parse(body) : body),
      (res) => responseSchema.parse(res),
      headers,
    );
  }

  /**
   * POST a multipart body (file upload). No `Content-Type` is set: the browser
   * writes `multipart/form-data` with its boundary, and a hand-set header would
   * drop the boundary and break the body.
   */
  postFormData$<TRes>(
    path: string,
    body: FormData,
    responseSchema: ZodType<TRes>,
  ): Observable<TRes> {
    return this.#mutate(
      'POST',
      path,
      () => body,
      (res) => responseSchema.parse(res),
    );
  }

  patch$<TRes, TReq = unknown>(
    path: string,
    body: TReq,
    responseSchema: ZodType<TRes>,
    requestSchema?: ZodType<TReq>,
  ): Observable<TRes> {
    return this.#mutate(
      'PATCH',
      path,
      () => (requestSchema ? requestSchema.parse(body) : body),
      (res) => responseSchema.parse(res),
    );
  }

  put$<TRes, TReq = unknown>(
    path: string,
    body: TReq,
    responseSchema: ZodType<TRes>,
    requestSchema?: ZodType<TReq>,
  ): Observable<TRes> {
    return this.#mutate(
      'PUT',
      path,
      () => (requestSchema ? requestSchema.parse(body) : body),
      (res) => responseSchema.parse(res),
    );
  }

  delete$<T>(path: string, schema: ZodType<T>): Observable<T> {
    return this.#mutate(
      'DELETE',
      path,
      () => null,
      (res) => schema.parse(res),
    );
  }

  /**
   * DELETE for endpoints returning 204 with no body (AC-1.3)
   */
  deleteVoid$(path: string): Observable<void> {
    return this.#mutate(
      'DELETE',
      path,
      () => null,
      (res) => res as void,
    );
  }

  /**
   * POST for endpoints returning void (toggle, actions without response body).
   * Pass `requestSchema` to validate the body before sending.
   */
  postVoid$<TReq = unknown>(
    path: string,
    body: TReq = {} as TReq,
    requestSchema?: ZodType<TReq>,
  ): Observable<void> {
    return this.#mutate(
      'POST',
      path,
      () => (requestSchema ? requestSchema.parse(body) : body),
      (res) => res as void,
    );
  }

  /** Every write goes through here: never replayed, unlike reads. */
  #mutate<T>(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    payload: () => unknown,
    parse: (response: unknown) => T,
    headers?: Record<string, string>,
  ): Observable<T> {
    // `defer` so a payload rejected by its schema is mapped like any failure.
    return defer(() =>
      this.#http.request<unknown>(method, `${this.#baseUrl}${path}`, {
        body: payload(),
        headers,
      }),
    ).pipe(
      map(parse),
      catchError((error) => this.#handleError(error)),
    );
  }

  #handleError(error: unknown): Observable<never> {
    const apiError = normalizeApiError(error);
    this.#logger.error(`[ApiClient] ${apiError.message}`, {
      code: apiError.code,
      status: apiError.status,
    });
    return throwError(() => apiError);
  }
}
