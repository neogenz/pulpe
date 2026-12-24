import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type BudgetLineCreate } from 'pulpe-shared';
import { CacheService } from '@modules/cache/cache.service';
import { CurrencyService } from '@modules/currency/currency.service';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import { accountIdForCreate } from '@common/utils/asset-link';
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
  BudgetLineCreateInput,
} from '../domain/budget-line.entity';

@Injectable()
export class CreateBudgetLineUseCase {
  constructor(
    @Inject(BUDGET_LINE_REPOSITORY)
    private readonly repo: BudgetLineRepositoryPort,
    private readonly cacheService: CacheService,
    private readonly currencyService: CurrencyService,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @Inject(USER_REPOSITORY)
    private readonly userRepo: UserRepositoryPort,
    @InjectPinoLogger(CreateBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: BudgetLineCreate,
    user: AuthenticatedUser,
  ): Promise<BudgetLine> {
    BudgetLineInvariants.validateCreate(dto);

    const withRate = await this.currencyService.overrideExchangeRate(dto);
    await assertAccountChoice(
      () => this.userRepo.findSideAccounts(),
      withRate.accountId,
      null,
      { operation: 'budgetLine.create', userId: user.id },
    );
    const accountId = await accountIdForCreate(
      withRate.accountId,
      withRate.assetId,
      () => this.userRepo.findDefaultAccountId(),
    );
    await assertCounterpartChoice(
      () => this.userRepo.findSideAccounts(),
      { kind: withRate.kind, accountId, assetId: withRate.assetId ?? null },
      null,
      { operation: 'budgetLine.create', userId: user.id },
    );
    const input: BudgetLineCreateInput = {
      ...(withRate.id ? { id: withRate.id } : {}),
      budgetId: withRate.budgetId!,
      templateLineId: withRate.templateLineId ?? null,
      savingsGoalId: savingsGoalIdForKind(
        withRate.kind,
        withRate.savingsGoalId,
      ),
      assetId: withRate.assetId ?? null,
      accountId,
      sourceSavingsGoalId: withRate.sourceSavingsGoalId ?? null,
      name: withRate.name,
      amount: withRate.amount,
      originalAmount: withRate.originalAmount ?? null,
      originalCurrency: withRate.originalCurrency ?? null,
      targetCurrency: withRate.targetCurrency ?? null,
      exchangeRate: withRate.exchangeRate ?? null,
      kind: withRate.kind,
      recurrence: withRate.recurrence,
      tagIds: withRate.tagIds,
      isManuallyAdjusted: withRate.isManuallyAdjusted ?? false,
      // The client only says "checked"; the server clock dates it, so the
      // patrimoine cutoff (checked after my last entry) never compares a
      // skewed device clock.
      checkedAt: withRate.checkedAt ? new Date().toISOString() : null,
    };

    const entity = await this.repo.insert(input);

    // Cache invalidation BEFORE recalc — if recalc fails, the stale cached
    // list won't be locked in as authoritative against the just-mutated row.
    await this.cacheService.invalidateForUser(user.id);
    await this.budgetRecalculation.recalculate(entity.budgetId);

    this.logger.info(
      {
        budgetLineId: entity.id,
        userId: user.id,
        operation: 'budgetLine.create',
      },
      'Budget line created',
    );

    return entity;
  }
}
