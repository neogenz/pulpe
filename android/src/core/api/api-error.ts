import { errorResponseSchema } from "pulpe-shared";
import { ZodError } from "zod";

export const CLIENT_ERROR_CODES = {
  ZOD_PARSE_ERROR: "ZOD_PARSE_ERROR",
  NETWORK_ERROR: "NETWORK_ERROR",
  TIMEOUT: "TIMEOUT",
} as const;

type ClientErrorCode =
  (typeof CLIENT_ERROR_CODES)[keyof typeof CLIENT_ERROR_CODES];

/**
 * Status 0 means no HTTP response was ever received — offline, DNS failure,
 * aborted request. The web client uses the same convention.
 */
export const NO_HTTP_RESPONSE_STATUS = 0;

const UNKNOWN_FAILURE = "UNKNOWN_FAILURE";

/** The message is for logs only: screens translate from `code` and `status`. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string | undefined,
    readonly status: number,
    readonly details: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/**
 * Self-healing failures: network blip, 5xx, timeout, rate limit. Mirrors
 * `isTransientError` in the web `ApiClient`.
 *
 * Status 0 alone is not enough to decide. It covers both "no response ever
 * arrived", which the next attempt may well resolve, and "a response arrived
 * but failed its schema", which is a contract bug that replaying only repeats.
 * The web keeps the same two apart — see `.claude/rules/05-workflows-and-processes/error-handling.md`.
 */
export function isTransientError(error: unknown): boolean {
  if (!isApiError(error)) return false;

  if (error.status === NO_HTTP_RESPONSE_STATUS) {
    return (
      error.code === CLIENT_ERROR_CODES.NETWORK_ERROR ||
      error.code === CLIENT_ERROR_CODES.TIMEOUT
    );
  }

  return error.status >= 500 || error.status === 408 || error.status === 429;
}

/** Builds the error carried by a response the server did answer. */
export function apiErrorFromResponse(
  status: number,
  body: unknown,
  requestId?: string,
): ApiError {
  const parsed = errorResponseSchema.safeParse(body);
  const { code, details } = parsed.success
    ? parsed.data
    : { code: undefined, details: body };
  // Never the server's text: it can name the path and its ids, and an unhandled
  // rejection sends the message to PostHog.
  return new ApiError(
    code ?? UNKNOWN_FAILURE,
    code,
    status,
    details,
    requestId,
  );
}

/** Builds the error carried by a failure that never reached the server. */
export function normalizeApiError(
  error: unknown,
  requestId?: string,
): ApiError {
  if (isApiError(error)) return error;

  const { code, details } = describeFailure(error);
  return new ApiError(
    code ?? UNKNOWN_FAILURE,
    code,
    NO_HTTP_RESPONSE_STATUS,
    details,
    requestId,
  );
}

function describeFailure(error: unknown): {
  code?: ClientErrorCode;
  details?: unknown;
} {
  if (error instanceof ZodError) {
    return { code: CLIENT_ERROR_CODES.ZOD_PARSE_ERROR, details: error.issues };
  }
  if (!(error instanceof Error)) return { details: error };
  if (error.name === "AbortError") return { code: CLIENT_ERROR_CODES.TIMEOUT };
  return { code: CLIENT_ERROR_CODES.NETWORK_ERROR, details: error.message };
}
