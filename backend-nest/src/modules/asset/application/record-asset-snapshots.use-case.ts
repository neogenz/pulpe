import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetSnapshotsCreate } from 'pulpe-shared';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import { AssetInvariants, requireAsset } from '../domain/asset.invariants';

@Injectable()
export class RecordAssetSnapshotsUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    @InjectPinoLogger(RecordAssetSnapshotsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Returns the `recorded_at` shared by every snapshot of the batch. */
  async execute(
    dto: AssetSnapshotsCreate,
    user: AuthenticatedUser,
  ): Promise<string> {
    const assetsById = new Map(
      (await this.repo.findAll()).map((asset) => [asset.id, asset]),
    );
    for (const { assetId, value } of dto.items) {
      const asset = requireAsset(
        assetsById.get(assetId),
        assetId,
        'recordAssetSnapshots',
      );
      AssetInvariants.validateValue(asset.direction, value);
    }

    const recordedAt = await this.repo.insertSnapshots(dto.items);

    this.logger.info(
      {
        count: dto.items.length,
        userId: user.id,
        operation: 'asset.recordSnapshots',
      },
      'Asset snapshots recorded',
    );
    return recordedAt;
  }
}
