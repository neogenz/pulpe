import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { TagStore } from './tag-store';
import { TagApi } from './tag-api';
import { DataCache } from 'ngx-ziflux';
import type { Tag } from 'pulpe-shared';
import { ApiClient } from '@core/api/api-client';
import { ApiError } from '@core/api/api-error';
import { MoneyCache } from '@core/cache/money-cache';
import { settled } from '@app/testing/settled';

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

/** A cached budget and a cached template, whose lines may carry a tag id. */
const cacheMoney = () => {
  const cache = TestBed.inject(MoneyCache);
  const keys = [
    ['budget', 'details', 'b1'],
    ['templates', 'details', 't1'],
  ];
  for (const key of keys) cache.set(key, {});
  return () => keys.map((key) => cache.get(key)?.fresh);
};

describe('TagStore', () => {
  let store: TagStore;
  let mockApi: Partial<TagApi>;

  beforeEach(async () => {
    mockApi = {
      getAll$: vi.fn().mockReturnValue(of({ data: mockTags, success: true })),
      create$: vi.fn(),
      update$: vi.fn(),
      delete$: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        TagStore,
        {
          provide: TagApi,
          useFactory: () => Object.assign(mockApi, { cache: new DataCache() }),
        },
      ],
    });

    store = TestBed.inject(TagStore);
    await settled();
  });

  describe('tags list', () => {
    it('should load tags from the API', async () => {
      expect(store.tags.value()).toEqual(mockTags);
    });

    it('should expose a tag-name-by-id lookup', async () => {
      expect(store.tagNameById().get('tag-1')).toBe('Courses');
      expect(store.tagNameById().get('tag-2')).toBe('Loisirs');
    });

    it('should reload the root resource after the tags cache is cleared', async () => {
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

      mockApi.cache?.clear();
      await settled();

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

      expect(await store.addTag('Santé')).toEqual(created);
      expect(mockApi.create$).toHaveBeenCalledWith({ name: 'Santé' });
      expect(store.tags.value()?.some((tag) => tag.id === 'tag-3')).toBe(true);
    });

    it('should refuse a taken name and keep the list', async () => {
      mockApi.create$ = vi.fn().mockReturnValue(duplicate());

      await expect(store.addTag('courses')).rejects.toMatchObject({
        code: 'ERR_TAG_ALREADY_EXISTS',
      });
      expect(store.tags.value()).toEqual(mockTags);
    });
  });

  describe('renameTag', () => {
    it('should show the new name in the list and the lookup', async () => {
      const renamed = { ...mockTags[0], name: 'Sorties' };
      vi.mocked(mockApi.update$!).mockReturnValue(
        of({ data: renamed, success: true }),
      );

      await store.renameTag('tag-1', 'Sorties');

      expect(mockApi.update$).toHaveBeenCalledWith('tag-1', {
        name: 'Sorties',
      });
      expect(store.tags.value()).toEqual([renamed, mockTags[1]]);
      expect(store.tagNameById().get('tag-1')).toBe('Sorties');
    });

    it('should refuse a taken name and keep the list', async () => {
      vi.mocked(mockApi.update$!).mockReturnValue(duplicate());

      await expect(store.renameTag('tag-1', 'loisirs')).rejects.toMatchObject({
        code: 'ERR_TAG_ALREADY_EXISTS',
      });
      expect(store.tags.value()).toEqual(mockTags);
    });
  });

  describe('deleteTag', () => {
    const deleted = of({ success: true as const, message: 'Tag deleted' });

    it('should drop the tag and the caches that still carry its id', async () => {
      vi.mocked(mockApi.delete$!).mockReturnValue(deleted);
      const areFresh = cacheMoney();

      await store.deleteTag('tag-1');

      expect(store.tags.value()).toEqual([mockTags[1]]);
      expect(areFresh()).toEqual([false, false]);
    });

    it('should keep everything when refused', async () => {
      vi.mocked(mockApi.delete$!).mockReturnValue(
        throwError(() => new Error('boom')),
      );
      const areFresh = cacheMoney();

      await expect(store.deleteTag('tag-1')).rejects.toThrow('boom');
      expect(store.tags.value()).toEqual(mockTags);
      expect(areFresh()).toEqual([true, true]);
    });
  });
});

describe('TagStore with a list loaded a while ago', () => {
  const TEN_MINUTES_MS = 10 * 60 * 1000;

  let store: TagStore;
  let serverTags: Tag[];
  const deleteRequest = vi.fn();
  const renameRequest = vi.fn();

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    serverTags = mockTags;
    deleteRequest.mockReset();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: ApiClient,
          useValue: {
            get$: () => of({ data: serverTags, success: true }),
            delete$: deleteRequest,
            patch$: renameRequest,
          },
        },
      ],
    });

    store = TestBed.inject(TagStore);
    await settled();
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

    await store.deleteTag('tag-1');

    expect(store.tags.value()).toEqual([mockTags[1]]);
    await settled();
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

      await expect(store.renameTag('tag-1', 'Sorties')).rejects.toThrow();
      expect(store.tags.value()).toEqual(mockTags);
      await settled();
      expect(store.tags.value()).toEqual([mockTags[1]]);
    },
  );

  it('should still clean up a deletion that a later one overtook', async () => {
    const first = new Subject<{ success: true; message: string }>();
    const second = new Subject<{ success: true; message: string }>();
    deleteRequest.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const areFresh = cacheMoney();
    const firstDeletion = store.deleteTag('tag-1');
    const secondDeletion = store.deleteTag('tag-2');
    serverTags = [mockTags[1]];
    first.next({ success: true, message: 'Tag deleted' });
    second.error(new Error('boom'));

    await firstDeletion;
    await expect(secondDeletion).rejects.toThrow('boom');
    await settled();
    expect(store.tags.value()).toEqual([mockTags[1]]);
    expect(areFresh()).toEqual([false, false]);
  });
});
