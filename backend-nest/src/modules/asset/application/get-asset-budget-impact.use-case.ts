import { Injectable } from '@nestjs/common';
import { type AssetBudgetImpact } from 'pulpe-shared';
import { currentBudgetPeriod } from '@common/utils/business-calendar-date';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import { requireAsset } from '../domain/asset.invariants';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';

@Injectable()
export class GetAssetBudgetImpactUseCase {
  constructor(
    private readonly repo: SupabaseAssetRepository,
    private readonly preview: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(GetAssetBudgetImpactUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /**
   * What saving `separatedFromBudget` on the asset would move, computed before
   * any write. Deleting a separated asset is asked with `false`: its movements
   * then lose their account and return to the budget.
   */
  async execute(
    id: string,
    separatedFromBudget: boolean,
    user: AuthenticatedUser,
  ): Promise<AssetBudgetImpact> {
    const assets = await this.repo.findAll();
    const asset = requireAsset(
      assets.find((candidate) => candidate.id === id),
      id,
      'assetBudgetImpact.get',
    );

    const currentMonth = currentBudgetPeriod(user.payDayOfMonth);
    const empty = {
      movementCount: 0,
      firstMonth: null,
      lastMonth: null,
      currentMonth,
      available: null,
    };
    if (asset.separatedFromBudget === separatedFromBudget) return empty;

    const movements = await this.repo.findMovementBudgets(id);
    if (movements.length === 0) return empty;

    const rank = ({ month, year }: { month: number; year: number }) =>
      year * 12 + month;
    const periods = movements
      .map(({ month, year }) => ({ month, year }))
      .sort((a, b) => rank(a) - rank(b));

    const available = await this.preview.previewAvailable({
      ...currentMonth,
      budgetIds: [...new Set(movements.map((movement) => movement.budgetId))],
      sideAccounts: assets.map((candidate) =>
        candidate.id === id ? { ...candidate, separatedFromBudget } : candidate,
      ),
    });

    this.logger.info(
      { assetId: id, userId: user.id, operation: 'assetBudgetImpact.get' },
      'Asset budget impact computed',
    );
    return {
      movementCount: movements.length,
      firstMonth: periods[0],
      lastMonth: periods[periods.length - 1],
      currentMonth,
      available,
    };
  }
}
