import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetCategoryUpdate } from 'pulpe-shared';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { AssetCategory } from '../domain/asset.entity';

@Injectable()
export class UpdateAssetCategoryUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    @InjectPinoLogger(UpdateAssetCategoryUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: AssetCategoryUpdate,
    user: AuthenticatedUser,
  ): Promise<AssetCategory> {
    const category = await this.repo.updateCategory(id, dto.name);

    this.logger.info(
      {
        assetCategoryId: id,
        userId: user.id,
        operation: 'assetCategory.update',
      },
      'Asset category renamed',
    );
    return category;
  }
}
