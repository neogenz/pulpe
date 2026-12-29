import type { z } from 'zod';
import type { ErrorDefinition } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { LoggingContext } from '@common/exceptions/query-failed';

/**
 * Checks what an RPC takes or returns against its contract. A mismatch is a bug
 * on our side: the client gets `definition`, the logs get the exact issues.
 */
export function parseRpcPayload<Schema extends z.ZodType>(
  schema: Schema,
  payload: unknown,
  definition: ErrorDefinition,
  loggingContext: LoggingContext,
  details?: Record<string, unknown>,
): z.infer<Schema> {
  const { success, data, error } = schema.safeParse(payload);
  if (success) return data;
  throw new BusinessException(
    definition,
    details,
    { ...loggingContext, validationErrors: error.issues },
    { cause: error },
  );
}
