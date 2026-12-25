import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog, type MatDialogConfig } from '@angular/material/dialog';
import { of, Subject, throwError } from 'rxjs';
import {
  type Asset,
  type NetWorth,
  type SupportedCurrency,
} from 'pulpe-shared';

import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import {
  ReconcileAccountsDialog,
  type ReconcileAccountsDialogData,
  type RealizedPosition,
} from './reconcile-accounts-dialog';
import { ReconcileAccountsDialogService } from './reconcile-accounts-dialog.service';

function makeAsset(overrides: Partial<Asset> = {}): Asset {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    categoryId: '99999999-9999-4999-8999-999999999999',
    name: 'Compte UBS',
    currency: 'CHF',
    direction: 'own',
    inPulpe: true,
    separatedFromBudget: false,
    archivedAt: null,
    recordedValue: 12000,
    latestValue: 12000,
    latestRecordedAt: '2026-11-01T10:00:00.000Z',
    convertedValue: 12000,
    suggestion: null,
    ...overrides,
  };
}

function makeNetWorth(assets: Asset[]): NetWorth {
  return {
    totals: {
      baseCurrency: 'CHF',
      gross: 0,
      debts: 0,
      net: 0,
      incomplete: false,
    },
    categories: [],
    assets,
    rates: {},
  };
}

const UBS = makeAsset();

function setup(
  options: {
    isFlagOn?: boolean;
    isGuideSeen?: boolean;
    currency?: SupportedCurrency;
  } = {},
) {
  const assetApi = { getNetWorth$: vi.fn() };
  const dialog = { open: vi.fn() };
  const breakpoints = { isMatched: vi.fn(() => false) };
  const postHog = createMockPostHogService();
  postHog.isFeatureEnabled.mockReturnValue(options.isFlagOn ?? true);
  let isGuideSeen = options.isGuideSeen ?? false;
  const storage = {
    get: vi.fn(() => (isGuideSeen ? true : null)),
    set: vi.fn(() => {
      isGuideSeen = true;
    }),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: MatDialog, useValue: dialog },
      { provide: BreakpointObserver, useValue: breakpoints },
      { provide: AssetApi, useValue: assetApi },
      { provide: PostHogService, useValue: postHog },
      { provide: StorageService, useValue: storage },
    ],
  });

  const realized = signal<RealizedPosition | null>({
    balance: 0,
    available: 0,
  });
  const data: Omit<ReconcileAccountsDialogData, 'netWorth' | 'showGuide'> = {
    realized,
    ledger: signal(null),
    setChecked: vi.fn(),
    currency: signal(options.currency ?? 'CHF'),
    budgetId: '99999999-9999-4999-8999-999999999999',
    period: { month: 11, year: 2026 },
    recordAdjustment: vi.fn(),
  };
  const openedData = () => {
    const [, config] = dialog.open.mock.calls[0] as [
      unknown,
      MatDialogConfig<ReconcileAccountsDialogData>,
    ];
    return config.data;
  };

  return {
    service: TestBed.inject(ReconcileAccountsDialogService),
    assetApi,
    dialog,
    breakpoints,
    postHog,
    storage,
    realized,
    data,
    openedData,
    seed(assets: Asset[]) {
      assetApi.getNetWorth$.mockReturnValue(
        of({ success: true, data: makeNetWorth(assets) }),
      );
    },
  };
}

describe('ReconcileAccountsDialogService', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('should open on the guide the first time only, remembering it at once', async () => {
    const view = setup({ isFlagOn: false });

    await view.service.open(view.data);
    await view.service.open(view.data);

    const shown = view.dialog.open.mock.calls.map(
      ([, config]) => config.data.showGuide,
    );
    expect(shown).toEqual([true, false]);
    expect(view.storage.set).toHaveBeenCalledExactlyOnceWith(
      STORAGE_KEYS.RECONCILE_GUIDE_SEEN,
      true,
    );
  });

  it('should neither open nor use up the first visit when the month changed while the accounts loaded', async () => {
    const view = setup();
    const response = new Subject<{ success: true; data: NetWorth }>();
    view.assetApi.getNetWorth$.mockReturnValue(response);

    const opening = view.service.open(view.data);
    view.realized.set(null);
    response.next({ success: true, data: makeNetWorth([UBS]) });
    response.complete();
    await opening;

    expect(view.dialog.open).not.toHaveBeenCalled();
    expect(view.storage.set).not.toHaveBeenCalled();
  });

  it('should open without « Mon patrimoine » nor any request when the flag is off', async () => {
    const view = setup({ isFlagOn: false });
    view.seed([UBS]);

    await view.service.open(view.data);

    expect(view.dialog.open).toHaveBeenCalledTimes(1);
    expect(view.dialog.open).toHaveBeenCalledWith(
      ReconcileAccountsDialog,
      expect.objectContaining({ disableClose: true }),
    );
    expect(view.openedData()?.netWorth).toBeNull();
    expect(view.assetApi.getNetWorth$).not.toHaveBeenCalled();
  });

  it('should offer every active own and owe item of the budget currency, followed or not', async () => {
    const view = setup();
    const livret = makeAsset({
      id: 'a-livret',
      name: 'Livret',
      inPulpe: false,
    });
    const debt = makeAsset({ id: 'a-debt', name: 'Prêt', direction: 'owe' });
    view.seed([
      UBS,
      livret,
      makeAsset({ id: 'a-eur', name: 'Compte EUR', currency: 'EUR' }),
      makeAsset({
        id: 'a-old',
        name: 'Ancien',
        archivedAt: '2026-10-01T00:00:00.000Z',
      }),
      debt,
    ]);

    await view.service.open(view.data);

    expect(view.openedData()?.netWorth?.items).toEqual([UBS, livret, debt]);
  });

  it('should follow the currency of the budget', async () => {
    const view = setup({ currency: 'EUR' });
    const eur = makeAsset({ id: 'a-eur', name: 'Compte EUR', currency: 'EUR' });
    view.seed([UBS, eur]);

    await view.service.open(view.data);

    expect(view.openedData()?.netWorth?.items).toEqual([eur]);
  });

  it('should read the values again at every opening, never from the cache', async () => {
    const view = setup();
    view.seed([UBS]);
    await view.service.open(view.data);

    await view.service.open(view.data);

    expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(2);
    expect(view.dialog.open).toHaveBeenCalledTimes(2);
  });

  it('should keep a separated account out of the balance lines and offer only the permitted ones in « Choisir »', async () => {
    const view = setup();
    const chantier = makeAsset({
      id: 'a-chantier',
      name: 'Chantier Dupont',
      inPulpe: false,
      separatedFromBudget: true,
    });
    const commun = makeAsset({
      id: 'a-commun',
      name: 'Compte commun',
      separatedFromBudget: true,
    });
    view.seed([
      UBS,
      chantier,
      commun,
      makeAsset({
        id: 'a-sep-debt',
        direction: 'owe',
        separatedFromBudget: true,
      }),
      makeAsset({
        id: 'a-sep-eur',
        currency: 'EUR',
        separatedFromBudget: true,
      }),
      makeAsset({
        id: 'a-sep-old',
        separatedFromBudget: true,
        archivedAt: '2026-10-01T00:00:00.000Z',
      }),
    ]);

    await view.service.open(view.data);

    const netWorth = view.openedData()?.netWorth;
    expect(netWorth?.items).toEqual([UBS]);
    expect(netWorth?.separated).toEqual([chantier, commun]);
  });

  it('should open without « Mon patrimoine » when the read fails', async () => {
    const view = setup();
    view.assetApi.getNetWorth$.mockReturnValue(
      throwError(() => new Error('offline')),
    );

    await view.service.open(view.data);

    expect(view.dialog.open).toHaveBeenCalledTimes(1);
    expect(view.openedData()?.netWorth).toBeNull();
  });

  it('should wait for a slow read and open once, whatever the clicks in between', async () => {
    const view = setup();
    const response = new Subject<{ success: true; data: NetWorth }>();
    view.assetApi.getNetWorth$.mockReturnValue(response);

    const opening = view.service.open(view.data);
    await view.service.open(view.data);
    expect(view.dialog.open).not.toHaveBeenCalled();

    response.next({ success: true, data: makeNetWorth([UBS]) });
    await opening;

    expect(view.dialog.open).toHaveBeenCalledTimes(1);
    expect(view.openedData()?.netWorth?.items).toEqual([UBS]);
  });

  it('should frame the dialog full-height on a phone and centred elsewhere', async () => {
    const view = setup({ isFlagOn: false });

    view.breakpoints.isMatched.mockReturnValue(true);
    await view.service.open(view.data);
    view.breakpoints.isMatched.mockReturnValue(false);
    await view.service.open(view.data);

    const [phone, desktop] = view.dialog.open.mock.calls.map(
      ([, config]) => config as MatDialogConfig,
    );
    expect(phone.panelClass).toBe('full-screen-dialog');
    expect(phone.height).toBe('100dvh');
    // Material keeps 80vw as its default otherwise: margins on a phone.
    expect(phone.maxWidth).toBe('100dvw');
    expect(desktop.panelClass).toBeUndefined();
    expect(desktop.width).toBe('560px');
    expect(desktop.position).toEqual({ top: '64px' });
  });
});
