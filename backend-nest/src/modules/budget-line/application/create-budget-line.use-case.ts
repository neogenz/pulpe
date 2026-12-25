import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type BudgetLineCreate } from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import { assertNameNotBlank } from '@common/utils/required-name';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import { readOnce, resolveAccountForCreate } from '@common/utils/side-accounts';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { BudgetLine } from '../domain/budget-line.entity';

@Injectable()
export class CreateBudgetLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly currencyService: CurrencyService,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    private readonly userRepo: SupabaseUserRepository,
    @InjectPinoLogger(CreateBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: BudgetLineCreate,
    user: AuthenticatedUser,
  ): Promise<BudgetLine> {
    assertNameNotBlank(dto.name);

    const withRate = await this.currencyService.overrideExchangeRate(dto);
    const accountId = await resolveAccountForCreate(
      readOnce(() => this.userRepo.findSideAccounts()),
      withRate,
      { operation: 'budgetLine.create' },
      () => this.userRepo.findDefaultAccountId(),
    );

    const entity = await this.repo.insert({
      ...withRate,
      savingsGoalId: savingsGoalIdForKind(
        withRate.kind,
        withRate.savingsGoalId,
      ),
      accountId,
      // The client only says "checked"; the server clock dates it, so the
      // patrimoine cutoff (checked after my last entry) never compares a
      // skewed device clock.
      checkedAt: withRate.checkedAt ? new Date().toISOString() : null,
    });

    await this.budgetRecalculation.recalculate([entity.budgetId]);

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
