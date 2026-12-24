import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { fxOrNull } from '@common/utils/currency-metadata.mapper';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { BudgetLineSpreadFromLineCreate } from 'pulpe-shared';
import type { SpreadFanOutResult } from '../domain/spread-fan-out.entity';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { CreateBudgetLineSpreadUseCase } from './create-budget-line-spread.use-case';
import { BudgetLineInvariants } from '../domain/budget-line.invariants';
import { buildSpreadFromExistingPlan } from '../domain/spread-from-existing.formulas';

/**
 * PUL-17 v1.1 — TOTAL-PRESERVING spread of an EXISTING prévision
 * (`POST /budget-lines/:id/spread`). Redistributes the source's total `T` into
 * N `one_off` tranches of `T/N` (Σ === T) across the chosen months (M0 included),
 * then DELETES the source. Distinct from the additive create flow, which keeps
 * the per-month amount the user typed.
 *
 * Atomicity (PUL-17 v1.1 Defect 2): the source deletion is folded INTO the
 * strict fan-out RPC — insert(N tranches) + delete(source) are one all-or-nothing
 * transaction. A failure leaves the source intact with nothing created (no
 * double-count, no money loss), and a retry can't duplicate (the source is gone
 * on success). The fan-out core recalculates every touched budget once.
 */
@Injectable()
export class SpreadBudgetLineFromLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly spread: CreateBudgetLineSpreadUseCase,
    @InjectPinoLogger(SpreadBudgetLineFromLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: BudgetLineSpreadFromLineCreate,
    user: AuthenticatedUser,
  ): Promise<SpreadFanOutResult> {
    await this.repo.validateAccess(id, user.id);
    const source = await this.repo.findSpreadSource(id);
    BudgetLineInvariants.validateSpreadFromLineSource(source);

    const plan = buildSpreadFromExistingPlan(
      { ...source, ...fxOrNull(source) },
      dto.periods,
    );

    const result = await this.spread.fanOutStrict(
      {
        name: source.name,
        kind: source.kind,
        savingsGoalId: source.savingsGoalId,
        assetId: source.assetId,
        accountId: source.accountId,
        tranches: plan.tranches,
        originalCurrency: plan.originalCurrency,
        targetCurrency: plan.targetCurrency,
        exchangeRate: plan.exchangeRate,
      },
      user,
      { type: 'budget_line', id: source.id },
    );

    this.logger.info(
      {
        userId: user.id,
        spreadGroupId: result.spreadGroupId,
        sourceBudgetLineId: source.id,
        linesCreated: result.lines.length,
        operation: 'budgetLine.spreadFromLine',
      },
      'Budget line spread from existing prévision',
    );

    return result;
  }
}
