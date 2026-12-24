import { inject, Service } from '@angular/core';
import { HttpParams } from '@angular/common/http';
import {
  ANALYTICS_EVENTS,
  type TransactionCreate,
  type TransactionSearchQuery,
  type TransactionUpdate,
  transactionCreateSchema,
  transactionExistsResponseSchema,
  transactionPostponeResponseSchema,
  transactionResponseSchema,
  transactionSearchResponseSchema,
  transactionUpdateSchema,
} from 'pulpe-shared';
import { map, tap, type Observable } from 'rxjs';
import { ApiClient } from '@core/api/api-client';
import { PostHogService } from '@core/analytics/posthog';

@Service()
export class TransactionApi {
  readonly #api = inject(ApiClient);
  readonly #postHog = inject(PostHogService);

  create$(transaction: TransactionCreate) {
    return this.#api
      .post$(
        '/transactions',
        transaction,
        transactionResponseSchema,
        transactionCreateSchema,
      )
      .pipe(
        tap(({ data }) =>
          this.#postHog.captureEvent(ANALYTICS_EVENTS.TRANSACTION_CREATED, {
            type: data.kind,
          }),
        ),
      );
  }

  hasTransaction$(): Observable<boolean> {
    return this.#api
      .get$('/transactions/exists', transactionExistsResponseSchema)
      .pipe(map((response) => response.hasTransaction));
  }

  findOne$(id: string) {
    return this.#api.get$(`/transactions/${id}`, transactionResponseSchema);
  }

  update$(id: string, transaction: TransactionUpdate) {
    return this.#api.patch$(
      `/transactions/${id}`,
      transaction,
      transactionResponseSchema,
      transactionUpdateSchema,
    );
  }

  remove$(id: string): Observable<void> {
    return this.#api.deleteVoid$(`/transactions/${id}`);
  }

  toggleCheck$(id: string) {
    return this.#api.post$(
      `/transactions/${id}/toggle-check`,
      {},
      transactionResponseSchema,
    );
  }

  postpone$(id: string) {
    return this.#api.post$(
      `/transactions/${id}/postpone`,
      {},
      transactionPostponeResponseSchema,
    );
  }

  search$(filters: TransactionSearchQuery) {
    let params = new HttpParams();
    if (filters.q) params = params.set('q', filters.q);
    for (const year of filters.years ?? []) {
      params = params.append('years', year.toString());
    }
    for (const tagId of filters.tagIds ?? []) {
      params = params.append('tagIds', tagId);
    }
    return this.#api.get$(
      `/transactions/search?${params.toString()}`,
      transactionSearchResponseSchema,
    );
  }
}
