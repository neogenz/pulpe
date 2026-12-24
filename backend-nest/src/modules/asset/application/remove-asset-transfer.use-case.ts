import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';

// A transfer moves no budget figure: no cached budget to invalidate.
@Injectable()
export class RemoveAssetTransferUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @InjectPinoLogger(RemoveAssetTransferUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    await this.repo.deleteTransfer(id);

    this.logger.info(
      { operation: 'assetTransfer.remove', userId: user.id, entityId: id },
      'Asset transfer deleted',
    );
  }
}
