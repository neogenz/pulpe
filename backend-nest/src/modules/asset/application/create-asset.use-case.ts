import { Inject, Injectable } from '@nestjs/common';
import {
  type AssetCreate,
  getBudgetPeriodForDate,
  offersBudgetFunding,
  parseIsoDateLocal,
} from 'pulpe-shared';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { formatBusinessCalendarDate } from '@common/utils/business-calendar-date';
import {
  assertFollowable,
  assertFundingAccount,
  assertHoldingAccount,
} from '@common/utils/side-accounts';
import { CacheService } from '@modules/cache/cache.service';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '@modules/user/domain/ports/user-repository.port';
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
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepositoryPort,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    private readonly cacheService: CacheService,
    @InjectPinoLogger(CreateAssetUseCase.name)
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
    let accounts: Promise<Asset[]> | undefined;
    const loadAccounts = () => (accounts ??= this.repo.findAll());
    await assertFundingAccount(loadAccounts, dto, context);
    await assertHoldingAccount(
      loadAccounts,
      {
        holdingAccountId: dto.holdingAccountId,
        currency: dto.currency,
        direction: dto.direction,
        separatedFromBudget: dto.separatedFromBudget,
      },
      context,
    );
    const budgetId = await this.#fundingBudgetId(dto, user, context);

    const { fundedFromAssetId, fundedFromBudget: _, ...fields } = dto;
    const asset = await this.repo.insertAsset({
      ...fields,
      funding: fundedFromAssetId
        ? { fromAssetId: fundedFromAssetId, budgetId }
        : undefined,
    });
    if (budgetId) await this.#refreshBudget(budgetId, asset.id, user);

    this.logger.info(
      { assetId: asset.id, userId: user.id, operation: 'asset.create' },
      'Asset created',
    );
    return asset;
  }

  /**
   * « Cet argent compte-t-il déjà dans ton budget ? » must be answered exactly
   * when the apps ask it; « Oui » notes its Dépense in the current budget.
   */
  async #fundingBudgetId(
    dto: AssetCreate,
    user: AuthenticatedUser,
    context: Record<string, unknown>,
  ): Promise<string | undefined> {
    if (
      dto.fundedFromAssetId === undefined &&
      dto.fundedFromBudget === undefined
    ) {
      return undefined;
    }
    const { currency: baseCurrency } = await this.userRepo.findSettings();
    const asked = offersBudgetFunding({
      fundedFromAssetId: dto.fundedFromAssetId,
      currency: dto.currency,
      baseCurrency,
    });
    if (asked !== (dto.fundedFromBudget !== undefined)) {
      throw this.#refused(
        asked
          ? 'say whether this money already counts in the budget'
          : 'budget funding needs a source account in the budget currency',
        context,
      );
    }
    if (!dto.fundedFromBudget) return undefined;

    const { month, year } = getBudgetPeriodForDate(
      parseIsoDateLocal(formatBusinessCalendarDate()),
      user.payDayOfMonth,
    );
    const budgetId = await this.repo.findBudgetId(month, year);
    if (!budgetId) {
      throw new BusinessException(
        ERROR_DEFINITIONS.ASSET_FUNDING_NEEDS_BUDGET,
        undefined,
        context,
      );
    }
    return budgetId;
  }

  /**
   * The Dépense is committed with the account: a failed recalculation leaves
   * it written, and the next one fixes the month. It is logged, not answered as
   * a failure, because asset creation has no idempotency id and a retry would
   * create the account and its Dépense twice. The cache is cleared either way,
   * so the month never hides the line for 30 s.
   */
  async #refreshBudget(
    budgetId: string,
    assetId: string,
    user: AuthenticatedUser,
  ): Promise<void> {
    try {
      await this.budgetRecalculation.recalculate(budgetId);
    } catch (err) {
      this.logger.warn(
        {
          operation: 'asset.create.recalcAfterBudgetFunding',
          severity: 'critical',
          partialFailure: true,
          assetId,
          budgetId,
          userId: user.id,
          err,
        },
        'Asset created, budget not recalculated',
      );
    } finally {
      await this.cacheService.invalidateForUser(user.id);
    }
  }

  #refused(rule: string, context: Record<string, unknown>): BusinessException {
    return new BusinessException(
      ERROR_DEFINITIONS.BUSINESS_RULE_VIOLATION,
      { rule },
      context,
    );
  }
}
