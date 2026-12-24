import { Service, computed, inject } from '@angular/core';
import { API_ERROR_CODES, type Tag } from 'pulpe-shared';
import { firstValueFrom, map, type Observable } from 'rxjs';
import { cachedResource } from 'ngx-ziflux';
import { TagApi } from '@core/tag/tag-api';
import { Logger } from '@core/logging/logger';
import { isApiError } from '@core/api/api-error';
import { MoneyCache } from '@core/cache/money-cache';

/**
 * Shared store for user-owned tags (PUL-18). Tags are cross-feature metadata
 * attached to transactions, so this store is a root singleton (unlike the
 * route-scoped feature stores) and is consumed by the reusable tag picker.
 */
@Service()
export class TagStore {
  readonly #tagApi = inject(TagApi);
  readonly #logger = inject(Logger);
  readonly #moneyCache = inject(MoneyCache);

  readonly tags = cachedResource({
    cache: this.#tagApi.cache,
    cacheKey: ['tags', 'list'],
    loader: () => this.#tagApi.getAll$().pipe(map((response) => response.data)),
  });

  readonly tagNameById = computed(() => {
    const byId = new Map<string, string>();
    for (const tag of this.tags.value() ?? []) {
      byId.set(tag.id, tag.name);
    }
    return byId;
  });

  /**
   * Resolves tag ids to display names, dropping ids with no known tag. Reads
   * the `tagNameById` signal, so callers wrapping this in a `computed` stay
   * reactive to tag creation/rename. Shared by every tag-display surface
   * (rows, tiles, detail sheets) so the id->name lookup lives in one place.
   */
  resolveNames(tagIds: readonly string[] | undefined): string[] {
    if (!tagIds?.length) return [];
    const nameById = this.tagNameById();
    return tagIds
      .map((id) => nameById.get(id))
      .filter((name): name is string => !!name);
  }

  /**
   * Loads tags on demand for non-reactive consumers (e.g. Excel export) that
   * read `tagNameById()` synchronously. No-op once a value is cached.
   */
  async ensureLoaded(): Promise<void> {
    if (this.tags.hasValue()) return;
    const response = await firstValueFrom(this.#tagApi.getAll$());
    this.tags.set(response.data);
  }

  async addTag(name: string): Promise<Tag> {
    const { data } = await this.#send(
      'Tag creation failed',
      this.#tagApi.create$({ name }),
    );
    this.tags.update((tags) => [...(tags ?? []), data]);
    this.#tagApi.cache.invalidate(['tags']);
    return data;
  }

  async renameTag(id: string, name: string): Promise<void> {
    const { data } = await this.#send(
      'Tag rename failed',
      this.#tagApi.update$(id, { name }),
    );
    this.tags.update((tags) =>
      (tags ?? []).map((tag) => (tag.id === id ? data : tag)),
    );
    this.#tagApi.cache.invalidate(['tags']);
  }

  async deleteTag(id: string): Promise<void> {
    await this.#send('Tag deletion failed', this.#tagApi.delete$(id));
    this.tags.update((tags) => (tags ?? []).filter((tag) => tag.id !== id));
    this.#tagApi.cache.invalidate(['tags']);
    // Cached lines still carry the id and would send it back on their next
    // edit, which the server refuses.
    this.#moneyCache.written();
  }

  async #send<T>(failureLog: string, request: Observable<T>): Promise<T> {
    try {
      return await firstValueFrom(request);
    } catch (error) {
      this.#logger.error(failureLog, error);
      this.#reloadIfOutdated(error);
      throw error;
    }
  }

  #reloadIfOutdated(error: unknown): void {
    // The list shown is out of date when another device took this name or
    // deleted this tag.
    if (
      isApiError(error) &&
      (error.code === API_ERROR_CODES.TAG_ALREADY_EXISTS ||
        error.code === API_ERROR_CODES.TAG_NOT_FOUND)
    ) {
      // Not `invalidate`: it empties a list loaded more than 10 minutes ago.
      this.tags.reload();
    }
  }
}
