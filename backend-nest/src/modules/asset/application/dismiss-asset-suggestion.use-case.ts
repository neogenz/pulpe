import { Injectable } from '@nestjs/common';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { Asset } from '../domain/asset.entity';
import { requireAsset } from '../domain/asset.invariants';

/**
 * Transitional route for the installed apps (iOS 1.14.x, Android) that still
 * show « Écarter »: the value follows what is checked, so there is nothing to
 * dismiss. It writes nothing and returns the asset. Remove it once no
 * installed version calls it.
 */
@Injectable()
export class DismissAssetSuggestionUseCase {
  constructor(private readonly repo: SupabaseAssetRepository) {}

  async execute(id: string): Promise<Asset> {
    const assets = await this.repo.findAll();
    return requireAsset(
      assets.find((asset) => asset.id === id),
      id,
      'dismissAssetSuggestion',
    );
  }
}
