import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetCategoryCreate } from 'pulpe-shared';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { AssetCategory } from '../domain/asset.entity';

@Injectable()
export class CreateAssetCategoryUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    @InjectPinoLogger(CreateAssetCategoryUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: AssetCategoryCreate,
    user: AuthenticatedUser,
  ): Promise<AssetCategory> {
    const category = await this.repo.insertCategory(dto.name);

    this.logger.info(
      {
        assetCategoryId: category.id,
        userId: user.id,
        operation: 'assetCategory.create',
      },
      'Asset category created',
    );
    return category;
  }
}
