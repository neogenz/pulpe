import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { type InfoLogger, InjectInfoLogger } from '@common/logger';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import {
  type BudgetPeriod,
  getBudgetPeriodForDate,
  periodIndex,
  type TemplateLinesBulkOperations,
  type TemplateLinesPropagationSummary,
  templateLinesBulkOperationsSchema,
} from 'pulpe-shared';
import { CurrencyService } from '@modules/currency/currency.service';
import {
  assertAccountChoice,
  assertCounterpartChoice,
} from '@common/utils/side-accounts';
import { assetIdPatchForKind } from '@common/utils/asset-link';
import {
  savingsGoalIdForKind,
  savingsGoalIdPatchForKind,
} from '@common/utils/savings-goal-link';
import { CacheService } from '@modules/cache/cache.service';
import {
  BUDGET_RECALCULATION_PORT,
  type BudgetRecalculationPort,
} from '@modules/budget/domain/ports/budget-recalculation.port';
import {
  SAVINGS_GOAL_HORIZON_PORT,
  type MaterializedBudgetPeriod,
  type SavingsGoalHorizonPort,
} from '@modules/budget/domain/ports/savings-goal-horizon.port';
import {
  BUDGET_TEMPLATE_REPOSITORY,
  type BudgetTemplateRepositoryPort,
} from '../domain/ports/budget-template-repository.port';
import type {
  TemplateLineRpcUpdate,
  BulkTemplateLineOperationsResult,
} from '../domain/budget-template.entity';

const EMPTY_PROPAGATION_SUMMARY: TemplateLinesPropagationSummary = {
  mode: 'propagate',
  affectedBudgetIds: [],
  affectedBudgetsCount: 0,
};

@Injectable()
export class BulkTemplateLineOperationsUseCase {
  constructor(
    @Inject(BUDGET_TEMPLATE_REPOSITORY)
    private readonly repo: BudgetTemplateRepositoryPort,
    private readonly currencyService: CurrencyService,
    private readonly cacheService: CacheService,
    @Inject(BUDGET_RECALCULATION_PORT)
    private readonly budgetRecalculation: BudgetRecalculationPort,
    @Inject(SAVINGS_GOAL_HORIZON_PORT)
    private readonly savingsGoalHorizon: SavingsGoalHorizonPort,
    @InjectInfoLogger(BulkTemplateLineOperationsUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(
    templateId: string,
    bulkOperationsDto: TemplateLinesBulkOperations,
    user: Pick<AuthenticatedUser, 'id' | 'payDayOfMonth'>,
    range?: { from: BudgetPeriod; to: BudgetPeriod },
  ): Promise<BulkTemplateLineOperationsResult> {
    const startTime = Date.now();

    await this.repo.validateAccess(templateId, user.id);

    const validated =
      templateLinesBulkOperationsSchema.parse(bulkOperationsDto);
    const deleteIds = validated.delete ?? [];
    const rawUpdates = validated.update ?? [];
    const rawCreates = validated.create ?? [];

    if (deleteIds.length) {
      await this.repo.validateLinesExist(templateId, deleteIds);
    }

    if (rawUpdates.length) {
      await this.repo.validateLinesExist(
        templateId,
        rawUpdates.map((line) => line.id),
      );
    }

    await this.assertAccountChoices(
      templateId,
      rawUpdates,
      rawCreates,
      user.id,
    );

    let updatedLines = await this.toRpcUpdates(rawUpdates);
    let createdLines = await this.toRpcCreates(rawCreates);

    const propagationBudgets = validated.propagateToBudgets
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

    const propagationSummary = this.buildPropagationSummary(
      validated.propagateToBudgets,
      repoResult.affectedBudgetIds,
    );

    // Cache invalidation BEFORE recalc — if any recalc fails, the stale list
    // cache won't be locked in across the affected budgets while DB rows
    // already changed via the atomic RPC.
    if (propagationSummary.affectedBudgetsCount > 0) {
      await this.cacheService.invalidateForUser(user.id);
    }

    if (repoResult.affectedBudgetIds.length) {
      try {
        await Promise.all(
          repoResult.affectedBudgetIds.map((id) =>
            this.budgetRecalculation.recalculate(id),
          ),
        );
      } catch (cause) {
        throw new BusinessException(
          ERROR_DEFINITIONS.TEMPLATE_UPDATE_FAILED,
          { id: templateId },
          {
            operation: 'bulkTemplateLineOps.recalcAfterPropagation',
            severity: 'critical',
            partialFailure: true,
            templateId,
            affectedBudgetIds: repoResult.affectedBudgetIds,
            userId: user.id,
          },
          { cause },
        );
      }
    }

    this.logBulkOperationsCompleted(
      templateId,
      user,
      validated,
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

  /** Only a choice set or changed is checked; the accounts and the stored lines are read at most once. */
  private async assertAccountChoices(
    templateId: string,
    updates: NonNullable<TemplateLinesBulkOperations['update']>,
    creates: NonNullable<TemplateLinesBulkOperations['create']>,
    userId: string,
  ): Promise<void> {
    const setsAPair = (line: {
      accountId?: string | null;
      assetId?: string | null;
    }) => line.accountId != null || line.assetId != null;
    // An update that sends null can still leave a pairing no list offers.
    const touchesAPair = (line: {
      accountId?: string | null;
      assetId?: string | null;
      kind?: unknown;
    }) =>
      line.accountId !== undefined ||
      line.assetId !== undefined ||
      line.kind !== undefined;
    if (!creates.some(setsAPair) && !updates.some(touchesAPair)) {
      return;
    }
    const accounts = await this.repo.findSideAccounts();
    const loadAccounts = async () => accounts;
    const context = { operation: 'bulkTemplateLineOperations', userId };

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
    if (!updates.length) return;
    const storedById = new Map(
      (await this.repo.findLinesByTemplateId(templateId)).map((line) => [
        line.id,
        line,
      ]),
    );
    for (const line of updates) {
      const stored = storedById.get(line.id);
      if (!stored) continue;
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

  private async toRpcUpdates(
    updates: TemplateLinesBulkOperations['update'],
  ): Promise<TemplateLineRpcUpdate[]> {
    if (!updates?.length) return [];

    const currentKindByLineId =
      await this.fetchCurrentKindsForLinkUpdates(updates);

    return Promise.all(
      updates.map(async (line) => {
        const { id, ...rest } = line;
        const overridden =
          await this.currencyService.overrideExchangeRate(rest);
        return {
          id,
          ...overridden,
          savingsGoalId: savingsGoalIdPatchForKind(
            overridden.kind ?? currentKindByLineId.get(id),
            overridden.savingsGoalId,
          ),
          assetId: assetIdPatchForKind(
            overridden.kind,
            currentKindByLineId.get(id),
            overridden.assetId,
          ),
        };
      }),
    );
  }

  private async fetchCurrentKindsForLinkUpdates(
    updates: NonNullable<TemplateLinesBulkOperations['update']>,
  ): Promise<Map<string, TemplateLineRpcUpdate['kind']>> {
    // The current kind only gates SETTING a goal link — an explicit untag
    // (savingsGoalId: null) clears it whatever the kind, no fetch needed. It
    // also tells a kind change (which clears the asset) from a repeated kind.
    const linkUpdates = updates.filter(
      (line) =>
        (line.kind === undefined && typeof line.savingsGoalId === 'string') ||
        (line.kind !== undefined && line.assetId === undefined),
    );
    if (!linkUpdates.length) return new Map();

    const currentLines = await Promise.all(
      linkUpdates.map((line) => this.repo.findLineById(line.id)),
    );

    return new Map(
      currentLines.map(({ line }) => [line.id, line.kind] as const),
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
      ...line,
      savingsGoalId: savingsGoalIdForKind(line.kind, line.savingsGoalId),
    }));
  }

  private buildPropagationSummary(
    propagateToBudgets: boolean,
    affectedBudgetIds: string[],
  ): TemplateLinesPropagationSummary {
    if (!propagateToBudgets) {
      return {
        mode: 'template-only',
        affectedBudgetIds: [],
        affectedBudgetsCount: 0,
      };
    }
    if (!affectedBudgetIds.length) return EMPTY_PROPAGATION_SUMMARY;
    return {
      mode: 'propagate',
      affectedBudgetIds,
      affectedBudgetsCount: affectedBudgetIds.length,
    };
  }

  private logBulkOperationsCompleted(
    templateId: string,
    user: Pick<AuthenticatedUser, 'id'>,
    validated: TemplateLinesBulkOperations,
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
          create: validated.create?.length || 0,
          update: validated.update?.length || 0,
          delete: deletedCount,
        },
        propagateToBudgets: validated.propagateToBudgets,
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
