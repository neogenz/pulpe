import { TestBed } from '@angular/core/testing';
import { type Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MoneyCache } from '@core/cache/money-cache';
import { AssetApi } from './asset-api';
import { assetHistoryKey, injectAssetHistoryPrefetch } from './asset-history';

describe('injectAssetHistoryPrefetch', () => {
  const history = { asset: {}, entries: [], nextCursor: null };
  const getHistory$ = vi.fn((): Observable<unknown> => of({ data: history }));
  let cache: MoneyCache;
  let prefetch: (id: string) => void;

  beforeEach(() => {
    getHistory$.mockReset();
    getHistory$.mockReturnValue(of({ data: history }));
    TestBed.configureTestingModule({
      providers: [{ provide: AssetApi, useValue: { getHistory$ } }],
    });
    cache = TestBed.inject(MoneyCache);
    prefetch = TestBed.runInInjectionContext(() =>
      injectAssetHistoryPrefetch(),
    );
  });

  it('should not refetch when the cached history is fresh', () => {
    cache.set(assetHistoryKey('a1'), history);

    prefetch('a1');

    expect(getHistory$).not.toHaveBeenCalled();
  });

  it('should load the first page once when there is no fresh entry', async () => {
    cache.set(assetHistoryKey('a1'), history);
    cache.written();

    prefetch('a1');

    expect(getHistory$).toHaveBeenCalledExactlyOnceWith('a1');
    await vi.waitFor(() =>
      expect(cache.get(assetHistoryKey('a1'))?.fresh).toBe(true),
    );
  });

  it('should handle a failed prefetch itself', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    getHistory$.mockReturnValue(throwError(() => new Error('offline')));

    prefetch('a1');
    await new Promise((resolve) => setTimeout(resolve));

    process.off('unhandledRejection', unhandled);
    expect(getHistory$).toHaveBeenCalledOnce();
    expect(unhandled).not.toHaveBeenCalled();
  });
});
