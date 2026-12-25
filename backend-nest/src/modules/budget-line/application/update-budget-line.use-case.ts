import { Injectable } from '@nestjs/common';
import { assertNameNotBlank } from '@common/utils/required-name';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { type BudgetLineUpdate } from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import { linkPatchForKind } from '@common/utils/line-link';
import { definedOnly } from '@common/utils/row-encoders';
import {
  assertAccountChoice,
  assertCounterpartChoice,
  readOnce,
} from '@common/utils/side-accounts';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { BudgetLineInvariants } from '../domain/budget-line.invariants';
import type { BudgetLine } from '../domain/budget-line.entity';

@Injectable()
export class UpdateBudgetLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly currencyService: CurrencyService,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    private readonly userRepo: SupabaseUserRepository,
    @InjectPinoLogger(UpdateBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: BudgetLineUpdate,
    user: AuthenticatedUser,
  ): Promise<BudgetLine> {
    assertNameNotBlank(dto.name);

    // An assistant tool can send a key left undefined: merged below, it would hide the stored value.
    const { id: _id, ...fields } = definedOnly(
      await this.currencyService.overrideExchangeRate(dto),
    );
    const current = await this.repo.findById(id);
    const loadAccounts = readOnce(() => this.userRepo.findSideAccounts());
    await assertAccountChoice(
      loadAccounts,
      fields.accountId,
      current.accountId,
      { operation: 'budgetLine.update', entityId: id },
    );
    const patch = { ...fields, ...linkPatchForKind(fields, current.kind) };
    const merged = { ...current, ...patch };
    BudgetLineInvariants.validateMergedUpdate(merged);
    await assertCounterpartChoice(
      loadAccounts,
      {
        kind: merged.kind,
        accountId: merged.accountId ?? null,
        assetId: merged.assetId ?? null,
      },
      current,
      { operation: 'budgetLine.update', entityId: id },
    );

    const entity = await this.repo.update(id, patch);

    await this.budgetRecalculation.recalculate([entity.budgetId]);

    this.logger.info(
      { budgetLineId: id, userId: user.id, operation: 'budgetLine.update' },
      'Budget line updated',
    );

    return entity;
  }
}
