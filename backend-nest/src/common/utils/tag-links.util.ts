import {
  ERROR_DEFINITIONS,
  type ErrorDefinition,
} from '@common/constants/error-definitions';
import { queryFailed } from '@common/exceptions/query-failed';
import { throwIfLineWriteRefused } from '@common/utils/line-link';

interface LinkTagsParams {
  entityId: string;
  operation: string;
  fallbackErrorDef: ErrorDefinition;
}

interface AtomicTaggedUpdateParams extends LinkTagsParams {
  /** Named to the client when a concurrent write wins. */
  resource: string;
  parentNotFoundMessage: string;
  notFoundErrorDef: ErrorDefinition;
  duplicateErrorDef?: ErrorDefinition;
}

interface TagWriteError {
  code?: string;
  message?: string;
}

/** The tag does not exist, or belongs to someone else. */
const isTagRefused = (error: TagWriteError): boolean =>
  error.code === '23503' || error.code === '42501';

export async function linkTags(
  insert: PromiseLike<{ error: TagWriteError | null }>,
  { entityId, operation, fallbackErrorDef }: LinkTagsParams,
): Promise<void> {
  const { error } = await insert;

  if (!error) return;
  const context = { operation, entityId };
  throw isTagRefused(error)
    ? queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, context)
    : queryFailed(fallbackErrorDef, error, context, { id: entityId });
}

export async function updateTaggedEntity<Row>(
  rpc: PromiseLike<{ data: Row | null; error: TagWriteError | null }>,
  params: AtomicTaggedUpdateParams,
): Promise<Row> {
  const { data, error } = await rpc;

  if (!error && data) return data;

  const context = { operation: params.operation, entityId: params.entityId };
  const details = { id: params.entityId };
  const isParentNotFound =
    !error ||
    error.code === 'PGRST116' ||
    (error.code === 'P0001' &&
      error.message?.includes(params.parentNotFoundMessage));

  if (isParentNotFound) {
    throw queryFailed(params.notFoundErrorDef, error, context, details);
  }
  if (isTagRefused(error)) {
    throw queryFailed(ERROR_DEFINITIONS.TAG_NOT_FOUND, error, context);
  }
  throwIfLineWriteRefused(
    error,
    params.resource,
    context,
    params.duplicateErrorDef && {
      definition: params.duplicateErrorDef,
      id: params.entityId,
    },
  );
  throw queryFailed(params.fallbackErrorDef, error, context, details);
}
