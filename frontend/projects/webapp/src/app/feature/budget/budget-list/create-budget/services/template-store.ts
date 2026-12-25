import {
  Service,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  type BudgetCreate,
  type BudgetGenerate,
  type BudgetGenerateResponse,
  type BudgetTemplate,
  type TemplateLine,
  BudgetFormulas,
  type Budget,
} from 'pulpe-shared';
import { BudgetApi } from '@core/budget/budget-api';
import {
  BudgetTemplatesApi,
  injectTemplateListResource,
} from '@core/budget-template';
import { MoneyCache } from '@core/cache/money-cache';
import { Logger } from '@core/logging/logger';

interface TemplateTotals {
  income: number;
  /** Savings included: money put aside is money that leaves the month. */
  expenses: number;
  netBalance: number;
}

export interface TemplateViewModel extends TemplateTotals {
  template: BudgetTemplate;
  loading: boolean;
}

export function calculateTemplateTotals(lines: TemplateLine[]): TemplateTotals {
  const income = BudgetFormulas.calculateTotalIncome(lines);
  const expenses = BudgetFormulas.calculateTotalExpenses(lines);
  return { income, expenses, netBalance: income - expenses };
}

@Service({ autoProvided: false })
export class TemplateStore {
  readonly #budgetApi = inject(BudgetApi);
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);
  readonly #cache = inject(MoneyCache);
  readonly #logger = inject(Logger);

  readonly #templatesResource = injectTemplateListResource();

  // Sorted here because a template just created is added at the end of the cached list.
  readonly #sortedTemplates = computed(() =>
    (this.#templatesResource.value() ?? []).toSorted(
      (a, b) =>
        Number(b.isDefault ?? false) - Number(a.isDefault ?? false) ||
        Date.parse(b.createdAt) - Date.parse(a.createdAt),
    ),
  );
  readonly #selectedId = linkedSignal<string | null>(
    () => this.#sortedTemplates()[0]?.id ?? null,
  );
  readonly #totals = signal<Record<string, TemplateTotals>>({});

  readonly selectedTemplateId = this.#selectedId.asReadonly();
  readonly isLoading = this.#templatesResource.isInitialLoading;
  readonly error = this.#templatesResource.error;
  readonly templates = computed<TemplateViewModel[]>(() =>
    this.#sortedTemplates().map((template) => {
      const totals = this.#totals()[template.id];
      return {
        template,
        income: totals?.income ?? 0,
        expenses: totals?.expenses ?? 0,
        netBalance: totals?.netBalance ?? 0,
        loading: !totals,
      };
    }),
  );

  constructor() {
    effect(() => {
      const ids = this.#sortedTemplates().map(({ id }) => id);
      untracked(() => this.#loadTotals(ids));
    });
  }

  async loadTemplateLines(templateId: string): Promise<TemplateLine[]> {
    const cached = this.#cache.get<TemplateLine[]>([
      'templates',
      'lines',
      templateId,
    ]);
    if (cached?.fresh) return cached.data;

    const lines = await firstValueFrom(
      this.#budgetTemplatesApi
        .getTemplateTransactions$(templateId)
        .pipe(map((r) => r.data ?? [])),
    );
    this.#cache.set(['templates', 'lines', templateId], lines);
    return lines;
  }

  async #loadTotals(templateIds: string[]): Promise<void> {
    const toLoad = templateIds.filter((id) => !this.#totals()[id]);
    try {
      const totals = await Promise.all(
        toLoad.map(async (id) => [
          id,
          calculateTemplateTotals(await this.loadTemplateLines(id)),
        ]),
      );
      this.#totals.update((current) => ({
        ...current,
        ...Object.fromEntries(totals),
      }));
    } catch (error: unknown) {
      this.#logger.error('Failed to load template totals', error);
    }
  }

  selectTemplate(templateId: string): void {
    this.#selectedId.set(templateId);
  }

  reloadTemplates(): void {
    this.#templatesResource.reload();
  }

  async createBudget(data: BudgetCreate): Promise<Budget> {
    const budget = await firstValueFrom(this.#budgetApi.createBudget$(data));
    this.#cache.written();
    return budget;
  }

  async generateBudgets(data: BudgetGenerate): Promise<BudgetGenerateResponse> {
    const result = await firstValueFrom(this.#budgetApi.generateBudgets$(data));
    this.#cache.written();
    return result;
  }
}
