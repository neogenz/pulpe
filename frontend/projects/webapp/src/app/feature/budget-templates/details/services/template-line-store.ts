import { Service, inject } from '@angular/core';
import { cachedMutation } from 'ngx-ziflux';
import { BudgetApi } from '@core/budget/budget-api';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { Logger } from '@core/logging/logger';
import { PostHogService } from '@core/analytics/posthog';
import { injectNetWorthResource } from '@core/asset/net-worth';
import {
  FEATURE_FLAGS,
  movementSide,
  separatedAccountIds,
  type TemplateLine,
  type TemplateLineCreateWithoutTemplateId,
  type TemplateLineUpdateWithId,
  type TemplateLinesBulkOperationsResponse,
  type TemplateLinesPropagationSummary,
  type TransactionKind,
  type SupportedCurrency,
} from 'pulpe-shared';
import { v4 as uuidv4 } from 'uuid';
import { TemplateDetailsStore } from './template-details-store';

// Temp ID: server generates real id via RPC — do not migrate to client UUID without server-side support.
const TEMP_ID_PREFIX = 'temp-';

function generateTempId(): string {
  return `${TEMP_ID_PREFIX}${uuidv4()}`;
}

export interface TemplateLineFormInput {
  name: string;
  amount: number;
  kind: TransactionKind;
  tagIds?: string[];
  savingsGoalId?: string | null;
  /** Absent with the `net_worth` flag off: the payload then carries no `assetId`. */
  assetId?: string | null;
  /** Absent with the `net_worth` flag off on an edit: the line keeps its account. */
  accountId?: string | null;
  originalAmount?: number;
  originalCurrency?: SupportedCurrency;
  targetCurrency?: SupportedCurrency;
  exchangeRate?: number;
}

type BulkMutationResult = TemplateLinesBulkOperationsResponse;

@Service({ autoProvided: false })
export class TemplateLineStore {
  readonly #budgetApi = inject(BudgetApi);
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);
  readonly #templateDetailsStore = inject(TemplateDetailsStore);
  readonly #logger = inject(Logger);
  // Nothing to fetch with the flag off: only the sections tell which accounts are separated.
  readonly #netWorth = inject(PostHogService).isFeatureEnabled(
    FEATURE_FLAGS.NET_WORTH,
  )
    ? injectNetWorthResource()
    : null;

  readonly #createMutation = cachedMutation<
    {
      templateId: string;
      tempId: string;
      payload: TemplateLineCreateWithoutTemplateId;
      propagateToBudgets: boolean;
    },
    BulkMutationResult,
    void
  >({
    cache: this.#budgetTemplatesApi.cache,
    invalidateKeys: () => [['templates']],
    mutationFn: ({ templateId, payload, propagateToBudgets }) =>
      this.#budgetTemplatesApi.bulkOperationsTemplateLines$(templateId, {
        create: [payload],
        update: [],
        delete: [],
        propagateToBudgets,
      }),
    onMutate: ({ tempId, payload }) => {
      this.#place(null, this.#buildOptimisticLine(tempId, payload));
    },
    onSuccess: (response, { tempId }) => {
      const created = response.data.created[0];
      if (!created) return;
      this.#place(tempId, created);
      this.#invalidateBudgetsIfPropagated(response.data.propagation);
    },
    onError: (err) => {
      this.#logger.error('Error creating template line:', err);
      this.#templateDetailsStore.reloadTemplateDetails();
    },
  });

  readonly #updateMutation = cachedMutation<
    {
      templateId: string;
      payload: TemplateLineUpdateWithId;
      propagateToBudgets: boolean;
    },
    BulkMutationResult,
    void
  >({
    cache: this.#budgetTemplatesApi.cache,
    invalidateKeys: () => [['templates']],
    mutationFn: ({ templateId, payload, propagateToBudgets }) =>
      this.#budgetTemplatesApi.bulkOperationsTemplateLines$(templateId, {
        create: [],
        update: [payload],
        delete: [],
        propagateToBudgets,
      }),
    onMutate: ({ payload }) => {
      const existing = this.#allLines().find((line) => line.id === payload.id);
      if (!existing) return;
      this.#place(payload.id, {
        ...existing,
        ...payload,
        updatedAt: new Date().toISOString(),
      });
    },
    onSuccess: (response, { payload }) => {
      const updated = response.data.updated.find(
        (line) => line.id === payload.id,
      );
      if (!updated) return;
      this.#place(updated.id, updated);
      this.#invalidateBudgetsIfPropagated(response.data.propagation);
    },
    onError: (err) => {
      this.#logger.error('Error updating template line:', err);
      this.#templateDetailsStore.reloadTemplateDetails();
    },
  });

  readonly #deleteMutation = cachedMutation<
    {
      templateId: string;
      lineId: string;
      propagateToBudgets: boolean;
    },
    BulkMutationResult,
    void
  >({
    cache: this.#budgetTemplatesApi.cache,
    invalidateKeys: () => [['templates']],
    mutationFn: ({ templateId, lineId, propagateToBudgets }) =>
      this.#budgetTemplatesApi.bulkOperationsTemplateLines$(templateId, {
        create: [],
        update: [],
        delete: [lineId],
        propagateToBudgets,
      }),
    onMutate: ({ lineId }) => {
      this.#place(lineId, null);
    },
    onSuccess: (response) => {
      this.#invalidateBudgetsIfPropagated(response.data.propagation);
    },
    onError: (err) => {
      this.#logger.error('Error deleting template line:', err);
      this.#templateDetailsStore.reloadTemplateDetails();
    },
  });

  async createLine(
    templateId: string,
    input: TemplateLineFormInput,
    propagate: boolean,
  ): Promise<BulkMutationResult | undefined> {
    return this.#createMutation.mutate({
      templateId,
      tempId: generateTempId(),
      payload: this.#toCreatePayload(input),
      propagateToBudgets: propagate,
    });
  }

  async updateLine(
    templateId: string,
    lineId: string,
    input: TemplateLineFormInput,
    propagate: boolean,
  ): Promise<BulkMutationResult | undefined> {
    const payload: TemplateLineUpdateWithId = {
      id: lineId,
      name: input.name,
      amount: input.amount,
      kind: input.kind,
      tagIds: input.tagIds ?? [],
      savingsGoalId: input.savingsGoalId ?? null,
      ...(input.assetId !== undefined ? { assetId: input.assetId } : {}),
      ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
      ...this.#extractCurrencyFields(input),
    };

    return this.#updateMutation.mutate({
      templateId,
      payload,
      propagateToBudgets: propagate,
    });
  }

  async deleteLine(
    templateId: string,
    lineId: string,
    propagate: boolean,
  ): Promise<BulkMutationResult | undefined> {
    return this.#deleteMutation.mutate({
      templateId,
      lineId,
      propagateToBudgets: propagate,
    });
  }

  #invalidateBudgetsIfPropagated(
    propagation: TemplateLinesPropagationSummary | null,
  ): void {
    if (propagation?.mode === 'propagate') {
      this.#budgetApi.cache.invalidate(['budget']);
    }
  }

  #allLines(): TemplateLine[] {
    const current = this.#templateDetailsStore.rawDetails();
    return [
      ...(current?.transactions ?? []),
      ...(current?.separatedAccounts?.flatMap((section) => section.lines) ??
        []),
    ];
  }

  /**
   * Replaces the line `removeId` by `line`, in the section its account puts it
   * in: a separated line must not count in the template totals before the
   * reload.
   */
  #place(removeId: string | null, line: TemplateLine | null): void {
    const current = this.#templateDetailsStore.rawDetails();
    if (!current) return;
    const keep = (lines: TemplateLine[]) =>
      lines.filter((candidate) => candidate.id !== removeId);
    // A line that stays on its side keeps its position until the reload.
    const put = (
      lines: TemplateLine[],
      original: TemplateLine[],
      placed: TemplateLine,
    ) => {
      const index = original.findIndex(
        (candidate) => candidate.id === removeId,
      );
      lines.splice(index < 0 ? lines.length : index, 0, placed);
    };
    const assets = this.#netWorth?.value()?.assets ?? [];
    const sections = (current.separatedAccounts ?? []).map((section) => ({
      ...section,
      lines: keep(section.lines),
    }));
    const budgetLines = keep(current.transactions);

    if (line) {
      const separatedIds = new Set([
        ...separatedAccountIds(assets),
        ...sections.map((section) => section.accountId),
      ]);
      if (movementSide(line, separatedIds, new Map()) === 'budget') {
        put(budgetLines, current.transactions, line);
      } else {
        const accountId = line.accountId as string;
        const section = sections.find((s) => s.accountId === accountId);
        if (section) {
          put(
            section.lines,
            current.separatedAccounts?.find((s) => s.accountId === accountId)
              ?.lines ?? [],
            line,
          );
        } else {
          sections.push({
            accountId,
            accountName:
              assets.find((asset) => asset.id === accountId)?.name ?? '',
            lines: [line],
          });
          sections.sort((a, b) =>
            a.accountName.localeCompare(b.accountName, 'fr'),
          );
        }
      }
    }

    this.#templateDetailsStore.setDetails({
      ...current,
      transactions: budgetLines,
      separatedAccounts: sections.filter((section) => section.lines.length > 0),
    });
  }

  #buildOptimisticLine(
    tempId: string,
    payload: TemplateLineCreateWithoutTemplateId,
  ): TemplateLine {
    const now = new Date().toISOString();
    const template = this.#templateDetailsStore.template();
    return {
      id: tempId,
      templateId: template?.id ?? '',
      savingsGoalId: payload.savingsGoalId ?? null,
      assetId: payload.assetId ?? null,
      accountId: payload.accountId ?? null,
      name: payload.name,
      amount: payload.amount,
      kind: payload.kind,
      recurrence: payload.recurrence,
      description: payload.description,
      createdAt: now,
      updatedAt: now,
      originalAmount: payload.originalAmount ?? null,
      originalCurrency: payload.originalCurrency ?? null,
      targetCurrency: payload.targetCurrency ?? null,
      exchangeRate: payload.exchangeRate ?? null,
    };
  }

  #toCreatePayload(
    input: TemplateLineFormInput,
  ): TemplateLineCreateWithoutTemplateId {
    return {
      name: input.name,
      amount: input.amount,
      kind: input.kind,
      savingsGoalId: input.savingsGoalId ?? null,
      ...(input.assetId !== undefined ? { assetId: input.assetId } : {}),
      ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
      recurrence: 'fixed',
      description: '',
      tagIds: input.tagIds ?? [],
      ...this.#extractCurrencyFields(input),
    };
  }

  #extractCurrencyFields(
    input: TemplateLineFormInput,
  ): Partial<TemplateLineCreateWithoutTemplateId> {
    if (
      input.originalAmount == null ||
      input.originalCurrency == null ||
      input.targetCurrency == null ||
      input.exchangeRate == null
    ) {
      return {};
    }
    return {
      originalAmount: input.originalAmount,
      originalCurrency: input.originalCurrency,
      targetCurrency: input.targetCurrency,
      exchangeRate: input.exchangeRate,
    };
  }
}
