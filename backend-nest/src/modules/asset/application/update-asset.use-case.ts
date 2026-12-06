import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AssetUpdate } from 'pulpe-shared';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  BUDGET_PRECOMPUTED_RECALCULATION_PORT,
  type PrecomputedBudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import { CacheService } from '@modules/cache/cache.service';
import {
  assertFollowable,
  assertHoldingAccount,
  type NamedSideAccount,
} from '@common/utils/side-accounts';
import type { Asset } from '../domain/asset.entity';

function changesMonthDetails(dto: AssetUpdate, stored?: Asset): boolean {
  return (
    dto.separatedFromBudget !== undefined ||
    (dto.name !== undefined && !!stored?.separatedFromBudget)
  );
}

@Injectable()
export class UpdateAssetUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    private readonly cacheService: CacheService,
    @Inject(BUDGET_PRECOMPUTED_RECALCULATION_PORT)
    private readonly budgetRecalculation: PrecomputedBudgetRecalculationPort,
    @InjectInfoLogger(UpdateAssetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: AssetUpdate,
    user: AuthenticatedUser,
  ): Promise<Asset> {
    const { archived, ...fields } = dto;
    const read =
      dto.inPulpe === true ||
      dto.separatedFromBudget !== undefined ||
      dto.name !== undefined ||
      dto.holdingAccountId !== undefined
        ? await this.#read(id, user)
        : null;
    if (read) {
      const { stored, assets } = read;
      const context = {
        operation: 'asset.update',
        userId: user.id,
        entityId: id,
      };
      assertFollowable(stored, dto, context);
      // The link changes no total: no recalculation nor cache clear for it.
      await assertHoldingAccount(
        async () => assets,
        {
          holdingAccountId: dto.holdingAccountId,
          accountId: id,
          currency: stored.currency,
          selectedId: stored.holdingAccountId,
          direction: stored.direction,
          separatedFromBudget:
            dto.separatedFromBudget ?? stored.separatedFromBudget,
        },
        context,
      );
    }
    const sideChange = read && (await this.#sideChange(read, dto, user));
    // Computed before any write: a failure here leaves nothing half done.
    const endingBalances = sideChange
      ? await this.budgetRecalculation.computeEndingBalances(
          sideChange.budgetIds,
          sideChange.sideAccounts,
        )
      : [];
    const asset = await this.repo.update(id, {
      ...fields,
      ...(archived !== undefined && {
        archivedAt: archived ? new Date().toISOString() : null,
      }),
    });

    // The month details are cached 30 s, split by the account's side and
    // titled with the name of a separated account.
    if (changesMonthDetails(dto, read?.stored)) {
      await this.cacheService.invalidateForUser(user.id);
    }

    if (endingBalances.length > 0) {
      try {
        // shortcut: the account is saved before the months are written, without a transaction, so a retry does not repair a failed write (the side already matches, a retried delete gets 404); upgrade if wrong past balances show up.
        await this.budgetRecalculation.persistEndingBalances(endingBalances);
      } catch (cause) {
        throw new BusinessException(
          ERROR_DEFINITIONS.ASSET_UPDATE_FAILED,
          { entity: 'asset' },
          {
            operation: 'asset.update.recalcAfterSideChange',
            severity: 'critical',
            partialFailure: true,
            assetId: id,
            affectedBudgetIds: endingBalances.map(({ budgetId }) => budgetId),
            userId: user.id,
          },
          { cause },
        );
      }
    }

    this.logger.info(
      { assetId: id, userId: user.id, operation: 'asset.update' },
      'Asset updated',
    );
    return asset;
  }

  /** Every account of the caller and the one being updated, before any write. */
  async #read(
    id: string,
    user: AuthenticatedUser,
  ): Promise<{ assets: Asset[]; stored: Asset }> {
    const assets = await this.repo.findAll();
    const stored = assets.find((asset) => asset.id === id);
    if (!stored) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_NOT_FOUND,
        { id },
        { operation: 'asset.update', userId: user.id, entityId: id },
      );
    }
    return { assets, stored };
  }

  /**
   * When the patch really moves the account to the other side: the budgets
   * holding a movement of it and the accounts as they will be, read before the
   * write; `null` otherwise.
   */
  async #sideChange(
    { assets, stored }: { assets: Asset[]; stored: Asset },
    dto: AssetUpdate,
    user: AuthenticatedUser,
  ): Promise<{
    budgetIds: string[];
    sideAccounts: NamedSideAccount[];
  } | null> {
    const id = stored.id;
    if (
      dto.separatedFromBudget === undefined ||
      stored.separatedFromBudget === dto.separatedFromBudget
    ) {
      return null;
    }

    if (stored.archivedAt !== null && dto.archived !== false) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
        { rule: 'an archived account cannot change side' },
        { operation: 'asset.update', userId: user.id, entityId: id },
      );
    }

    const movements = await this.repo.findMovementBudgets(id);
    return {
      budgetIds: [...new Set(movements.map(({ budgetId }) => budgetId))],
      sideAccounts: assets.map((asset) =>
        asset.id === id
          ? { ...asset, separatedFromBudget: dto.separatedFromBudget! }
          : asset,
      ),
    };
  }
}
