import { HttpErrorResponse } from '@angular/common/http';
import { errorResponseSchema } from 'pulpe-shared';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
    readonly status: number,
    readonly details: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** The request got no verdict, or not yet: offline, timeout, rate limit, 5xx. */
export function isTransientStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/** The same request could still go through: a refusal the server decided on cannot. */
export function isRetryableFailure(error: unknown): boolean {
  return !isApiError(error) || isTransientStatus(error.status);
}

export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ZodError) {
    return new ApiError(
      `Validation failed: ${error.issues.map((i) => i.message).join(', ')}`,
      'ZOD_PARSE_ERROR',
      0,
      error.issues,
    );
  }

  if (error instanceof HttpErrorResponse) {
    const parsed = errorResponseSchema.safeParse(error.error);

    if (parsed.success) {
      return new ApiError(
        parsed.data.message ?? parsed.data.error,
        parsed.data.code,
        error.status,
        parsed.data.details,
      );
    }

    // Fallback: raw error payload
    const message =
      typeof error.error === 'string'
        ? error.error
        : error.message || 'Server error';

    return new ApiError(message, undefined, error.status, error.error);
  }

  if (error instanceof Error) {
    return new ApiError(error.message, undefined, 0, undefined);
  }

  return new ApiError('Unknown error', undefined, 0, error);
}
