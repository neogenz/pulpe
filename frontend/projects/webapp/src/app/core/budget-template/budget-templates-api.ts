import { inject, Service } from '@angular/core';
import {
  type BudgetTemplateCreate,
  budgetTemplateCreateSchema,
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

@Service()
export class BudgetTemplatesApi {
  readonly #api = inject(ApiClient);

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
