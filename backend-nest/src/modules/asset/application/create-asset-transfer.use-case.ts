import { Inject, Injectable } from '@nestjs/common';
import type { AssetTransferCreate } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { assertTransferAccounts } from '@common/utils/side-accounts';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { AssetInvariants } from '../domain/asset.invariants';
import type { AssetTransfer } from '../domain/asset.entity';

// A transfer moves no budget figure: no cached budget to invalidate.
@Injectable()
export class CreateAssetTransferUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @InjectPinoLogger(CreateAssetTransferUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: AssetTransferCreate,
    user: AuthenticatedUser,
  ): Promise<AssetTransfer> {
    const context = { operation: 'assetTransfer.create', userId: user.id };
    AssetInvariants.validateTransferredAt(dto.transferredAt);
    await assertTransferAccounts(
      () => this.repo.findAll(),
      { from: dto.fromAssetId, to: dto.toAssetId, stored: null },
      context,
    );
    const transfer = await this.repo.insertTransfer(dto);

    this.logger.info(
      { ...context, transferId: transfer.id },
      'Asset transfer created',
    );
    return transfer;
  }
}
