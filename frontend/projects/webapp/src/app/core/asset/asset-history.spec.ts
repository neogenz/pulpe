import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMockDataCache,
  type MockDataCache,
} from '@core/testing/test-utils';
import { AssetApi } from './asset-api';
import { assetHistoryKey, injectAssetHistoryPrefetch } from './asset-history';

describe('injectAssetHistoryPrefetch', () => {
  const history = { asset: {}, entries: [], nextCursor: null };
  let cache: MockDataCache;
  let getHistory$: ReturnType<typeof vi.fn>;
  let prefetch: (id: string) => void;

  beforeEach(() => {
    cache = createMockDataCache();
    getHistory$ = vi.fn(() => of({ data: history }));
    TestBed.configureTestingModule({
      providers: [{ provide: AssetApi, useValue: { cache, getHistory$ } }],
    });
    prefetch = TestBed.runInInjectionContext(() =>
      injectAssetHistoryPrefetch(),
    );
  });

  it('should not refetch when the cached history is fresh', () => {
    vi.mocked(cache.get).mockReturnValue({ data: history, fresh: true });

    prefetch('a1');

    expect(cache.prefetch).not.toHaveBeenCalled();
    expect(getHistory$).not.toHaveBeenCalled();
  });

  it('should load the first page once when there is no fresh entry', () => {
    vi.mocked(cache.get).mockReturnValue({ data: history, fresh: false });

    prefetch('a1');

    expect(cache.prefetch).toHaveBeenCalledWith(
      assetHistoryKey('a1'),
      expect.any(Function),
    );
    expect(getHistory$).toHaveBeenCalledExactlyOnceWith('a1');
  });

  it('should handle a failed prefetch itself', () => {
    const failed = Promise.reject(new Error('offline'));
    const handled = vi.spyOn(failed, 'then');
    // A plain function: a `vi.fn()` would attach its own handler to the returned promise.
    cache.prefetch = (() => failed) as unknown as typeof cache.prefetch;

    prefetch('a1');

    expect(handled).toHaveBeenCalled();
  });
});
