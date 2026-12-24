import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import {
  RecalculateBudgetBalancesUseCase,
  type PrecomputedBudgetRecalculation,
} from '@modules/budget/application/recalculate-budget-balances.use-case';

@Injectable()
export class RemoveAssetUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    @Inject(RecalculateBudgetBalancesUseCase)
    private readonly budgetRecalculation: PrecomputedBudgetRecalculation,
    @InjectPinoLogger(RemoveAssetUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<void> {
    // A separated account hands its movements back to the budget when it goes:
    // the months holding them are read now, while the link still exists, and
    // computed before the delete so a failure there leaves nothing half done.
    const assets = await this.repo.findAll();
    const stored = assets.find((asset) => asset.id === id);
    const movements = stored?.separatedFromBudget
      ? await this.repo.findMovementBudgets(id)
      : [];
    const budgetIds = [...new Set(movements.map(({ budgetId }) => budgetId))];
    const endingBalances = await this.budgetRecalculation.computeEndingBalances(
      budgetIds,
      assets.map((asset) =>
        asset.id === id ? { ...asset, separatedFromBudget: false } : asset,
      ),
    );

    await this.repo.delete(id);
    try {
      // shortcut: the account is deleted before the months are written, without a transaction, so a retried delete gets 404 and past balances stay wrong; upgrade if wrong past balances show up.
      await this.budgetRecalculation.persistEndingBalances(endingBalances);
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
