import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { BusinessException } from '@common/exceptions/business.exception';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { savingsGoalIdForKind } from '@common/utils/savings-goal-link';
import { accountIdForCreate } from '@common/utils/asset-link';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import type {
  SpreadFanOutInput,
  SpreadFanOutResult,
} from '../domain/spread-fan-out.entity';
import { SupabaseBudgetLineRepository } from '../infrastructure/persistence/supabase-budget-line.repository';
import { EnsureBudgetsForPeriodsUseCase } from '@modules/budget/application/ensure-budgets-for-periods.use-case';
import { SupabaseBudgetTemplateRepository } from '@modules/budget-template/infrastructure/persistence/supabase-budget-template.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';
import type { BudgetLineSpreadCreate } from 'pulpe-shared';
import type {
  BudgetLine,
  BudgetLineCreateInput,
  SpreadDeleteSource,
} from '../domain/budget-line.entity';
import { ClientKeyAlreadyUsedError } from '../domain/client-key-already-used.error';
import {
  buildSpreadTranches,
  buildSpreadTranchesFromTotal,
} from '../domain/spread-additive.formulas';

interface SpreadFanOutOptions {
  /**
   * For a total divided over the months: one that cannot be provisioned fails
   * everything (HTTP 422), because losing it would change the total. Otherwise it
   * lands in `skippedMonths` and receives no line.
   */
  requireEveryMonth?: boolean;
  /**
   * Deleted ATOMICALLY inside the same RPC as the insert (PUL-17 v1.1 Defect 2):
   * a failure leaves the source intact with nothing created (no double-count, no
   * money loss, no duplicate-on-retry).
   */
  source?: SpreadDeleteSource;
}

/**
 * Fans a smoothed expense out into N independent `one_off` budget lines, one per
 * month, sharing a single `spread_group_id` (client idempotency key when present,
 * otherwise server-generated).
 *
 * - `execute()` is the additive create flow (POST /budget-lines/spread): it builds
 *   the tranches from the dual-mode intent (PUL-287). `perMonth` REPLICATES one
 *   amount, `total` DIVIDES a typed total cents-preserving.
 * - `fanOut()` takes concrete tranches, for the forecasts of a dated savings goal
 *   and the spread of an existing prévision or free réel.
 *
 * Atomicity boundary: budget auto-creation runs first, all missing months in one
 * transaction (idempotent, kept even on later failure); the line fan-out is a
 * single set-based RPC (all-or-nothing), then the touched budgets are
 * recalculated.
 */
@Injectable()
export class CreateBudgetLineSpreadUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly provisioning: EnsureBudgetsForPeriodsUseCase,
    private readonly templateRepo: SupabaseBudgetTemplateRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    private readonly userRepo: SupabaseUserRepository,
    @InjectPinoLogger(CreateBudgetLineSpreadUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    dto: BudgetLineSpreadCreate,
    user: AuthenticatedUser,
  ): Promise<SpreadFanOutResult> {
    // Additive flow only: spreading an existing line keeps its own account.
    await assertAccountChoice(
      () => this.userRepo.findSideAccounts(),
      dto.accountId,
      null,
      { operation: 'budgetLine.spread' },
    );
    const accountId = await accountIdForCreate(dto.accountId, dto.assetId, () =>
      this.userRepo.findDefaultAccountId(),
    );
    await assertCounterpartChoice(
      () => this.userRepo.findSideAccounts(),
      { kind: dto.kind, accountId, assetId: dto.assetId ?? null },
      null,
      { operation: 'budgetLine.spread' },
    );

    const isTotal = dto.mode === 'total';
    return this.fanOut(
      {
        name: dto.name,
        kind: dto.kind,
        tranches: isTotal
          ? buildSpreadTranchesFromTotal(
              dto.totalAmount!,
              dto.months,
              dto.totalOriginalAmount,
            )
          : buildSpreadTranches(
              dto.perMonthAmount!,
              dto.months,
              dto.perMonthOriginalAmount,
            ),
        spreadGroupId: dto.spreadGroupId,
        savingsGoalId: savingsGoalIdForKind(dto.kind, dto.savingsGoalId),
        assetId: dto.assetId,
        accountId,
        originalCurrency: dto.originalCurrency,
        targetCurrency: dto.targetCurrency,
        exchangeRate: dto.exchangeRate,
      },
      user,
      { requireEveryMonth: isTotal },
    );
  }

  /** Provisions the missing months, inserts one line per tranche, recalculates. */
  async fanOut(
    input: SpreadFanOutInput,
    user: AuthenticatedUser,
    options: SpreadFanOutOptions = {},
  ): Promise<SpreadFanOutResult> {
    try {
      return await this.provisionAndInsert(input, user, options);
    } catch (error) {
      if (error instanceof BusinessException) throw error;
      throw queryFailed(ERROR_DEFINITIONS.BUDGET_LINE_CREATE_FAILED, error, {
        operation: 'budgetLine.spread',
      });
    }
  }

  private async provisionAndInsert(
    input: SpreadFanOutInput,
    user: AuthenticatedUser,
    { requireEveryMonth = false, source }: SpreadFanOutOptions,
  ): Promise<SpreadFanOutResult> {
    // A client-supplied key is the idempotency token (PUL-17); absent → server
    // generates one as before. The same value becomes the DB `spread_group_id`.
    const spreadGroupId = input.spreadGroupId ?? randomUUID();
    const templateId = await this.templateRepo.findDefaultTemplateId(user.id);
    const { budgetIdByPeriod, createdBudgets, skippedMonths } =
      await this.provisioning.ensureBudgetsForPeriods(
        input.tranches.map(({ month, year }) => ({ month, year })),
        templateId,
        user.id,
      );

    if (requireEveryMonth && skippedMonths.length > 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_SPREAD_MONTH_UNPROVISIONABLE,
        { months: skippedMonths },
        { operation: 'budgetLine.spreadFrom' },
      );
    }

    const inputs = this.buildInputs(input, budgetIdByPeriod);
    let lines: BudgetLine[];
    let isReplay = false;
    try {
      lines = inputs.length
        ? await this.repo.createSpread(spreadGroupId, inputs, source)
        : [];
    } catch (error) {
      // Idempotent retry (additive create only): the client replayed its own
      // spreadGroupId and the DB dup-group guard fired. Serve the group already
      // created instead of inserting a second one. The source-backed flows never
      // set `input.spreadGroupId` (they are retry-safe via source consumption).
      if (
        !input.spreadGroupId ||
        !(error instanceof ClientKeyAlreadyUsedError)
      ) {
        throw error;
      }
      lines = await this.findExistingGroup(spreadGroupId);
      isReplay = true;
    }

    // On a replay too: it HEALS a balance the first attempt left stale by failing
    // its recalculation after the insert committed.
    const touchedBudgetIds = [...new Set(lines.map((line) => line.budgetId))];
    await recalculateAfterCommit(
      this.budgetRecalculation,
      touchedBudgetIds,
      ERROR_DEFINITIONS.BUDGET_LINE_SPREAD_RECALCULATION_FAILED,
      {
        operation: 'budgetLine.spread.recalcAfterCommit',
        affectedBudgetIds: touchedBudgetIds,
        spreadGroupId,
      },
    );

    if (isReplay) {
      this.logger.info(
        {
          userId: user.id,
          spreadGroupId,
          linesReplayed: lines.length,
          operation: 'budgetLine.spread.replay',
        },
        'Spread replay served the existing group',
      );
    } else {
      this.logger.info(
        {
          userId: user.id,
          spreadGroupId,
          linesCreated: lines.length,
          budgetsCreated: createdBudgets.length,
          skippedMonths: skippedMonths.length,
          operation: 'budgetLine.spread',
        },
        'Spread budget lines created',
      );
    }

    return { spreadGroupId, lines, createdBudgets, skippedMonths };
  }

  /**
   * The lines the FIRST attempt committed under this client key. None means the
   * group exists but is not the caller's (RLS hid it): surface a 409 rather than
   * fabricate a success.
   */
  private async findExistingGroup(
    spreadGroupId: string,
  ): Promise<BudgetLine[]> {
    const lines = await this.repo.findBudgetLinesBySpreadGroupId(spreadGroupId);
    if (lines.length === 0) {
      throw new BusinessException(
        ERROR_DEFINITIONS.BUDGET_LINE_ALREADY_SPREAD,
        undefined,
        { operation: 'budgetLine.spread.replay', spreadGroupId },
      );
    }
    return lines;
  }

  private buildInputs(
    input: SpreadFanOutInput,
    budgetIdByPeriod: Map<string, string>,
  ): BudgetLineCreateInput[] {
    const inputs: BudgetLineCreateInput[] = [];
    for (const tranche of input.tranches) {
      const budgetId = budgetIdByPeriod.get(`${tranche.month}/${tranche.year}`);
      if (!budgetId) continue;
      inputs.push({
        budgetId,
        name: input.name,
        amount: tranche.amount,
        kind: input.kind,
        recurrence: 'one_off',
        savingsGoalId: input.savingsGoalId ?? null,
        assetId: input.assetId ?? null,
        accountId: input.accountId ?? null,
        originalAmount: tranche.originalAmount ?? null,
        originalCurrency: input.originalCurrency ?? null,
        targetCurrency: input.targetCurrency ?? null,
        exchangeRate: input.exchangeRate ?? null,
      });
    }
    return inputs;
  }
}
