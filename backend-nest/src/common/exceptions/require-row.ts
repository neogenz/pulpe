import type { ErrorDefinition } from '@common/constants/error-definitions';
import { BusinessException } from './business.exception';
import { queryFailed } from './query-failed';

/** The row of a `.maybeSingle()` read; a refused query and a missing row are two errors. */
export function requireRow<T>(
  { data, error }: { data: T | null; error: unknown },
  id: string,
  on: { failed: ErrorDefinition; missing: ErrorDefinition; operation: string },
): T {
  const context = { operation: on.operation, entityId: id };
  if (error) throw queryFailed(on.failed, error, context);
  if (!data) throw new BusinessException(on.missing, { id }, context);
  return data;
}
