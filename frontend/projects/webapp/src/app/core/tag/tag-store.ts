import { Service, computed, inject } from '@angular/core';
import {
  API_ERROR_CODES,
  type Tag,
  type TagCreate,
  type TagDeleteResponse,
  type TagListResponse,
  type TagResponse,
} from 'pulpe-shared';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom, map } from 'rxjs';
import { cachedMutation, cachedResource } from 'ngx-ziflux';
import { TagApi } from '@core/tag/tag-api';
import { Logger } from '@core/logging/logger';
import { isApiError } from '@core/api/api-error';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';
import { BudgetApi } from '@core/budget';
import { BudgetTemplatesApi } from '@core/budget-template';

/**
 * Shared store for user-owned tags (PUL-18). Tags are cross-feature metadata
 * attached to transactions, so this store is a root singleton (unlike the
 * route-scoped feature stores) and is consumed by the reusable tag picker.
 */
@Service()
export class TagStore {
  readonly #tagApi = inject(TagApi);
  readonly #logger = inject(Logger);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);
  readonly #transloco = inject(TranslocoService);
  readonly #budgetApi = inject(BudgetApi);
  readonly #budgetTemplatesApi = inject(BudgetTemplatesApi);

  readonly tags = cachedResource({
    cache: this.#tagApi.cache,
    cacheKey: ['tags', 'list'],
    loader: () =>
      this.#tagApi
        .getAll$()
        .pipe(map((response) => this.#extractTags(response))),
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

  readonly #createTagMutation = cachedMutation<TagCreate, TagResponse, void>({
    cache: this.#tagApi.cache,
    mutationFn: (tag) => this.#tagApi.create$(tag),
    invalidateKeys: () => [['tags']],
    onSuccess: (response) => {
      this.tags.update((tags) => [...(tags ?? []), response.data]);
    },
  });

  readonly #renameTagMutation = cachedMutation<
    { id: string; name: string },
    TagResponse,
    void
  >({
    cache: this.#tagApi.cache,
    mutationFn: ({ id, name }) => this.#tagApi.update$(id, { name }),
    invalidateKeys: () => [['tags']],
    onSuccess: ({ data }) => {
      this.tags.update((tags) =>
        (tags ?? []).map((tag) => (tag.id === data.id ? data : tag)),
      );
    },
  });

  readonly #deleteTagMutation = cachedMutation<string, TagDeleteResponse, void>(
    {
      cache: this.#tagApi.cache,
      mutationFn: (id) => this.#tagApi.delete$(id),
      invalidateKeys: () => [['tags']],
      onSuccess: (_response, id) => {
        this.tags.update((tags) => (tags ?? []).filter((tag) => tag.id !== id));
      },
    },
  );

  /**
   * Loads tags on demand for non-reactive consumers (e.g. Excel export) that
   * read `tagNameById()` synchronously. No-op once a value is cached.
   */
  async ensureLoaded(): Promise<void> {
    if (this.tags.hasValue()) return;
    const response = await firstValueFrom(this.#tagApi.getAll$());
    this.tags.set(this.#extractTags(response));
  }

  async addTag(name: string): Promise<{ tag?: Tag; error?: string }> {
    const result = await this.#createTagMutation.mutate({ name });
    if (result) return { tag: result.data };
    return {
      error: this.#failureReason(
        'Tag creation failed',
        this.#createTagMutation.error(),
      ),
    };
  }

  /** `null` once renamed, otherwise the reason to show. */
  async renameTag(id: string, name: string): Promise<string | null> {
    const result = await this.#renameTagMutation.mutate({ id, name });
    if (result) return null;
    return this.#failureReason(
      'Tag rename failed',
      this.#renameTagMutation.error(),
    );
  }

  /** `null` once deleted, otherwise the reason to show. */
  async deleteTag(id: string): Promise<string | null> {
    const result = await this.#deleteTagMutation.mutate(id);
    if (!result) {
      return this.#failureReason(
        'Tag deletion failed',
        this.#deleteTagMutation.error(),
      );
    }
    // Cached lines still carry the id and would send it back on their next
    // edit, which the server refuses. Not in `onSuccess`: it is skipped when a
    // later deletion starts before this one answers.
    this.#budgetApi.cache.invalidate(['budget']);
    this.#budgetTemplatesApi.cache.invalidate(['templates']);
    return null;
  }

  #failureReason(context: string, error: unknown): string {
    this.#logger.error(context, error);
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
    return isApiError(error)
      ? this.#errorLocalizer.localizeApiError(error)
      : this.#transloco.translate('apiError.generic');
  }

  #extractTags(response: TagListResponse): Tag[] {
    return Array.isArray(response.data) ? response.data : [];
  }
}
