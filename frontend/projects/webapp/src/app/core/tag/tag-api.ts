import { inject, Service } from '@angular/core';
import {
  type TagCreate,
  type TagHistoryQuery,
  type TagUpdate,
  tagCreateSchema,
  tagHistoryResponseSchema,
  tagListResponseSchema,
  tagResponseSchema,
  tagUpdateSchema,
  deleteResponseSchema,
} from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { DataCache } from 'ngx-ziflux';

@Service()
export class TagApi {
  readonly #api = inject(ApiClient);
  readonly cache = new DataCache({
    name: 'tags',
    staleTime: 60_000,
    expireTime: 600_000,
  });

  clearCache(): void {
    this.cache.clear();
  }

  getAll$() {
    return this.#api.get$('/tags', tagListResponseSchema);
  }

  getHistory$(tagId: string, query: TagHistoryQuery) {
    const search = new URLSearchParams({
      months: String(query.months),
      endMonth: String(query.endMonth),
      endYear: String(query.endYear),
    });
    return this.#api.get$(
      `/tags/${encodeURIComponent(tagId)}/history?${search.toString()}`,
      tagHistoryResponseSchema,
    );
  }

  create$(tag: TagCreate) {
    return this.#api.post$('/tags', tag, tagResponseSchema, tagCreateSchema);
  }

  update$(id: string, tag: TagUpdate) {
    return this.#api.patch$(
      `/tags/${encodeURIComponent(id)}`,
      tag,
      tagResponseSchema,
      tagUpdateSchema,
    );
  }

  delete$(id: string) {
    return this.#api.delete$(
      `/tags/${encodeURIComponent(id)}`,
      deleteResponseSchema,
    );
  }
}
