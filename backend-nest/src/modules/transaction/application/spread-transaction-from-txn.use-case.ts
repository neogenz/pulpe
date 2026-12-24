import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { fxOrNull } from '@common/utils/currency-metadata.mapper';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { TransactionSpreadFromTxnCreate } from 'pulpe-shared';
import { SupabaseTransactionRepository } from '../infrastructure/persistence/supabase-transaction.repository';
import { CreateBudgetLineSpreadUseCase } from '@modules/budget-line/application/create-budget-line-spread.use-case';
import type { SpreadFanOutResult } from '@modules/budget-line/domain/spread-fan-out.entity';
import { buildSpreadFromExistingPlan } from '@modules/budget-line/domain/spread-from-existing.formulas';
import { TransactionInvariants } from '../domain/transaction.invariants';

/**
 * PUL-17 v1.1 — TOTAL-PRESERVING spread of an existing FREE réel
 * (`POST /transactions/:id/spread`). Redistributes the réel's total `T` into N
 * `one_off` budget-line tranches of `T/N` (Σ === T) across the chosen months
 * (M0 included), then DELETES the réel — the actual is replaced by the
 * amortization plan (product-validated full redistribution).
 *
 * Atomicity (PUL-17 v1.1 Defect 2): the réel deletion is folded INTO the strict
 * fan-out RPC — insert(N tranches) + delete(réel) are one all-or-nothing
 * transaction. Critical for a RÉEL: delete-then-fanout is NOT a safe fallback (a
 * fan-out failure after delete would LOSE the actual). A failure now leaves the
 * réel intact with nothing created; a retry can't duplicate (the réel is gone on
 * success). The fan-out core recalculates every touched budget once.
 */
@Injectable()
export class SpreadTransactionFromTxnUseCase {
  constructor(
    private readonly repo: SupabaseTransactionRepository,
    private readonly spread: CreateBudgetLineSpreadUseCase,
    @InjectPinoLogger(SpreadTransactionFromTxnUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    id: string,
    dto: TransactionSpreadFromTxnCreate,
    user: AuthenticatedUser,
  ): Promise<SpreadFanOutResult> {
    const source = await this.repo.findSpreadSource(id);
    // Defense-in-depth IDOR guard mirroring the budget-line path's validateAccess:
    // RLS already scopes the query, but an explicit ownership check ensures a
    // bypass (accidental service_role, future RLS-less test) can't fan another
    // user's decrypted amount into the caller's budgets. NOT_FOUND avoids
    // resource enumeration. The user_id rides on findSpreadSource's existing join
    // — no extra query.
    if (source.userId !== user.id) {
      throw new BusinessException(
        ERROR_DEFINITIONS.TRANSACTION_NOT_FOUND,
        { id },
        { operation: 'transaction.spreadFromTxn.ownership', entityId: id },
      );
    }
    TransactionInvariants.validateSpreadFromTransactionSource(source);

    const plan = buildSpreadFromExistingPlan(
      { ...source, ...fxOrNull(source) },
      dto.periods,
    );

    const result = await this.spread.fanOutStrict(
      {
        name: source.name,
        kind: source.kind,
        accountId: source.accountId,
        assetId: source.assetId,
        tranches: plan.tranches,
        originalCurrency: plan.originalCurrency,
        targetCurrency: plan.targetCurrency,
        exchangeRate: plan.exchangeRate,
      },
      user,
      { type: 'transaction', id: source.id },
    );

    this.logger.info(
      {
        userId: user.id,
        spreadGroupId: result.spreadGroupId,
        sourceTransactionId: source.id,
        linesCreated: result.lines.length,
        operation: 'transaction.spreadFromTxn',
      },
      'Free transaction spread into budget lines',
    );

    return result;
  }
}
