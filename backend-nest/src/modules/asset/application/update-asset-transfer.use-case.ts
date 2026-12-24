import { Inject, Injectable } from '@nestjs/common';
import type { AssetTransferUpdate } from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { assertTransferAccounts } from '@common/utils/side-accounts';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { AssetInvariants } from '../domain/asset.invariants';
import type { AssetTransfer } from '../domain/asset.entity';

// A transfer moves no budget figure: no cached budget to invalidate.
@Injectable()
export class UpdateAssetTransferUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @InjectPinoLogger(UpdateAssetTransferUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: AssetTransferUpdate,
    user: AuthenticatedUser,
  ): Promise<AssetTransfer> {
    const context = {
      operation: 'assetTransfer.update',
      userId: user.id,
      entityId: id,
    };
    const stored = await this.repo.findTransfer(id);
    if (!stored) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_NOT_FOUND,
        { id },
        context,
      );
    }
    // A creation line is the money that opened its account (CA14).
    if (
      stored.isCreation &&
      (dto.fromAssetId !== undefined ||
        dto.toAssetId !== undefined ||
        dto.transferredAt !== undefined)
    ) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
        { rule: 'only the amount of a creation line can change' },
        context,
      );
    }
    AssetInvariants.validateTransferredAt(dto.transferredAt);
    await assertTransferAccounts(
      () => this.repo.findAll(),
      {
        from: dto.fromAssetId ?? stored.fromAssetId,
        to: dto.toAssetId ?? stored.toAssetId,
        stored: { from: stored.fromAssetId, to: stored.toAssetId },
      },
      context,
    );
    const transfer = await this.repo.updateTransfer(id, dto);

    this.logger.info(context, 'Asset transfer updated');
    return transfer;
  }
}
