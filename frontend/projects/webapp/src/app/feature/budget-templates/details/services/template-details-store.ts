import { inject, Service, signal, computed } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { cachedResource } from 'ngx-ziflux';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { MoneyCache } from '@core/cache/money-cache';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { Logger } from '@core/logging/logger';
import { injectSavingsGoalListResource } from '@core/savings-goal/savings-goal-resources';
import {
  type BudgetTemplateResponse,
  type SeparatedTemplateLines,
  type SupportedCurrency,
  type TemplateLine,
  type TemplateLineCreateWithoutTemplateId,
  type TemplateLinesBulkOperations,
  type TemplateLinesBulkOperationsResponse,
  type TemplateLinesPropagationSummary,
  type TransactionKind,
  BudgetFormulas,
  movementSide,
  separatedAccountIds,
} from 'pulpe-shared';
import { v4 as uuidv4 } from 'uuid';

// The server gives the real id: a client id here would never match the saved line.
const TEMP_ID_PREFIX = 'temp-';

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

export interface BudgetTemplateDetailViewModel {
  template: BudgetTemplateResponse['data'];
  transactions: TemplateLine[];
  separatedAccounts?: SeparatedTemplateLines[];
}

@Service({ autoProvided: false })
export class TemplateDetailsStore {
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);
  readonly #cache = inject(MoneyCache);
  readonly #logger = inject(Logger);
  // Nothing to fetch with the flag off: only the sections tell which accounts are separated.
  readonly #netWorth = injectNetWorthResource();

  readonly #templateId = signal<string | null>(null);

  readonly #templateDetailsResource = cachedResource<
    BudgetTemplateDetailViewModel,
    { templateId: string }
  >({
    cache: this.#cache,
    cacheKey: (params) => ['templates', 'details', params.templateId],
    params: () => {
      const id = this.#templateId();
      return id ? { templateId: id } : undefined;
    },
    loader: async ({ params: { templateId } }) => {
      const [template, lines] = await Promise.all([
        firstValueFrom(this.#budgetTemplatesApi.getById$(templateId)),
        firstValueFrom(
          this.#budgetTemplatesApi.getTemplateTransactions$(templateId),
        ),
      ]);
      return {
        template: template.data,
        transactions: lines.data,
        separatedAccounts: lines.separatedAccounts,
      };
    },
  });

  readonly #savingsGoalsResource = injectSavingsGoalListResource();

  readonly templateDetails = computed(
    () => this.#templateDetailsResource.value() ?? null,
  );
  readonly isLoading = this.#templateDetailsResource.isInitialLoading;
  readonly hasValue = computed(() => this.#templateDetailsResource.hasValue());
  readonly error = this.#templateDetailsResource.error;

  readonly template = computed(() => this.templateDetails()?.template ?? null);
  readonly templateLines = computed(
    () => this.templateDetails()?.transactions ?? [],
  );
  readonly separatedAccounts = computed(
    () => this.templateDetails()?.separatedAccounts ?? [],
  );
  /** Both sides, for what looks a line up by id. */
  readonly allLines = computed(() => [
    ...this.templateLines(),
    ...this.separatedAccounts().flatMap((section) => section.lines),
  ]);
  readonly savingsGoalNameById = computed<ReadonlyMap<string, string>>(
    () =>
      new Map(
        (this.#savingsGoalsResource.value() ?? []).map((goal) => [
          goal.id,
          goal.name,
        ]),
      ),
  );

  // Budget side only: separated lines never count in the template's totals.
  readonly totals = computed(() => {
    const lines = this.templateLines();
    return {
      income: BudgetFormulas.calculateTotalIncome(lines),
      expense: BudgetFormulas.calculateTotalExpenseOnly(lines),
      savings: BudgetFormulas.calculateTotalSavings(lines),
    };
  });

  readonly netBalance = computed(() => {
    const t = this.totals();
    return t.income - t.expense - t.savings;
  });

  initializeTemplateId(id: string): void {
    this.#templateId.set(id);
  }

  reloadTemplateDetails(): void {
    this.#templateDetailsResource.reload();
  }

  async createLine(
    input: TemplateLineFormInput,
    propagateToBudgets: boolean,
  ): Promise<TemplateLinesPropagationSummary | null> {
    const payload = {
      ...this.#toPayload(input),
      recurrence: 'fixed',
      description: '',
    } as const;
    const tempId = `${TEMP_ID_PREFIX}${uuidv4()}`;
    this.#place(null, this.#toOptimisticLine(tempId, payload));
    const { created, propagation } = await this.#send(
      'Error creating template line:',
      { create: [payload], propagateToBudgets },
    );
    if (created[0]) this.#place(tempId, created[0]);
    this.#cache.written();
    return propagation;
  }

  async updateLine(
    lineId: string,
    input: TemplateLineFormInput,
    propagateToBudgets: boolean,
  ): Promise<TemplateLinesPropagationSummary | null> {
    const payload = { id: lineId, ...this.#toPayload(input) };
    const existing = this.allLines().find((line) => line.id === lineId);
    if (existing) {
      this.#place(lineId, {
        ...existing,
        ...payload,
        updatedAt: new Date().toISOString(),
      });
    }
    const { updated, propagation } = await this.#send(
      'Error updating template line:',
      { update: [payload], propagateToBudgets },
    );
    const saved = updated.find((line) => line.id === lineId);
    if (saved) this.#place(lineId, saved);
    this.#cache.written();
    return propagation;
  }

  async deleteLine(
    lineId: string,
    propagateToBudgets: boolean,
  ): Promise<TemplateLinesPropagationSummary | null> {
    this.#place(lineId, null);
    const { propagation } = await this.#send('Error deleting template line:', {
      delete: [lineId],
      propagateToBudgets,
    });
    this.#cache.written();
    return propagation;
  }

  async #send(
    failureLog: string,
    operations: Partial<TemplateLinesBulkOperations>,
  ): Promise<TemplateLinesBulkOperationsResponse['data']> {
    const templateId = this.#templateId();
    if (!templateId) throw new Error('No template is open');
    try {
      const { data } = await firstValueFrom(
        this.#budgetTemplatesApi.bulkOperationsTemplateLines$(templateId, {
          create: [],
          update: [],
          delete: [],
          propagateToBudgets: false,
          ...operations,
        }),
      );
      return data;
    } catch (error) {
      this.#logger.error(failureLog, error);
      this.reloadTemplateDetails();
      throw error;
    }
  }

  /**
   * Replaces the line `removeId` by `line`, in the section its account puts it
   * in: a separated line must not count in the template totals before the
   * reload.
   */
  #place(removeId: string | null, line: TemplateLine | null): void {
    const current = this.#templateDetailsResource.value();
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
    const assets = this.#netWorth.value()?.assets ?? [];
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

    this.#templateDetailsResource.set({
      ...current,
      transactions: budgetLines,
      separatedAccounts: sections.filter((section) => section.lines.length > 0),
    });
  }

  #toOptimisticLine(
    id: string,
    payload: TemplateLineCreateWithoutTemplateId,
  ): TemplateLine {
    const now = new Date().toISOString();
    return {
      savingsGoalId: null,
      assetId: null,
      accountId: null,
      originalAmount: null,
      originalCurrency: null,
      targetCurrency: null,
      exchangeRate: null,
      ...payload,
      id,
      templateId: this.#templateId() ?? '',
      createdAt: now,
      updatedAt: now,
    };
  }

  #toPayload(input: TemplateLineFormInput) {
    const { originalAmount, originalCurrency, targetCurrency, exchangeRate } =
      input;
    const isConverted =
      originalAmount != null &&
      originalCurrency != null &&
      targetCurrency != null &&
      exchangeRate != null;
    return {
      name: input.name,
      amount: input.amount,
      kind: input.kind,
      tagIds: input.tagIds ?? [],
      savingsGoalId: input.savingsGoalId ?? null,
      ...(input.assetId !== undefined && { assetId: input.assetId }),
      ...(input.accountId !== undefined && { accountId: input.accountId }),
      ...(isConverted && {
        originalAmount,
        originalCurrency,
        targetCurrency,
        exchangeRate,
      }),
    };
  }
}
