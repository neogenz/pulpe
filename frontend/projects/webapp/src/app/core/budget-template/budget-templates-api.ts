import { inject, Service } from '@angular/core';
import {
  type BudgetTemplateCreate,
  budgetTemplateCreateSchema,
  type BudgetTemplateCreateFromOnboarding,
  budgetTemplateCreateFromOnboardingSchema,
  type BudgetTemplateUpdate,
  budgetTemplateUpdateSchema,
  type TemplateLinesBulkOperations,
  templateLinesBulkOperationsSchema,
  budgetTemplateListResponseSchema,
  budgetTemplateResponseSchema,
  budgetTemplateCreateResponseSchema,
  templateLinesResponseSchema,
  templateLinesBulkOperationsResponseSchema,
  templateUsageResponseSchema,
  deleteResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { DataCache } from 'ngx-ziflux';

@Service()
export class BudgetTemplatesApi {
  readonly #api = inject(ApiClient);
  readonly cache = new DataCache({
    name: 'templates',
    staleTime: 30_000,
    expireTime: 300_000,
  });

  clearCache(): void {
    this.cache.clear();
  }

  getAll$() {
    return this.#api.get$(
      '/budget-templates',
      budgetTemplateListResponseSchema,
    );
  }

  getById$(id: string) {
    return this.#api.get$(
      `/budget-templates/${id}`,
      budgetTemplateResponseSchema,
    );
  }

  create$(template: BudgetTemplateCreate) {
    return this.#api.post$(
      '/budget-templates',
      template,
      budgetTemplateCreateResponseSchema,
      budgetTemplateCreateSchema,
    );
  }

  createFromOnboarding$(onboardingData: BudgetTemplateCreateFromOnboarding) {
    return this.#api.post$(
      '/budget-templates/from-onboarding',
      onboardingData,
      budgetTemplateCreateResponseSchema,
      budgetTemplateCreateFromOnboardingSchema,
    );
  }

  update$(id: string, updates: BudgetTemplateUpdate) {
    return this.#api.patch$(
      `/budget-templates/${id}`,
      updates,
      budgetTemplateResponseSchema,
      budgetTemplateUpdateSchema,
    );
  }

  getTemplateTransactions$(templateId: string) {
    return this.#api.get$(
      `/budget-templates/${templateId}/lines`,
      templateLinesResponseSchema,
    );
  }

  bulkOperationsTemplateLines$(
    templateId: string,
    bulkOperations: TemplateLinesBulkOperations,
  ) {
    return this.#api.post$(
      `/budget-templates/${templateId}/lines/bulk-operations`,
      bulkOperations,
      templateLinesBulkOperationsResponseSchema,
      templateLinesBulkOperationsSchema,
    );
  }

  delete$(id: string) {
    return this.#api.delete$(`/budget-templates/${id}`, deleteResponseSchema);
  }

  checkUsage$(id: string) {
    return this.#api.get$(
      `/budget-templates/${id}/usage`,
      templateUsageResponseSchema,
    );
  }
}
