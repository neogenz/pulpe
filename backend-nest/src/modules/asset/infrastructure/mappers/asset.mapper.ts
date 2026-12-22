import { Injectable } from '@nestjs/common';
import type {
  Asset as AssetApi,
  AssetCategory as AssetCategoryApi,
  AssetCategoryRecord,
  AssetHistory as AssetHistoryApi,
  AssetRecord,
  NetWorth as NetWorthApi,
} from 'pulpe-shared';
import type {
  Asset,
  AssetCategory,
  AssetHistoryPage,
  NetWorth,
  NetWorthAsset,
  NetWorthCategory,
} from '../../domain/asset.entity';

@Injectable()
export class AssetMapper {
  toApi(entity: Asset): AssetRecord {
    return {
      id: entity.id,
      categoryId: entity.categoryId,
      name: entity.name,
      currency: entity.currency,
      direction: entity.direction,
      inPulpe: entity.inPulpe,
      archivedAt: entity.archivedAt,
      separatedFromBudget: entity.separatedFromBudget,
      holdingAccountId: entity.holdingAccountId ?? null,
    };
  }

  toCategoryApi(entity: AssetCategory): AssetCategoryRecord {
    return { id: entity.id, name: entity.name };
  }

  toNetWorthApi(netWorth: NetWorth): NetWorthApi {
    return {
      totals: netWorth.totals,
      categories: netWorth.categories.map((category) =>
        this.toNetWorthCategoryApi(category),
      ),
      assets: netWorth.assets.map((asset) => this.toNetWorthAssetApi(asset)),
      rates: netWorth.rates,
    };
  }

  toAssetHistoryApi(page: AssetHistoryPage): AssetHistoryApi {
    return {
      asset: this.toNetWorthAssetApi(page.asset),
      monthEndProjection: page.monthEndProjection,
      entries: page.entries,
      nextCursor: page.nextCursor,
    };
  }

  private toNetWorthCategoryApi(entity: NetWorthCategory): AssetCategoryApi {
    return { ...this.toCategoryApi(entity), total: entity.total };
  }

  private toNetWorthAssetApi(entity: NetWorthAsset): AssetApi {
    return {
      ...this.toApi(entity),
      // Installed apps (iOS 1.14.x, Android) show `latestValue`: it carries the
      // up-to-date value, and `suggestion` stays for them, always null.
      latestValue: entity.value,
      recordedValue: entity.recordedValue,
      latestRecordedAt: entity.latestRecordedAt,
      convertedValue: entity.convertedValue,
      suggestion: null,
    };
  }
}
