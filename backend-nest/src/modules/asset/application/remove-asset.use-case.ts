import { Inject, Injectable } from '@nestjs/common';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import { CacheService } from '@modules/cache/cache.service';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';

@Injectable()
export class RemoveAssetUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    private readonly cacheService: CacheService,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @InjectInfoLogger(RemoveAssetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    // A separated account hands its movements back to the budget when it goes:
    // the months holding them are read now, while the link still exists.
    const stored = (await this.repo.findAll()).find((asset) => asset.id === id);
    const movements = stored?.separatedFromBudget
      ? await this.repo.findMovementBudgets(id)
      : [];
    const budgetIds = [...new Set(movements.map(({ budgetId }) => budgetId))];

    await this.repo.delete(id);
    // The delete unlinks its prévisions (`ON DELETE SET NULL`): cached budget
    // details would still carry the asset id.
    await this.cacheService.invalidateForUser(user.id);

    try {
      await Promise.all(
        budgetIds.map((budgetId) =>
          this.budgetRecalculation.recalculate(budgetId),
        ),
      );
    } catch (cause) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_DELETE_FAILED,
        { entity: 'asset' },
        {
          operation: 'asset.remove.recalcAfterDelete',
          severity: 'critical',
          partialFailure: true,
          assetId: id,
          affectedBudgetIds: budgetIds,
          userId: user.id,
        },
        { cause },
      );
    }

    this.logger.info(
      { assetId: id, userId: user.id, operation: 'asset.remove' },
      'Asset deleted',
    );
  }
}
