import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetCreate } from 'pulpe-shared';
import {
  assertFollowable,
  assertFundingAccount,
} from '@common/utils/side-accounts';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { AssetInvariants } from '../domain/asset.invariants';
import type { Asset } from '../domain/asset.entity';

@Injectable()
export class CreateAssetUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @InjectInfoLogger(CreateAssetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(dto: AssetCreate, user: AuthenticatedUser): Promise<Asset> {
    const context = { operation: 'asset.create', userId: user.id };
    AssetInvariants.validateValue(dto.direction, dto.value);
    assertFollowable(
      { ...dto, archivedAt: null, inPulpe: false },
      dto,
      context,
    );
    await assertFundingAccount(() => this.repo.findAll(), dto, context);
    const { fundedFromAssetId, ...fields } = dto;
    const asset = await this.repo.insertAsset({
      ...fields,
      funding: fundedFromAssetId
        ? { fromAssetId: fundedFromAssetId, amount: dto.value }
        : undefined,
    });

    this.logger.info(
      { assetId: asset.id, userId: user.id, operation: 'asset.create' },
      'Asset created',
    );
    return asset;
  }
}
