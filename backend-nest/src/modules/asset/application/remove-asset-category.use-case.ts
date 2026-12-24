import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';

@Injectable()
export class RemoveAssetCategoryUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    @InjectPinoLogger(RemoveAssetCategoryUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    await this.repo.deleteCategory(id);

    this.logger.info(
      {
        assetCategoryId: id,
        userId: user.id,
        operation: 'assetCategory.remove',
      },
      'Asset category deleted',
    );
  }
}
