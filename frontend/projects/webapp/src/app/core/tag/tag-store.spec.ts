import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { of, Subject, throwError } from 'rxjs';
import { provideZonelessChangeDetection } from '@angular/core';
import { TagStore } from './tag-store';
import { TagApi } from './tag-api';
import { Logger } from '@core/logging/logger';
import type { Tag } from 'pulpe-shared';
import { createMockDataCache } from '@core/testing';
import { ApiClient } from '@core/api/api-client';
import { ApiError } from '@core/api/api-error';
import { BudgetApi } from '@core/budget';
import { BudgetTemplatesApi } from '@core/budget-template';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

const mockCache = createMockDataCache();
const budgetCache = createMockDataCache();
const templatesCache = createMockDataCache();

const duplicate = () =>
  throwError(
    () => new ApiError('Conflict', 'ERR_TAG_ALREADY_EXISTS', 409, undefined),
  );

const mockTags: Tag[] = [
  {
    id: 'tag-1',
    userId: 'user-1',
    name: 'Courses',
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'tag-2',
    userId: 'user-1',
    name: 'Loisirs',
    createdAt: '2024-01-02T00:00:00.000Z',
    updatedAt: '2024-01-02T00:00:00.000Z',
  },
];

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

describe('TagStore', () => {
  let store: TagStore;
  let mockApi: Partial<TagApi>;

  beforeEach(() => {
    mockCache.version.set(0);
    mockCache._dataVersion.set(0);
    mockCache.get.mockReturnValue(null);
    mockCache.set.mockClear();
    budgetCache.invalidate.mockClear();
    templatesCache.invalidate.mockClear();
    mockCache.invalidate.mockClear();
    mockCache.clear.mockReset();
    mockCache.clear.mockImplementation(() => {
      mockCache.version.update((version) => version + 1);
      mockCache._dataVersion.update((version) => version + 1);
    });
    mockCache.deduplicate.mockImplementation(
      (_key: string[], fn: () => Promise<unknown>) => fn(),
    );

    mockApi = {
      getAll$: vi.fn().mockReturnValue(of({ data: mockTags, success: true })),
      create$: vi.fn(),
      update$: vi.fn(),
      delete$: vi.fn(),
      cache: mockCache as unknown as TagApi['cache'],
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        TagStore,
        { provide: TagApi, useValue: mockApi },
        { provide: BudgetApi, useValue: { cache: budgetCache } },
        { provide: BudgetTemplatesApi, useValue: { cache: templatesCache } },
        { provide: Logger, useValue: { error: vi.fn() } },
      ],
    });

    store = TestBed.inject(TagStore);
  });

  describe('tags list', () => {
    it('should load tags from the API', async () => {
      await settle();

      expect(store.tags.value()).toEqual(mockTags);
    });

    it('should expose a tag-name-by-id lookup', async () => {
      await settle();

      expect(store.tagNameById().get('tag-1')).toBe('Courses');
      expect(store.tagNameById().get('tag-2')).toBe('Loisirs');
    });

    it('should reload the root resource after the tags cache is cleared', async () => {
      await settle();
      const nextSessionTags = [
        {
          ...mockTags[0],
          id: 'tag-session-b',
          userId: 'user-2',
          name: 'Session B',
        },
      ];
      vi.mocked(mockApi.getAll$!).mockReturnValue(
        of({ data: nextSessionTags, success: true }),
      );

      mockCache.clear();
      await settle();

      expect(mockApi.getAll$).toHaveBeenCalledTimes(2);
      expect(store.tags.value()).toEqual(nextSessionTags);
      expect(store.tagNameById().has('tag-1')).toBe(false);
    });
  });

  describe('addTag', () => {
    it('should create a tag and append it to the list', async () => {
      const created: Tag = {
        id: 'tag-3',
        userId: 'user-1',
        name: 'Santé',
        createdAt: '2024-01-03T00:00:00.000Z',
        updatedAt: '2024-01-03T00:00:00.000Z',
      };
      mockApi.create$ = vi
        .fn()
        .mockReturnValue(of({ data: created, success: true }));

      await settle();

      const result = await store.addTag('Santé');

      expect(result).toEqual({ tag: created });
      expect(mockApi.create$).toHaveBeenCalledWith({ name: 'Santé' });
      expect(store.tags.value()?.some((tag) => tag.id === 'tag-3')).toBe(true);
    });

    it('should return the reason and keep the list when the name is taken', async () => {
      mockApi.create$ = vi.fn().mockReturnValue(duplicate());
      await settle();

      const result = await store.addTag('courses');

      expect(result).toEqual({ error: 'Un tag porte déjà ce nom' });
      expect(store.tags.value()).toEqual(mockTags);
    });

    it('should fall back to the generic reason for an unknown failure', async () => {
      mockApi.create$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('boom')));
      await settle();

      const result = await store.addTag('Courses');

      expect(result.error).toBe(
        TestBed.inject(TranslocoService).translate('apiError.generic'),
      );
    });
  });

  describe('renameTag', () => {
    it('should show the new name in the list and the lookup', async () => {
      const renamed = { ...mockTags[0], name: 'Sorties' };
      vi.mocked(mockApi.update$!).mockReturnValue(
        of({ data: renamed, success: true }),
      );
      await settle();

      const failure = await store.renameTag('tag-1', 'Sorties');

      expect(failure).toBeNull();
      expect(mockApi.update$).toHaveBeenCalledWith('tag-1', {
        name: 'Sorties',
      });
      expect(store.tags.value()).toEqual([renamed, mockTags[1]]);
      expect(store.tagNameById().get('tag-1')).toBe('Sorties');
    });

    it('should return the reason and keep the list when the name is taken', async () => {
      vi.mocked(mockApi.update$!).mockReturnValue(duplicate());
      await settle();

      const failure = await store.renameTag('tag-1', 'loisirs');

      expect(failure).toBe('Un tag porte déjà ce nom');
      expect(store.tags.value()).toEqual(mockTags);
    });
  });

  describe('deleteTag', () => {
    const deleted = of({ success: true as const, message: 'Tag deleted' });

    it('should drop the tag and the caches that still carry its id', async () => {
      vi.mocked(mockApi.delete$!).mockReturnValue(deleted);
      await settle();

      const failure = await store.deleteTag('tag-1');

      expect(failure).toBeNull();
      expect(store.tags.value()).toEqual([mockTags[1]]);
      expect(budgetCache.invalidate).toHaveBeenCalledWith(['budget']);
      expect(templatesCache.invalidate).toHaveBeenCalledWith(['templates']);
    });

    it('should return the reason and keep everything when refused', async () => {
      vi.mocked(mockApi.delete$!).mockReturnValue(
        throwError(() => new Error('boom')),
      );
      await settle();

      const failure = await store.deleteTag('tag-1');

      expect(failure).toBeTruthy();
      expect(store.tags.value()).toEqual(mockTags);
      expect(budgetCache.invalidate).not.toHaveBeenCalled();
      expect(templatesCache.invalidate).not.toHaveBeenCalled();
    });
  });
});

describe('TagStore over the real tags cache', () => {
  const TEN_MINUTES_MS = 10 * 60 * 1000;

  let store: TagStore;
  let serverTags: Tag[];
  const deleteRequest = vi.fn();
  const renameRequest = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    serverTags = mockTags;
    deleteRequest.mockReset();
    budgetCache.invalidate.mockClear();
    templatesCache.invalidate.mockClear();

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        {
          provide: ApiClient,
          useValue: {
            get$: () => of({ data: serverTags, success: true }),
            delete$: deleteRequest,
            patch$: renameRequest,
          },
        },
        { provide: BudgetApi, useValue: { cache: budgetCache } },
        { provide: BudgetTemplatesApi, useValue: { cache: templatesCache } },
        { provide: Logger, useValue: { error: vi.fn() } },
      ],
    });

    store = TestBed.inject(TagStore);
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should keep the other tags when the list was loaded more than ten minutes ago', async () => {
    deleteRequest.mockImplementation(() => {
      serverTags = [mockTags[1]];
      return of({ success: true, message: 'Tag deleted' });
    });
    vi.setSystemTime(Date.now() + TEN_MINUTES_MS + 1);

    const failure = await store.deleteTag('tag-1');

    expect(failure).toBeNull();
    expect(store.tags.value()).toEqual([mockTags[1]]);
    await settle();
    expect(store.tags.value()).toEqual([mockTags[1]]);
  });

  it.each([
    ['ERR_TAG_NOT_FOUND', 404],
    ['ERR_TAG_ALREADY_EXISTS', 409],
  ])(
    'should catch up with another device after a %s refusal, the old list staying on screen',
    async (code, status) => {
      renameRequest.mockImplementation(() => {
        serverTags = [mockTags[1]];
        return throwError(() => new ApiError('', code, status, undefined));
      });
      vi.setSystemTime(Date.now() + TEN_MINUTES_MS + 1);

      expect(await store.renameTag('tag-1', 'Sorties')).toBeTruthy();
      expect(store.tags.value()).toEqual(mockTags);
      await settle();
      expect(store.tags.value()).toEqual([mockTags[1]]);
    },
  );

  it('should still clean up a deletion that a later one overtook', async () => {
    const first = new Subject<{ success: true; message: string }>();
    const second = new Subject<{ success: true; message: string }>();
    deleteRequest.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const firstDeletion = store.deleteTag('tag-1');
    const secondDeletion = store.deleteTag('tag-2');
    serverTags = [mockTags[1]];
    first.next({ success: true, message: 'Tag deleted' });
    second.error(new Error('boom'));

    expect(await firstDeletion).toBeNull();
    expect(await secondDeletion).toBeTruthy();
    await settle();
    expect(store.tags.value()).toEqual([mockTags[1]]);
    expect(budgetCache.invalidate).toHaveBeenCalledWith(['budget']);
    expect(templatesCache.invalidate).toHaveBeenCalledWith(['templates']);
  });
});
