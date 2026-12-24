import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';

/**
 * The shared schemas measure a name before they trim it, so a name made of
 * spaces comes out as an empty string. An absent name (a patch) passes.
 */
export function assertNameNotBlank(name: string | undefined): void {
  if (name === undefined || name.trim().length > 0) return;
  throw new BusinessException(ERROR_DEFINITIONS.REQUIRED_DATA_MISSING, {
    fields: ['name'],
  });
}
