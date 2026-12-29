import type { Asset, NetWorth as NetWorthApi } from 'pulpe-shared';
import type { NetWorth, NetWorthAsset } from '../../domain/asset.entity';

/**
 * Installed apps (iOS 1.14.x, Android) show `latestValue`: it carries the
 * up-to-date value, and `suggestion` stays for them, always null.
 */
export function toAssetApi({ value, ...asset }: NetWorthAsset): Asset {
  return {
    ...asset,
    holdingAccountId: asset.holdingAccountId ?? null,
    latestValue: value,
    suggestion: null,
  };
}

export function toNetWorthApi(netWorth: NetWorth): NetWorthApi {
  return { ...netWorth, assets: netWorth.assets.map(toAssetApi) };
}
