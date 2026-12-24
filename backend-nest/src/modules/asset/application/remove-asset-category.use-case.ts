import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';

@Injectable()
export class RemoveAssetCategoryUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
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
