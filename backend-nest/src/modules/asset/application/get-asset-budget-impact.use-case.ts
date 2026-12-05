import { Inject, Injectable } from '@nestjs/common';
import {
  type AssetBudgetImpact,
  getBudgetPeriodForDate,
  parseIsoDateLocal,
} from 'pulpe-shared';
import { formatBusinessCalendarDate } from '@common/utils/business-calendar-date';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import {
  BUDGET_AVAILABLE_PREVIEW_PORT,
  type BudgetAvailablePreviewPort,
} from '@modules/budget/domain/ports/budget-available-preview.port';
import {
  ASSET_REPOSITORY,
  type AssetRepositoryPort,
} from '../domain/ports/asset-repository.port';

@Injectable()
export class GetAssetBudgetImpactUseCase {
  constructor(
    @Inject(ASSET_REPOSITORY)
    private readonly repo: AssetRepositoryPort,
    @Inject(BUDGET_AVAILABLE_PREVIEW_PORT)
    private readonly preview: BudgetAvailablePreviewPort,
    @InjectInfoLogger(GetAssetBudgetImpactUseCase.name)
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
    const asset = assets.find((candidate) => candidate.id === id);
    if (!asset) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_NOT_FOUND,
        { id },
        { operation: 'assetBudgetImpact.get', userId: user.id, entityId: id },
      );
    }

    // The current budget, as `get-asset-history` reads it.
    const currentMonth = getBudgetPeriodForDate(
      parseIsoDateLocal(formatBusinessCalendarDate()),
      user.payDayOfMonth,
    );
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
      userId: user.id,
      ...currentMonth,
      payDayOfMonth: user.payDayOfMonth ?? 1,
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
