import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { PinoLogger, InjectPinoLogger } from 'nestjs-pino';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import { resolveHttpLoggingDecision } from '@config/environment';
import {
  sanitizeLogTechnicalValue,
  sanitizeLogValue,
  sanitizeStackFrames,
  toLogPath,
} from '@common/utils/log-anonymization';

const MAX_LOGGED_CAUSES = 5;

interface RequestContext {
  readonly requestId?: string;
  readonly userId?: string;
  readonly userAgent?: string;
  readonly ip?: string;
}

interface PublicError {
  readonly status: number;
  readonly message: string;
  readonly error: string;
  readonly code: string;
  readonly details?: Record<string, unknown>;
}

/** Every exception leaves the API in one shape and is logged here, once (ADR-0005). */
@Injectable()
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(GlobalExceptionFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const context = toRequestContext(request);
    const error = toPublicError(exception);

    this.#log(exception, error, request, context);

    const { requestId, userId } = context;
    const stack =
      isDevelopment() && exception instanceof Error && exception.stack;
    http
      .getResponse<Response>()
      .status(error.status)
      .json({
        success: false,
        statusCode: error.status,
        timestamp: new Date().toISOString(),
        path: toLogPath(request.url) ?? '',
        method: request.method,
        message: error.message,
        error: error.error,
        code: error.code,
        context: isDevelopment() ? context : { requestId, userId },
        ...(error.details && { details: error.details }),
        ...(stack && { stack }),
      });
  }

  #log(
    exception: unknown,
    error: PublicError,
    request: Request,
    context: RequestContext,
  ): void {
    const isNotFound = error.status === 404;
    const isServerError = error.status >= 500;
    const isDetailed = isDetailedHttpLogging();
    const path = toLogPath(request.url);
    const business = exception instanceof BusinessException ? exception : null;

    const logContext = sanitizeLogValue({
      // First, so that no context can overwrite the fields below.
      ...business?.loggingContext,
      causeChain:
        business && !isNotFound ? toCauseChain(business.cause) : undefined,
      requestId: context.requestId,
      userId: business?.loggingContext.userId ?? context.userId,
      method: request.method,
      url: path,
      statusCode: error.status,
      errorCode: error.code,
      errorType: sanitizeLogTechnicalValue(error.error) ?? 'Error',
      userAgent: isDevelopment() ? context.userAgent : undefined,
      ip: isDevelopment() ? context.ip : undefined,
      requestBody: isDetailed ? sanitizeLogValue(request.body) : undefined,
      requestQuery: isDetailed ? sanitizeLogValue(request.query) : undefined,
      stackFrames:
        exception instanceof Error && !isNotFound
          ? sanitizeStackFrames(exception.stack)
          : undefined,
      alertEligible: isServerError && /^\/api\/v1(\/|$)/i.test(path ?? ''),
    });

    if (isServerError) {
      this.logger.error(logContext, 'SERVER ERROR');
    } else if (isNotFound) {
      this.logger.info(logContext, 'CLIENT ERROR');
    } else {
      this.logger.warn(logContext, 'CLIENT ERROR');
    }
  }
}

function toRequestContext(request: Request): RequestContext {
  const headers = request.headers ?? {};
  return {
    requestId: firstHeaderValue(headers['x-request-id']),
    userId: (request as Request & { user?: { id: string } }).user?.id,
    userAgent: firstHeaderValue(headers['user-agent']),
    ip: request.ip || request.connection?.remoteAddress,
  };
}

function firstHeaderValue(
  value: string | string[] | undefined,
): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

function toPublicError(exception: unknown): PublicError {
  if (exception instanceof BusinessException) {
    return {
      status: exception.getStatus(),
      message: exception.message,
      error: exception.name,
      code: exception.code,
      details: exception.details,
    };
  }
  if (exception instanceof ZodValidationException) {
    // nestjs-zod types it `unknown` to stay zod-version agnostic.
    const zodError = exception.getZodError();
    return {
      status: exception.getStatus(),
      message: ERROR_DEFINITIONS.VALIDATION_ZOD_FAILED.message(),
      error: 'ZodValidationException',
      code: ERROR_DEFINITIONS.VALIDATION_ZOD_FAILED.code,
      details:
        zodError instanceof ZodError ? { issues: zodError.issues } : undefined,
    };
  }
  if (exception instanceof HttpException) {
    const body = exception.getResponse() as { error?: string };
    return {
      status: exception.getStatus(),
      message: exception.message,
      error: body.error || exception.name,
      code: `HTTP_${exception.getStatus()}`,
    };
  }
  // The message of an unexpected error can hold a secret or a user's input: it
  // reaches neither the client nor the logs, which keep its type and frames.
  if (exception instanceof Error) {
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR.message(),
      error: exception.name || 'InternalServerErrorException',
      code: ERROR_DEFINITIONS.INTERNAL_SERVER_ERROR.code,
    };
  }
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: ERROR_DEFINITIONS.UNKNOWN_EXCEPTION.message(),
    error: 'UnknownException',
    code: ERROR_DEFINITIONS.UNKNOWN_EXCEPTION.code,
  };
}

function toCauseChain(first: unknown) {
  const chain: Record<string, unknown>[] = [];
  let next = first;
  while (next && chain.length < MAX_LOGGED_CAUSES) {
    const cause = next as Error & { code?: unknown; originalError?: unknown };
    chain.push({
      errorType: sanitizeLogTechnicalValue(cause.name) ?? 'UnknownError',
      // Not `code`: the log sanitizer masks that key, which holds OAuth codes elsewhere.
      causeCode: sanitizeLogTechnicalValue(cause.code),
      stackFrames: sanitizeStackFrames(cause.stack),
    });
    // auth-js keeps the real error of an AuthUnknownError in `originalError`.
    next = cause.cause ?? cause.originalError;
  }
  return chain;
}

function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}

function isDetailedHttpLogging(): boolean {
  return (
    resolveHttpLoggingDecision({
      NODE_ENV: process.env.NODE_ENV,
      DEBUG_HTTP_FULL: process.env.DEBUG_HTTP_FULL,
      RAILWAY_ENVIRONMENT_NAME: process.env.RAILWAY_ENVIRONMENT_NAME,
    }).mode === 'detailed'
  );
}
