import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { BusinessException } from '@common/exceptions/business.exception';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  type BudgetPeriod,
  getBudgetPeriodForDate,
  periodIndex,
  type TemplateLinesBulkOperations,
  type TemplateLinesPropagationSummary,
} from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { assetIdPatchForKind } from '@common/utils/asset-link';
import { linkPatchForKind } from '@common/utils/line-link';
import { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import { RecalculateBudgetBalancesUseCase } from '@modules/budget/application/recalculate-budget-balances.use-case';
import { SupabaseBudgetRepository } from '@modules/budget/infrastructure/persistence/supabase-budget.repository';
import { recalculateAfterCommit } from '@modules/budget/application/recalculate-after-commit';
import type { MaterializedBudgetPeriod } from '@modules/budget/domain/budget.entity';
import { BudgetTemplateInvariants } from '../domain/budget-template.invariants';
import {
  toTemplateLineCreateInput,
  type BulkTemplateLineOperationsResult,
  type TemplateLine,
  type TemplateLineRpcUpdate,
} from '../domain/budget-template.entity';

type StoredLines = ReadonlyMap<string, TemplateLine>;

/** An id sent twice is refused like an unknown one. */
function assertLinesExist(ids: string[], storedLines: StoredLines): void {
  if (
    new Set(ids).size !== ids.length ||
    !ids.every((id) => storedLines.has(id))
  ) {
    throw new BusinessException(ERROR_DEFINITIONS.TEMPLATE_LINE_NOT_FOUND);
  }
}

@Injectable()
export class BulkTemplateLineOperationsUseCase {
  constructor(
    private readonly repo: SupabaseBudgetTemplateRepository,
    private readonly currencyService: CurrencyService,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @Inject(SupabaseBudgetRepository)
    private readonly savingsGoalHorizon: Pick<
      SupabaseBudgetRepository,
      'periodsOutsideInterval'
    >,
    @InjectPinoLogger(BulkTemplateLineOperationsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    templateId: string,
    dto: TemplateLinesBulkOperations,
    user: Pick<AuthenticatedUser, 'id' | 'payDayOfMonth'>,
    range?: { from: BudgetPeriod; to: BudgetPeriod },
  ): Promise<BulkTemplateLineOperationsResult> {
    const startTime = Date.now();

    await this.repo.validateAccess(templateId, user.id);

    const { delete: deleteIds, update: rawUpdates, create: rawCreates } = dto;
    [...rawUpdates, ...rawCreates].forEach((line) =>
      BudgetTemplateInvariants.validateLine(line),
    );

    const storedLines: StoredLines = new Map(
      deleteIds.length || rawUpdates.length
        ? (await this.repo.findLinesByTemplateId(templateId)).map(
            (line) => [line.id, line] as const,
          )
        : [],
    );
    assertLinesExist(deleteIds, storedLines);
    assertLinesExist(
      rawUpdates.map((line) => line.id),
      storedLines,
    );

    await this.assertAccountChoices(rawUpdates, rawCreates, storedLines);

    let updatedLines = await this.toRpcUpdates(rawUpdates, storedLines);
    let createdLines = await this.toRpcCreates(rawCreates);

    const propagationBudgets = dto.propagateToBudgets
      ? await this.fetchPropagationBudgets(
          templateId,
          user.id,
          user.payDayOfMonth ?? null,
          range,
        )
      : [];
    const budgetIds = propagationBudgets.map((budget) => budget.id);
    ({ updatedLines, createdLines } = await this.withHorizonExclusions(
      updatedLines,
      createdLines,
      propagationBudgets,
    ));

    const hasAnyMutation =
      deleteIds.length > 0 ||
      updatedLines.length > 0 ||
      createdLines.length > 0;

    const repoResult = hasAnyMutation
      ? await this.repo.bulkApplyTemplateLineOperations({
          templateId,
          budgetIds,
          deleteIds,
          updatedLines,
          createdLines,
        })
      : { affectedBudgetIds: [], updatedLines: [], createdLines: [] };

    const propagationSummary: TemplateLinesPropagationSummary = {
      mode: dto.propagateToBudgets ? 'propagate' : 'template-only',
      affectedBudgetIds: repoResult.affectedBudgetIds,
      affectedBudgetsCount: repoResult.affectedBudgetIds.length,
    };

    await recalculateAfterCommit(
      this.budgetRecalculation,
      repoResult.affectedBudgetIds,
      ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED,
      {
        operation: 'bulkTemplateLineOps.recalcAfterPropagation',
        templateId,
        affectedBudgetIds: repoResult.affectedBudgetIds,
      },
      { id: templateId },
    );

    this.logBulkOperationsCompleted(
      templateId,
      user,
      dto,
      deleteIds.length,
      propagationSummary,
      Date.now() - startTime,
    );

    return {
      deletedIds: deleteIds,
      updatedLines: repoResult.updatedLines,
      createdLines: repoResult.createdLines,
      propagation: propagationSummary,
    };
  }

  private async fetchPropagationBudgets(
    templateId: string,
    userId: string,
    payDayOfMonth: number | null,
    range?: { from: BudgetPeriod; to: BudgetPeriod },
  ): Promise<MaterializedBudgetPeriod[]> {
    const budgets = await this.repo.fetchFutureBudgets(
      templateId,
      userId,
      getBudgetPeriodForDate(new Date(), payDayOfMonth),
    );
    if (!range) return budgets;
    // The range only narrows the current-and-future selection above.
    const first = periodIndex(range.from);
    const last = periodIndex(range.to);
    return budgets.filter((budget) => {
      const index = periodIndex(budget);
      return index >= first && index <= last;
    });
  }

  private async withHorizonExclusions(
    updatedLines: TemplateLineRpcUpdate[],
    createdLines: TemplateLineRpcUpdate[],
    periods: MaterializedBudgetPeriod[],
  ): Promise<{
    updatedLines: TemplateLineRpcUpdate[];
    createdLines: TemplateLineRpcUpdate[];
  }> {
    const goalIds = [
      ...new Set(
        [...updatedLines, ...createdLines]
          .map((line) => line.savingsGoalId)
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    if (goalIds.length === 0 || periods.length === 0) {
      return { updatedLines, createdLines };
    }

    const exclusions = await this.savingsGoalHorizon.periodsOutsideInterval(
      goalIds,
      periods,
    );
    const attach = (line: TemplateLineRpcUpdate): TemplateLineRpcUpdate =>
      typeof line.savingsGoalId === 'string'
        ? {
            ...line,
            excludedBudgetIds: [...(exclusions.get(line.savingsGoalId) ?? [])],
          }
        : line;

    return {
      updatedLines: updatedLines.map(attach),
      createdLines: createdLines.map(attach),
    };
  }

  /** Only a choice set or changed is checked; the accounts are read at most once. */
  private async assertAccountChoices(
    updates: NonNullable<TemplateLinesBulkOperations['update']>,
    creates: NonNullable<TemplateLinesBulkOperations['create']>,
    storedLines: StoredLines,
  ): Promise<void> {
    const setsAPair = (line: {
      accountId?: string | null;
      assetId?: string | null;
    }) => line.accountId != null || line.assetId != null;
    // An update that clears the account can still leave a pairing no list offers.
    const touchesAPair = (line: {
      accountId?: string | null;
      assetId?: string | null;
    }) => line.accountId !== undefined || line.assetId != null;
    if (!creates.some(setsAPair) && !updates.some(touchesAPair)) {
      return;
    }
    const accounts = await this.repo.findSideAccounts();
    const loadAccounts = async () => accounts;
    const context = { operation: 'bulkTemplateLineOperations' };

    for (const line of creates) {
      await assertAccountChoice(loadAccounts, line.accountId, null, context);
      await assertCounterpartChoice(
        loadAccounts,
        {
          kind: line.kind,
          accountId: line.accountId ?? null,
          assetId: line.assetId ?? null,
        },
        null,
        context,
      );
    }
    for (const line of updates) {
      const stored = storedLines.get(line.id)!;
      await assertAccountChoice(
        loadAccounts,
        line.accountId,
        stored.accountId,
        context,
      );
      const assetId = assetIdPatchForKind(line.kind, stored.kind, line.assetId);
      await assertCounterpartChoice(
        loadAccounts,
        {
          kind: line.kind ?? stored.kind,
          accountId:
            line.accountId === undefined
              ? (stored.accountId ?? null)
              : line.accountId,
          assetId: assetId === undefined ? (stored.assetId ?? null) : assetId,
        },
        stored,
        context,
      );
    }
  }

  private toRpcUpdates(
    updates: TemplateLinesBulkOperations['update'],
    storedLines: StoredLines,
  ): Promise<TemplateLineRpcUpdate[]> {
    return Promise.all(
      updates.map(async ({ id, ...rest }) => {
        const overridden =
          await this.currencyService.overrideExchangeRate(rest);
        return {
          id,
          ...overridden,
          ...linkPatchForKind(overridden, storedLines.get(id)?.kind),
        };
      }),
    );
  }

  private async toRpcCreates(
    creates: TemplateLinesBulkOperations['create'],
  ): Promise<TemplateLineRpcUpdate[]> {
    if (!creates?.length) return [];

    const overridden = await Promise.all(
      creates.map((line) => this.currencyService.overrideExchangeRate(line)),
    );

    return overridden.map((line) => ({
      id: randomUUID(),
      ...toTemplateLineCreateInput(line),
    }));
  }

  private logBulkOperationsCompleted(
    templateId: string,
    user: Pick<AuthenticatedUser, 'id'>,
    dto: TemplateLinesBulkOperations,
    deletedCount: number,
    propagationSummary: TemplateLinesPropagationSummary,
    duration: number,
  ): void {
    this.logger.info(
      {
        operation: 'bulkOperationsTemplateLines',
        userId: user.id,
        entityId: templateId,
        operationCount: {
          create: dto.create.length,
          update: dto.update.length,
          delete: deletedCount,
        },
        propagateToBudgets: dto.propagateToBudgets,
        propagationImpact: {
          mode: propagationSummary.mode,
          affectedBudgetsCount: propagationSummary.affectedBudgetsCount,
        },
        duration,
      },
      'Bulk operations on template lines completed successfully',
    );
  }
}
