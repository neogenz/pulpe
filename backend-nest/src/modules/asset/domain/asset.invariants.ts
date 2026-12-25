import type { AssetDirection } from 'pulpe-shared';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { Asset } from './asset.entity';

/** The asset looked up under this id, or the 404 the apps read. */
export function requireAsset<T extends Asset>(
  asset: T | undefined,
  id: string,
  operation: string,
): T {
  if (!asset) {
    throw new BusinessException(
      ERROR_DEFINITIONS.ASSET_NOT_FOUND,
      { id },
      { operation, entityId: id },
    );
  }
  return asset;
}

export class AssetInvariants {
  /**
   * A debt is valued by what remains due, so it is never negative. An `own`
   * asset may be negative: an overdrawn account counts on the debts side.
   */
  static validateValue(direction: AssetDirection, value: number): void {
    if (direction === 'owe' && value < 0) {
      throw new BusinessException(ERROR_DEFINITIONS.ASSET_VALUE_INVALID, {
        reason: 'the amount remaining due cannot be negative',
      });
    }
  }

  /** A transfer is noted once done: its instant is never in the future (CA10). */
  static validateTransferredAt(transferredAt: string | null | undefined): void {
    if (transferredAt && Date.parse(transferredAt) > Date.now()) {
      throw new BusinessException(ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION, {
        rule: 'a transfer cannot be dated in the future',
      });
    }
  }
}
