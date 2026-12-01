import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetUpdate } from 'pulpe-shared';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { CacheService } from '@modules/cache/cache.service';
import type { Asset } from '../domain/asset.entity';

@Injectable()
export class UpdateAssetUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    private readonly cacheService: CacheService,
    @InjectInfoLogger(UpdateAssetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: AssetUpdate,
    user: AuthenticatedUser,
  ): Promise<Asset> {
    const { archived, ...fields } = dto;
    const asset = await this.repo.update(id, {
      ...fields,
      ...(archived !== undefined && {
        archivedAt: archived ? new Date().toISOString() : null,
      }),
    });

    // The month details are cached 30 s and split by the account's side.
    if (dto.separatedFromBudget !== undefined) {
      await this.cacheService.invalidateForUser(user.id);
    }

    this.logger.info(
      { assetId: id, userId: user.id, operation: 'asset.update' },
      'Asset updated',
    );
    return asset;
  }
}
