import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type TransactionUpdate } from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  SAVINGS_GOAL_WITHDRAWAL_POLICY,
  type SavingsGoalWithdrawalPolicyPort,
} from '@modules/savings-goal/domain/ports/savings-goal-withdrawal-policy.port';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepositoryPort,
} from '../domain/ports/transaction-repository.port';
import { assetIdPatchForKind } from '@common/utils/asset-link';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import {
  USER_REPOSITORY,
  type UserRepositoryPort,
} from '@modules/user/domain/ports/user-repository.port';
import { TransactionInvariants } from '../domain/transaction.invariants';
import type {
  Transaction,
  TransactionMutationContext,
  TransactionUpdatePatch,
} from '../domain/transaction.entity';

/** Absent keeps the account (CA26); an allocated movement stores none (CA4). */
function accountPatch(
  accountId: string | null | undefined,
  context: TransactionMutationContext | null,
): Pick<TransactionUpdatePatch, 'accountId'> {
  if (accountId === undefined || context?.budgetLineId) return {};
  return { accountId };
}

/**
 * PUL-396: absent keeps `assetId` (unless kind changed without an explicit
 * replacement); allocated movements and savings-goal withdrawals never carry
 * one (the withdrawal RPC payload schema is strict and rejects `asset_id`).
 */
function assetPatch(
  dto: Pick<TransactionUpdate, 'kind' | 'assetId'>,
  context: TransactionMutationContext | null,
): Pick<TransactionUpdatePatch, 'assetId'> {
  if (
    !context ||
    context.budgetLineId ||
    context.sourceSavingsGoalId ||
    context.sourceSavingsGoalName
  ) {
    return {};
  }
  const ruledAssetId = assetIdPatchForKind(dto.kind, context.kind, dto.assetId);
  return ruledAssetId !== undefined ? { assetId: ruledAssetId } : {};
}

@Injectable()
export class UpdateTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly repo: TransactionRepositoryPort,
    private readonly cacheService: CacheService,
    private readonly currencyService: CurrencyService,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @Inject(SAVINGS_GOAL_WITHDRAWAL_POLICY)
    private readonly withdrawalPolicy: SavingsGoalWithdrawalPolicyPort,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepositoryPort,
    @InjectPinoLogger(UpdateTransactionUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  /** An allocated movement follows its prévision's account: nothing to check. */
  async #assertAccountChoice(
    id: string,
    requested: string | null | undefined,
    context: TransactionMutationContext | null,
    userId: string,
  ): Promise<void> {
    if (!context || context.budgetLineId) return;
    await assertAccountChoice(
      () => this.userRepo.findSideAccounts(),
      requested,
      context.accountId,
      { operation: 'transaction.update', userId, entityId: id },
    );
  }

  async execute(
    id: string,
    dto: TransactionUpdate,
    user: AuthenticatedUser,
  ): Promise<Transaction> {
    TransactionInvariants.validateUpdate(dto);

    const context = await this.repo.findMutationContext(id);
    if (context?.sourceSavingsGoalId || context?.sourceSavingsGoalName) {
      TransactionInvariants.validateWithdrawalUpdate(dto);
    }

    await this.#assertKindKeepsForecast(dto, context, user.id);

    await this.#assertAccountChoice(id, dto.accountId, context, user.id);

    const withRate = await this.currencyService.overrideExchangeRate(dto);

    const patch: TransactionUpdatePatch = {
      ...accountPatch(withRate.accountId, context),
      ...assetPatch(withRate, context),
      ...(withRate.amount !== undefined && { amount: withRate.amount }),
      ...(withRate.name !== undefined && { name: withRate.name }),
      ...(withRate.kind !== undefined && { kind: withRate.kind }),
      ...(withRate.transactionDate !== undefined && {
        transactionDate: withRate.transactionDate,
      }),
      ...(withRate.tagIds !== undefined && { tagIds: withRate.tagIds }),
      ...(withRate.originalAmount !== undefined && {
        originalAmount: withRate.originalAmount,
      }),
      ...(withRate.originalCurrency !== undefined && {
        originalCurrency: withRate.originalCurrency,
      }),
      ...(withRate.targetCurrency !== undefined && {
        targetCurrency: withRate.targetCurrency,
      }),
      ...(withRate.exchangeRate !== undefined && {
        exchangeRate: withRate.exchangeRate,
      }),
    };

    if (
      context &&
      !context.budgetLineId &&
      !context.sourceSavingsGoalId &&
      !context.sourceSavingsGoalName
    ) {
      await assertCounterpartChoice(
        () => this.userRepo.findSideAccounts(),
        {
          kind: patch.kind ?? context.kind,
          accountId:
            patch.accountId !== undefined ? patch.accountId : context.accountId,
          assetId:
            patch.assetId !== undefined ? patch.assetId : context.assetId,
        },
        {
          kind: context.kind,
          accountId: context.accountId,
          assetId: context.assetId,
        },
        { operation: 'transaction.update', userId: user.id, entityId: id },
      );
    }

    const entity = await this.updateUnderPolicy(id, patch, context, user);

    // Cache invalidation BEFORE recalc — if recalc fails, the stale cached
    // list won't be locked in as authoritative against the just-mutated row.
    await this.cacheService.invalidateForUser(user.id);

    try {
      await this.budgetRecalculation.recalculate(entity.budgetId);
    } catch (cause) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_UPDATE_FAILED,
        { id },
        {
          operation: 'transaction.update.recalcAfterUpdate',
          severity: 'critical',
          partialFailure: true,
          transactionId: id,
          budgetId: entity.budgetId,
          userId: user.id,
        },
        { cause },
      );
    }

    this.logger.info(
      { transactionId: id, userId: user.id, operation: 'transaction.update' },
      'Transaction updated',
    );

    return entity;
  }

  /**
   * An allocated movement keeps its forecast's kind, as at creation. Only a
   * real change of kind pays for the lookup.
   */
  async #assertKindKeepsForecast(
    dto: TransactionUpdate,
    context: TransactionMutationContext | null,
    userId: string,
  ): Promise<void> {
    if (
      dto.kind === undefined ||
      !context?.budgetLineId ||
      dto.kind === context.kind
    ) {
      return;
    }
    const line = await this.repo.fetchBudgetLineForAllocation(
      context.budgetLineId,
    );
    // Unreadable forecast: refuse, as at creation, rather than skip the rule.
    if (!line) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_NOT_FOUND,
        { id: context.budgetLineId },
        {
          operation: 'transaction.update.assertKindKeepsForecast',
          userId,
          entityId: context.budgetLineId,
          entityType: 'budget_line',
        },
      );
    }
    TransactionInvariants.validateKindMatchesLine(line.kind, dto.kind);
  }

  /**
   * Éditer un retrait le remplace : l'ancien montant revient au pot
   * (`creditBack`) avant que le nouveau n'en sorte. Sans cela, passer un
   * retrait de 500 à 510 exigerait 510 de disponible en plus des 500 déjà
   * sortis, et l'ajustement le plus banal serait refusé.
   *
   * Une édition qui ne touche pas au montant garde `debit = creditBack` : rien
   * ne bouge, mais l'écriture reste sous la révision — la date d'un retrait
   * change sa place dans la chronologie du plan.
   */
  private async updateUnderPolicy(
    id: string,
    patch: TransactionUpdatePatch,
    context: TransactionMutationContext | null,
    user: AuthenticatedUser,
  ): Promise<Transaction> {
    const goalId = context?.sourceSavingsGoalId;
    if (!context || !goalId) return this.repo.update(id, patch);

    return this.withdrawalPolicy.runAgainstBalance({
      goalId,
      debit: patch.amount ?? context.amount,
      creditBack: context.amount,
      user,
      write: (expectedRevision) =>
        this.repo.updateWithdrawal(id, patch, expectedRevision),
    });
  }
}
