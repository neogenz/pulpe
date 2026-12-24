import { Service, computed, inject, signal } from '@angular/core';
import {
  type BudgetTemplateCreate,
  type BudgetTemplateCreateResponse,
  type TemplateUsageResponse,
} from 'pulpe-shared';
import { firstValueFrom } from 'rxjs';
import {
  BudgetTemplatesApi,
  injectTemplateListResource,
} from '@core/budget-template';
import { MoneyCache } from '@core/cache/money-cache';

@Service({ autoProvided: false })
export class BudgetTemplatesStore {
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);
  readonly #cache = inject(MoneyCache);

  readonly MAX_TEMPLATES = 5;

  readonly budgetTemplates = injectTemplateListResource();
  readonly #selectedTemplateId = signal<string | null>(null);
  readonly selectedTemplate = computed(() => {
    const id = this.#selectedTemplateId();
    if (!id) return null;
    return this.budgetTemplates.value()?.find((t) => t.id === id) ?? null;
  });

  readonly #templates = computed(() => this.budgetTemplates.value() ?? []);

  readonly templateCount = computed(() => this.#templates().length);

  readonly isTemplateLimitReached = computed(
    () => this.templateCount() >= this.MAX_TEMPLATES,
  );
  readonly remainingTemplates = computed(
    () => this.MAX_TEMPLATES - this.templateCount(),
  );
  readonly defaultBudgetTemplate = computed(
    () => this.#templates().find((t) => t.isDefault) ?? null,
  );

  refreshData(): void {
    this.budgetTemplates.reload();
  }

  selectTemplate(id: string): void {
    this.#selectedTemplateId.set(id);
  }

  async deleteTemplate(id: string): Promise<void> {
    await firstValueFrom(this.#budgetTemplatesApi.delete$(id));
    // Before the page goes back to the list, which paints its last known rows first.
    this.budgetTemplates.update((templates) =>
      (templates ?? []).filter((template) => template.id !== id),
    );
    this.#cache.written();
  }

  /** Never kept: it decides what can be deleted, and any budget created elsewhere changes it. */
  async checkUsage(templateId: string): Promise<TemplateUsageResponse['data']> {
    const { data } = await firstValueFrom(
      this.#budgetTemplatesApi.checkUsage$(templateId),
    );
    return data;
  }

  async addTemplate(
    template: BudgetTemplateCreate,
  ): Promise<BudgetTemplateCreateResponse['data']> {
    if (this.isTemplateLimitReached()) {
      throw new Error('Template limit reached');
    }

    const { data } = await firstValueFrom(
      this.#budgetTemplatesApi.create$(template),
    );
    this.budgetTemplates.update((templates) => [
      ...(templates ?? []),
      data.template,
    ]);
    this.#cache.set(['templates', 'details', data.template.id], {
      template: data.template,
      transactions: data.lines,
    });
    this.#cache.written();
    return data;
  }
}
