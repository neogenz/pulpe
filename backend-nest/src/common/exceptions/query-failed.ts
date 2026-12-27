import type { ErrorDefinition } from '@common/constants/error-definitions';
import { BusinessException } from './business.exception';

export interface LoggingContext extends Record<string, unknown> {
  operation: string;
}

/**
 * A query the database refused, or an insert or RPC that came back without its
 * row (`error` is then null). Only `details` reach the client.
 */
export const queryFailed = (
  definition: ErrorDefinition,
  error: unknown,
  loggingContext: LoggingContext,
  details?: Record<string, unknown>,
): BusinessException =>
  new BusinessException(definition, details, loggingContext, { cause: error });
