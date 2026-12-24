import { inject, Service } from '@angular/core';
import { type Observable } from 'rxjs';
import {
  type BudgetTemplateCreate,
  budgetTemplateCreateSchema,
  type BudgetTemplateCreateResponse,
  type BudgetTemplateListResponse,
  type BudgetTemplateResponse,
  type BudgetTemplateDeleteResponse,
  type TemplateLinesResponse,
  type TemplateLinesBulkOperations,
  templateLinesBulkOperationsSchema,
  type TemplateLinesBulkOperationsResponse,
  type TemplateUsageResponse,
  budgetTemplateListResponseSchema,
  budgetTemplateResponseSchema,
  budgetTemplateCreateResponseSchema,
  budgetTemplateDeleteResponseSchema,
  templateLinesResponseSchema,
  templateLinesBulkOperationsResponseSchema,
  templateUsageResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';

@Service()
export class BudgetTemplatesApi {
  readonly #api = inject(ApiClient);

  getAll$(): Observable<BudgetTemplateListResponse> {
    return this.#api.get$(
      '/budget-templates',
      budgetTemplateListResponseSchema,
    );
  }

  getById$(id: string): Observable<BudgetTemplateResponse> {
    return this.#api.get$(
      `/budget-templates/${id}`,
      budgetTemplateResponseSchema,
    );
  }

  create$(
    template: BudgetTemplateCreate,
  ): Observable<BudgetTemplateCreateResponse> {
    return this.#api.post$(
      '/budget-templates',
      template,
      budgetTemplateCreateResponseSchema,
      budgetTemplateCreateSchema,
    );
  }

  getTemplateTransactions$(
    templateId: string,
  ): Observable<TemplateLinesResponse> {
    return this.#api.get$(
      `/budget-templates/${templateId}/lines`,
      templateLinesResponseSchema,
    );
  }

  bulkOperationsTemplateLines$(
    templateId: string,
    bulkOperations: TemplateLinesBulkOperations,
  ): Observable<TemplateLinesBulkOperationsResponse> {
    return this.#api.post$(
      `/budget-templates/${templateId}/lines/bulk-operations`,
      bulkOperations,
      templateLinesBulkOperationsResponseSchema,
      templateLinesBulkOperationsSchema,
    );
  }

  delete$(id: string): Observable<BudgetTemplateDeleteResponse> {
    return this.#api.delete$(
      `/budget-templates/${id}`,
      budgetTemplateDeleteResponseSchema,
    );
  }

  checkUsage$(id: string): Observable<TemplateUsageResponse> {
    return this.#api.get$(
      `/budget-templates/${id}/usage`,
      templateUsageResponseSchema,
    );
  }
}
