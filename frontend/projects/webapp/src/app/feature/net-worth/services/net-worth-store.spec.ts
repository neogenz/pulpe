import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { API_ERROR_CODES, type Asset, type NetWorth } from 'pulpe-shared';
import { PostHogService } from '@core/analytics/posthog';
import { ApiError } from '@core/api/api-error';
import { AssetApi } from '@core/asset/asset-api';
import { TransactionApi } from '@core/transaction/transaction-api';
import { MoneyCache } from '@core/cache/money-cache';
import { UserSettingsStore } from '@core/user-settings';
import { NetWorthStore } from './net-worth-store';

const CHECKING = '11111111-1111-4111-8111-111111111111';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';
const NEW_CATEGORY_ID = '33333333-3333-4333-8333-333333333333';

function makeAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: ASSET_ID,
    categoryId: CHECKING,
    name: 'UBS',
    currency: 'CHF',
    direction: 'own',
    inPulpe: true,
    separatedFromBudget: false,
    archivedAt: null,
    recordedValue: 1000,
    latestValue: 1000,
    latestRecordedAt: '2026-11-03T10:00:00.000Z',
    convertedValue: 1000,
    suggestion: null,
    ...overrides,
  };
}

const netWorth: NetWorth = {
  totals: {
    baseCurrency: 'CHF',
    gross: 1000,
    debts: 0,
    net: 1000,
    incomplete: false,
  },
  categories: [{ id: CHECKING, name: 'Comptes', total: 1000 }],
  assets: [
    makeAsset(),
    makeAsset({
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Ancien',
      archivedAt: '2026-10-01T00:00:00.000Z',
    }),
  ],
  rates: {},
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe('NetWorthStore', () => {
  /** Whether the accounts, the months and the templates have all to be read again. */
  const areAged = () =>
    [
      ['assets', 'net-worth'],
      ['budget', 'list'],
      ['templates', 'list'],
    ].every((key) => TestBed.inject(MoneyCache).get(key)?.fresh === false);
  let api: Record<string, ReturnType<typeof vi.fn>>;
  let transactionApi: { create$: ReturnType<typeof vi.fn> };
  let store: NetWorthStore;
  const reloadSettings = vi.fn();

  beforeEach(() => {
    reloadSettings.mockClear();
    transactionApi = {
      create$: vi.fn().mockReturnValue(of({ success: true, data: {} })),
    };

    api = {
      getNetWorth$: vi
        .fn()
        .mockReturnValue(of({ success: true, data: netWorth })),
      create$: vi
        .fn()
        .mockReturnValue(of({ success: true, data: makeAsset() })),
      update$: vi
        .fn()
        .mockReturnValue(of({ success: true, data: makeAsset() })),
      delete$: vi.fn().mockReturnValue(of({ success: true, message: 'ok' })),
      recordSnapshots$: vi.fn().mockReturnValue(
        of({
          success: true,
          data: { recordedAt: '2026-11-03T10:00:00.000Z' },
        }),
      ),
      createCategory$: vi.fn().mockReturnValue(
        of({
          success: true,
          data: { id: NEW_CATEGORY_ID, name: 'Placements' },
        }),
      ),
      updateCategory$: vi.fn(),
      createTransfer$: vi.fn().mockReturnValue(of({ success: true, data: {} })),
      updateTransfer$: vi.fn().mockReturnValue(of({ success: true, data: {} })),
      deleteTransfer$: vi
        .fn()
        .mockReturnValue(of({ success: true, message: 'ok' })),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        NetWorthStore,
        { provide: AssetApi, useValue: api },
        { provide: TransactionApi, useValue: transactionApi },
        { provide: UserSettingsStore, useValue: { reload: reloadSettings } },
        {
          provide: PostHogService,
          useValue: { isFeatureEnabled: () => true },
        },
      ],
    });
    const cache = TestBed.inject(MoneyCache);
    cache.set(['assets', 'net-worth'], netWorth);
    cache.set(['budget', 'list'], []);
    cache.set(['templates', 'list'], []);
    store = TestBed.inject(NetWorthStore);
  });

  it('exposes the API figures untouched and splits active from archived assets', async () => {
    await settle();

    expect(store.totals()).toEqual(netWorth.totals);
    expect(store.categories()).toEqual(netWorth.categories);
    expect(store.activeAssets().map((asset) => asset.name)).toEqual(['UBS']);
    expect(store.archivedAssets().map((asset) => asset.name)).toEqual([
      'Ancien',
    ]);
    expect(store.isEmpty()).toBe(false);
  });

  it('is empty without assets', async () => {
    TestBed.inject(MoneyCache).written();
    api['getNetWorth$'].mockReturnValue(
      of({
        success: true,
        data: { ...netWorth, categories: [], assets: [] },
      }),
    );
    await settle();

    expect(store.isEmpty()).toBe(true);
  });

  it('adds an asset in an existing category without creating one', async () => {
    await store.addAsset({
      asset: {
        name: 'Cash',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: false,
        value: 150,
      },
      category: { kind: 'existing', id: CHECKING },
    });

    expect(api['createCategory$']).not.toHaveBeenCalled();
    expect(api['create$']).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Cash', categoryId: CHECKING }),
    );
    expect(areAged()).toBe(true);
  });

  it('creates a starter category once, then the asset inside it', async () => {
    await store.addAsset({
      asset: {
        name: 'ETF',
        currency: 'CHF',
        direction: 'own',
        inPulpe: false,
        separatedFromBudget: false,
        value: 500,
      },
      category: { kind: 'starter', name: 'Placements' },
    });

    expect(api['createCategory$']).toHaveBeenCalledTimes(1);
    expect(api['createCategory$']).toHaveBeenCalledWith({
      name: 'Placements',
    });
    expect(api['create$']).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'ETF', categoryId: NEW_CATEGORY_ID }),
    );
  });

  it('refetches and rethrows when the asset fails after its category was created', async () => {
    api['create$'].mockReturnValue(throwError(() => new Error('boom')));

    await expect(
      store.addAsset({
        asset: {
          name: 'ETF',
          currency: 'CHF',
          direction: 'own',
          inPulpe: false,
          separatedFromBudget: false,
          value: 500,
        },
        category: { kind: 'starter', name: 'Placements' },
      }),
    ).rejects.toThrow('boom');

    expect(api['createCategory$']).toHaveBeenCalledTimes(1);
    expect(areAged()).toBe(true);
  });

  it('patches the name and the resolved Type, without a snapshot, when the value is unchanged', async () => {
    await store.saveAsset(ASSET_ID, {
      updates: { name: 'UBS Pro' },
      category: { kind: 'starter', name: 'Placements' },
    });

    expect(api['update$']).toHaveBeenCalledWith(ASSET_ID, {
      name: 'UBS Pro',
      categoryId: NEW_CATEGORY_ID,
    });
    expect(api['recordSnapshots$']).not.toHaveBeenCalled();
  });

  it('records one snapshot and no patch when only the value changed', async () => {
    await store.saveAsset(ASSET_ID, { value: 25400 });

    expect(api['update$']).not.toHaveBeenCalled();
    expect(api['recordSnapshots$']).toHaveBeenCalledExactlyOnceWith({
      items: [{ assetId: ASSET_ID, value: 25400 }],
    });
  });

  it('reuses a Type that no element shows any more instead of creating a duplicate', async () => {
    await settle();

    await store.saveAsset(ASSET_ID, {
      category: { kind: 'starter', name: 'comptes' },
    });

    expect(api['createCategory$']).not.toHaveBeenCalled();
    expect(api['update$']).toHaveBeenCalledWith(ASSET_ID, {
      categoryId: CHECKING,
    });
  });

  it('records a signed value as a snapshot', async () => {
    await store.saveAsset(ASSET_ID, { value: -300 });

    expect(api['recordSnapshots$']).toHaveBeenCalledWith({
      items: [{ assetId: ASSET_ID, value: -300 }],
    });
  });

  it('drops a second write while the first is in flight, and refuses a form save instead of reporting it saved', async () => {
    const pending = new Subject<{
      success: true;
      data: { recordedAt: string };
    }>();
    api['recordSnapshots$'].mockReturnValueOnce(pending);

    const first = store.saveAsset(ASSET_ID, { value: 100 });
    expect(store.isSaving()).toBe(true);
    await expect(store.saveAsset(ASSET_ID, { value: 100 })).rejects.toThrow(
      'in flight',
    );
    await store.setArchived(ASSET_ID, true);
    pending.next({
      success: true,
      data: { recordedAt: '2026-11-03T10:00:00.000Z' },
    });
    pending.complete();
    await first;

    expect(api['recordSnapshots$']).toHaveBeenCalledOnce();
    expect(store.isSaving()).toBe(false);
  });

  it('archives, unarchives and deletes through the API', async () => {
    await store.setArchived(ASSET_ID, true);
    await store.setArchived(ASSET_ID, false);
    await store.deleteAsset(ASSET_ID);

    expect(api['update$']).toHaveBeenNthCalledWith(1, ASSET_ID, {
      archived: true,
    });
    expect(api['update$']).toHaveBeenNthCalledWith(2, ASSET_ID, {
      archived: false,
    });
    expect(api['delete$']).toHaveBeenCalledWith(ASSET_ID);
  });

  it('surfaces a refused Type rename to the caller', async () => {
    const refusal = new Error('ASSET_CATEGORY_DUPLICATE');
    api['updateCategory$'].mockReturnValue(throwError(() => refusal));

    await expect(store.renameCategory(CHECKING, 'Épargne')).rejects.toBe(
      refusal,
    );
  });

  it('writes a transfer, edits it and removes it through the API', async () => {
    const transfer = {
      fromAssetId: ASSET_ID,
      toAssetId: CHECKING,
      amount: 600,
    };
    await store.addTransfer(transfer);
    await store.updateTransfer(ASSET_ID, { amount: 700 });
    await store.removeTransfer(ASSET_ID);

    expect(api['createTransfer$']).toHaveBeenCalledWith(transfer);
    expect(api['updateTransfer$']).toHaveBeenCalledWith(ASSET_ID, {
      amount: 700,
    });
    expect(api['deleteTransfer$']).toHaveBeenCalledWith(ASSET_ID);
  });

  it('refuses a transfer write while another write is in flight instead of reporting it saved', async () => {
    const pending = new Subject<{
      success: true;
      data: { recordedAt: string };
    }>();
    api['recordSnapshots$'].mockReturnValueOnce(pending);
    const first = store.saveAsset(ASSET_ID, { value: 100 });

    for (const write of [
      () =>
        store.addTransfer({
          fromAssetId: ASSET_ID,
          toAssetId: CHECKING,
          amount: 600,
        }),
      () => store.updateTransfer(ASSET_ID, { amount: 700 }),
      () => store.removeTransfer(ASSET_ID),
    ]) {
      await expect(write()).rejects.toThrow('in flight');
    }
    pending.next({
      success: true,
      data: { recordedAt: '2026-11-03T10:00:00.000Z' },
    });
    pending.complete();
    await first;

    expect(api['createTransfer$']).not.toHaveBeenCalled();
    expect(api['updateTransfer$']).not.toHaveBeenCalled();
    expect(api['deleteTransfer$']).not.toHaveBeenCalled();
  });

  it('refreshes the accounts and every history after a transfer', async () => {
    await store.addTransfer({
      fromAssetId: ASSET_ID,
      toAssetId: CHECKING,
      amount: 600,
    });

    expect(areAged()).toBe(true);
  });

  it('writes a cross-side transfer as a transaction and ages the months and the accounts', async () => {
    const transaction = {
      budgetId: CHECKING,
      name: 'Virement vers 3ème pilier',
      amount: 4500,
      kind: 'saving' as const,
      accountId: ASSET_ID,
      assetId: NEW_CATEGORY_ID,
      transactionDate: '2026-11-12T09:00:00.000Z',
      checkedAt: '2026-11-12T09:00:00.000Z',
    };

    await store.addCrossSideTransfer(transaction);

    expect(transactionApi.create$).toHaveBeenCalledWith(transaction);
    expect(areAged()).toBe(true);
  });

  const crossSide = {
    id: '00000000-0000-4000-8000-0000000000aa',
    budgetId: CHECKING,
    name: 'Virement vers 3ème pilier',
    amount: 4500,
    kind: 'saving' as const,
    accountId: ASSET_ID,
    assetId: NEW_CATEGORY_ID,
  };

  it('counts a retried cross-side transfer whose id is already saved as written, once', async () => {
    transactionApi.create$.mockReturnValue(
      throwError(
        () =>
          new ApiError(
            'exists',
            API_ERROR_CODES.TRANSACTION_ALREADY_EXISTS,
            409,
            null,
          ),
      ),
    );

    await expect(
      store.addCrossSideTransfer(crossSide),
    ).resolves.toBeUndefined();
    expect(areAged()).toBe(true);
  });

  it('still refuses a cross-side transfer the server rejects for another reason', async () => {
    transactionApi.create$.mockReturnValue(
      throwError(() => new ApiError('refused', 'ERR_VALIDATION', 400, null)),
    );

    await expect(store.addCrossSideTransfer(crossSide)).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  describe('the default account, which the server clears (CA6, CA35)', () => {
    it.each([
      ['archiving', () => store.setArchived(ASSET_ID, true)],
      ['unarchiving', () => store.setArchived(ASSET_ID, false)],
      ['deleting', () => store.deleteAsset(ASSET_ID)],
    ])('is read again after %s, even refused', async (_name, write) => {
      await write();
      expect(reloadSettings).toHaveBeenCalledTimes(1);

      const refused = throwError(() => new Error('boom'));
      api['update$'].mockReturnValue(refused);
      api['delete$'].mockReturnValue(refused);
      await expect(write()).rejects.toThrow('boom');
      expect(reloadSettings).toHaveBeenCalledTimes(2);
    });

    it('is read again once an account is set apart, not for another edit nor a refused one', async () => {
      await store.saveAsset(ASSET_ID, { value: 9_000 });
      await store.saveAsset(ASSET_ID, {
        updates: { separatedFromBudget: false },
      });
      expect(reloadSettings).not.toHaveBeenCalled();

      await store.saveAsset(ASSET_ID, {
        updates: { separatedFromBudget: true },
      });
      expect(reloadSettings).toHaveBeenCalledTimes(1);

      api['update$'].mockReturnValue(throwError(() => new Error('boom')));
      await expect(
        store.saveAsset(ASSET_ID, { updates: { separatedFromBudget: true } }),
      ).rejects.toThrow('boom');
      expect(reloadSettings).toHaveBeenCalledTimes(1);
    });
  });
});
