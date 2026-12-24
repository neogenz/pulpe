import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';

// A transfer moves no budget figure: no recalculation.
@Injectable()
export class RemoveAssetTransferUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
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
