import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { TemplateLine } from '@modules/budget-template/domain/budget-template.entity';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { BudgetLineInvariants } from '../domain/budget-line.invariants';
import type {
  BudgetLine,
  BudgetLineUpdatePatch,
} from '../domain/budget-line.entity';

@Injectable()
export class ResetBudgetLineFromTemplateUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(ResetBudgetLineFromTemplateUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(id: string, user: AuthenticatedUser): Promise<BudgetLine> {
    const budgetLine = await this.repo.findById(id);
    BudgetLineInvariants.validateTemplateLineIdExists(
      budgetLine.templateLineId,
    );

    const templateLine = await this.repo.fetchTemplateLineById(
      budgetLine.templateLineId!,
    );

    const patch = this.buildResetPatch(templateLine);
    const entity = await this.repo.update(id, patch);

    await this.budgetRecalculation.recalculate(entity.budgetId);

    this.logger.info(
      {
        budgetLineId: id,
        userId: user.id,
        operation: 'budgetLine.resetFromTemplate',
      },
      'Budget line reset from template',
    );

    return entity;
  }

  private buildResetPatch(
    templateLine: Omit<TemplateLine, 'tagIds'>,
  ): BudgetLineUpdatePatch {
    return {
      name: templateLine.name,
      amount: templateLine.amount,
      savingsGoalId: templateLine.savingsGoalId,
      assetId: templateLine.assetId,
      accountId: templateLine.accountId,
      originalAmount: templateLine.originalAmount,
      originalCurrency:
        (templateLine.originalCurrency as BudgetLineUpdatePatch['originalCurrency']) ??
        null,
      targetCurrency:
        (templateLine.targetCurrency as BudgetLineUpdatePatch['targetCurrency']) ??
        null,
      exchangeRate: templateLine.exchangeRate,
      kind: templateLine.kind,
      recurrence: templateLine.recurrence,
      isManuallyAdjusted: false,
    };
  }
}
