import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type BudgetLineUpdate } from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import { assetIdPatchForKind } from '@common/utils/asset-link';
import { savingsGoalIdPatchForKind } from '@common/utils/savings-goal-link';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '@modules/user/domain/ports/user-repository.port';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  BUDGET_LINE_REPOSITORY,
  type BudgetLineRepositoryPort,
} from '../domain/ports/budget-line-repository.port';
import { BudgetLineInvariants } from '../domain/budget-line.invariants';
import type {
  BudgetLine,
  BudgetLineUpdatePatch,
} from '../domain/budget-line.entity';

/**
 * Absent keys keep the asset and the account (CA26). A kind change without a
 * new asset clears it; the account has no direction rule and stays.
 */
function linkPatch(
  dto: BudgetLineUpdate,
  lineKind: BudgetLine['kind'],
): BudgetLineUpdatePatch {
  const patch: BudgetLineUpdatePatch = {};
  const ruledAssetId = assetIdPatchForKind(dto.kind, lineKind, dto.assetId);
  if (ruledAssetId !== undefined) patch.assetId = ruledAssetId;
  if (dto.accountId !== undefined) patch.accountId = dto.accountId;
  return patch;
}

@Injectable()
export class UpdateBudgetLineUseCase {
  constructor(
    @Inject(BUDGET_LINE_REPOSITORY)
    private readonly repo: BudgetLineRepositoryPort,
    private readonly cacheService: CacheService,
    private readonly currencyService: CurrencyService,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepositoryPort,
    @InjectPinoLogger(UpdateBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: BudgetLineUpdate,
    user: AuthenticatedUser,
  ): Promise<BudgetLine> {
    BudgetLineInvariants.validateUpdate(dto);

    const withRate = await this.currencyService.overrideExchangeRate(dto);
    const current = await this.repo.findById(id);
    await assertAccountChoice(
      () => this.userRepo.findSideAccounts(),
      withRate.accountId,
      current.accountId,
      { operation: 'budgetLine.update', userId: user.id, entityId: id },
    );
    const currentKind =
      withRate.kind === undefined && typeof withRate.savingsGoalId === 'string'
        ? current.kind
        : undefined;
    const patch = this.buildPatch(withRate, current.kind, currentKind);
    const merged = { ...current, ...patch };
    BudgetLineInvariants.validateMergedUpdate(merged);
    await assertCounterpartChoice(
      () => this.userRepo.findSideAccounts(),
      {
        kind: merged.kind,
        accountId: merged.accountId ?? null,
        assetId: merged.assetId ?? null,
      },
      current,
      { operation: 'budgetLine.update', userId: user.id, entityId: id },
    );

    const entity = await this.repo.update(id, patch);

    // Cache invalidation BEFORE recalc — if recalc fails, the stale cached
    // list won't be locked in as authoritative against the just-mutated row.
    await this.cacheService.invalidateForUser(user.id);
    await this.budgetRecalculation.recalculate(entity.budgetId);

    this.logger.info(
      { budgetLineId: id, userId: user.id, operation: 'budgetLine.update' },
      'Budget line updated',
    );

    return entity;
  }

  private buildPatch(
    dto: BudgetLineUpdate,
    lineKind: BudgetLine['kind'],
    currentKind?: BudgetLine['kind'],
  ): BudgetLineUpdatePatch {
    const patch: BudgetLineUpdatePatch = linkPatch(dto, lineKind);
    if (dto.name !== undefined) patch.name = dto.name;
    if (dto.amount !== undefined) patch.amount = dto.amount;
    if (dto.originalAmount !== undefined)
      patch.originalAmount = dto.originalAmount;
    if (dto.originalCurrency !== undefined) {
      patch.originalCurrency = dto.originalCurrency;
    }
    if (dto.targetCurrency !== undefined) {
      patch.targetCurrency = dto.targetCurrency;
    }
    if (dto.exchangeRate !== undefined) patch.exchangeRate = dto.exchangeRate;
    if (dto.kind !== undefined) patch.kind = dto.kind;
    if (dto.recurrence !== undefined) patch.recurrence = dto.recurrence;
    if (dto.templateLineId !== undefined) {
      patch.templateLineId = dto.templateLineId;
    }
    // CA11: kind moved off 'saving' clears the link, even when savingsGoalId
    // isn't in the patch (savingsGoalIdPatchForKind returns null in that case).
    const ruledSavingsGoalId = savingsGoalIdPatchForKind(
      dto.kind ?? currentKind,
      dto.savingsGoalId,
    );
    if (ruledSavingsGoalId !== undefined) {
      patch.savingsGoalId = ruledSavingsGoalId;
    }
    if (dto.tagIds !== undefined) patch.tagIds = dto.tagIds;
    if (dto.isManuallyAdjusted !== undefined) {
      patch.isManuallyAdjusted = dto.isManuallyAdjusted;
    }
    // `checkedAt` n'entre pas par ici : le schéma de mise à jour ne l'accepte
    // plus. Pointer passe par `toggle-check`, qui refuse de pointer un retrait
    // planifié.
    return patch;
  }
}
