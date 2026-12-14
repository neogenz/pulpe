import {
  Component,
  computed,
  input,
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { BreakpointObserver } from '@angular/cdk/layout';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import type { Asset, NetWorth } from 'pulpe-shared';
import { BehaviorSubject, map, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { TitleDisplay } from '@core/routing';
import { LoadingIndicator } from '@core/loading/loading-indicator';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { UserSettingsStore } from '@core/user-settings';
import { NetWorthFxNotes } from './components/net-worth-fx-notes';
import { RenameTypeDialog } from './components/rename-type-dialog';
import { NetWorthSankey } from './components/net-worth-sankey';
import NetWorthPage from './net-worth-page';
import { NetWorthDialogService } from './services/net-worth-dialog.service';
import { NetWorthStore } from './services/net-worth-store';

const CHECKING = '11111111-1111-4111-8111-111111111111';
const LOANS = '22222222-2222-4222-8222-222222222222';

function makeAsset(overrides: Partial<Asset> & Pick<Asset, 'id' | 'name'>) {
  return {
    categoryId: CHECKING,
    currency: 'CHF',
    direction: 'own',
    inPulpe: false,
    separatedFromBudget: false,
    archivedAt: null,
    latestValue: 0,
    latestRecordedAt: new Date().toISOString(),
    convertedValue: 0,
    suggestion: null,
    ...overrides,
    // Nothing checked since the last entry unless a test says so.
    recordedValue: overrides.recordedValue ?? overrides.latestValue ?? 0,
  } satisfies Asset;
}

const populated: NetWorth = {
  totals: {
    baseCurrency: 'CHF',
    gross: 10_000,
    debts: 3300,
    net: 6700,
    incomplete: false,
  },
  categories: [
    { id: CHECKING, name: 'Comptes', total: 10_000 },
    { id: LOANS, name: 'Prêts', total: 0 },
  ],
  assets: [
    makeAsset({
      id: 'a1',
      name: 'UBS',
      latestValue: 10_000,
      convertedValue: 10_000,
      suggestion: null,
    }),
    makeAsset({
      id: 'a2',
      name: 'Compte à découvert',
      latestValue: -300,
      convertedValue: -300,
      suggestion: null,
    }),
    makeAsset({
      id: 'a3',
      name: 'Leasing',
      categoryId: LOANS,
      direction: 'owe',
      latestValue: 3000,
      convertedValue: 3000,
      suggestion: null,
    }),
    makeAsset({
      id: 'a4',
      name: 'Ancien compte',
      latestValue: 50,
      convertedValue: 50,
      suggestion: null,
      archivedAt: '2026-10-01T00:00:00.000Z',
    }),
  ],
  rates: {},
};

@Component({ selector: 'pulpe-net-worth-sankey', template: '' })
class SankeyStub {
  readonly netWorth = input.required<NetWorth>();
}

@Component({ selector: 'pulpe-net-worth-fx-notes', template: '' })
class FxNotesStub {
  readonly assets = input.required<readonly Asset[]>();
  readonly baseCurrency = input.required<string>();
}

describe('NetWorthPage', () => {
  let fixture: ComponentFixture<NetWorthPage>;
  const value = signal<NetWorth | undefined>(undefined);
  const status = signal<'loading' | 'resolved' | 'error'>('resolved');
  const store = {
    refresh: vi.fn(),
    isSaving: signal(false),
    netWorth: {
      status,
      value,
      isInitialLoading: computed(
        () => status() === 'loading' && value() === undefined,
      ),
      isStale: computed(() => status() === 'loading' && value() !== undefined),
    },
    totals: computed(() => value()?.totals ?? null),
    categories: computed(() => value()?.categories ?? []),
    assets: computed(() => value()?.assets ?? []),
    activeAssets: computed(() =>
      (value()?.assets ?? []).filter((asset) => asset.archivedAt === null),
    ),
    archivedAssets: computed(() =>
      (value()?.assets ?? []).filter((asset) => asset.archivedAt !== null),
    ),
    isEmpty: computed(() => (value()?.assets ?? []).length === 0),
    setArchived: vi.fn(),
    saveAsset: vi.fn(),
    deleteAsset: vi.fn(),
    renameCategory: vi.fn(),
    saveTransfer: vi.fn(),
  };
  const defaultAccountId = signal<string | null>(null);
  const settings = {
    defaultAccountId,
    reload: vi.fn(),
    setDefaultAccount: vi.fn(),
  };
  const dialogs = {
    openCreate: vi.fn(),
    openEdit: vi.fn(),
    openIntro: vi.fn(),
    confirmDelete: vi.fn(),
    openTransfer: vi.fn(),
    confirmDefaultAccount: vi.fn(),
  };
  const matDialog = { open: vi.fn() };
  const snackBar = { open: vi.fn() };
  let undoClicks: Subject<void>;

  const byTestId = (id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
  const text = (id: string) =>
    byTestId(id)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const rowNames = (section: Element) =>
    [...section.querySelectorAll('[data-testid="asset-row-name"]')].map(
      (element) => element.textContent?.trim(),
    );
  const sections = () =>
    [
      ...fixture.nativeElement.querySelectorAll(
        '[data-testid="net-worth-section"]',
      ),
    ] as HTMLElement[];

  const handset = new BehaviorSubject(false);

  function render(data: NetWorth | undefined): void {
    value.set(data);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    status.set('resolved');
    handset.next(false);
    dialogs.openCreate.mockResolvedValue(undefined);
    dialogs.openIntro.mockResolvedValue('close');
    store.setArchived.mockResolvedValue(undefined);
    dialogs.confirmDefaultAccount.mockResolvedValue(true);
    undoClicks = new Subject<void>();
    snackBar.open.mockReturnValue({ onAction: () => undoClicks });
    store.saveAsset.mockResolvedValue(undefined);
    store.deleteAsset.mockResolvedValue(undefined);
    store.saveTransfer.mockResolvedValue(undefined);
    dialogs.confirmDelete.mockResolvedValue('delete');
    defaultAccountId.set(null);
    // The server answers with the account it now holds: both screens read it.
    settings.setDefaultAccount.mockImplementation(async (id: string | null) => {
      defaultAccountId.set(id);
    });

    await TestBed.configureTestingModule({
      imports: [NetWorthPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        ...provideTranslocoForTest(),
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        { provide: NetWorthStore, useValue: store },
        { provide: UserSettingsStore, useValue: settings },
        { provide: NetWorthDialogService, useValue: dialogs },
        { provide: MatDialog, useValue: matDialog },
        {
          provide: BreakpointObserver,
          useValue: {
            observe: () => handset.pipe(map((matches) => ({ matches }))),
          },
        },
        { provide: MatSnackBar, useValue: snackBar },
        {
          provide: TitleDisplay,
          useValue: { currentTitle: signal('Patrimoine') },
        },
      ],
    })
      .overrideComponent(NetWorthPage, {
        remove: { imports: [NetWorthSankey, NetWorthFxNotes] },
        add: { imports: [SankeyStub, FxNotesStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(NetWorthPage);
  });

  it('CA1, CA16: opens the detail of a tapped row at its own address, never the edit sheet', async () => {
    render(populated);
    const navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);

    (
      fixture.nativeElement.querySelector(
        '[data-testid="asset-row-open-button"]',
      ) as HTMLButtonElement
    ).click();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith(['a1'], expect.anything());
    expect(store.saveAsset).not.toHaveBeenCalled();
  });

  it('moves the add action from the header to a floating button on a phone', () => {
    handset.next(true);
    render(populated);

    const add = byTestId('net-worth-add-button')!;
    expect(add.classList.contains('pulpe-fab')).toBe(true);
    expect(add.closest('[data-testid="page-header"]')).toBeNull();
  });

  it('invites to add a first asset when there is none', async () => {
    render({ ...populated, categories: [], assets: [] });

    expect(byTestId('net-worth-empty')).not.toBeNull();
    expect(byTestId('net-worth-hero')).toBeNull();
    expect(byTestId('net-worth-add-button')).toBeNull();

    (
      byTestId('net-worth-empty')!.querySelector('button') as HTMLButtonElement
    ).click();
    expect(dialogs.openCreate).toHaveBeenCalledWith(
      [],
      [],
      expect.any(Function),
    );
  });

  it('shows the API totals, with overdrawn and owe assets on the debts side only', () => {
    render(populated);

    expect(text('net-worth-net')).toContain('6’700');
    expect(text('net-worth-gross')).toMatch(/[^>]10’000 CHF$/);
    expect(text('net-worth-debts')).toMatch(/[^>]3’300 CHF$/);
    expect(byTestId('net-worth-hero')!.classList.contains('hero-warning')).toBe(
      false,
    );

    const [comptes, loans, overdrafts] = sections();
    expect(rowNames(comptes)).toEqual(['UBS']);
    expect(comptes.closest('[data-testid="net-worth-own"]')).not.toBeNull();
    expect(rowNames(loans)).toEqual(['Leasing']);
    expect(loans.getAttribute('aria-label')).toBe('Prêts');
    expect(loans.textContent).toContain('3’000');
    expect(rowNames(overdrafts)).toEqual(['Compte à découvert']);
    expect(overdrafts.getAttribute('aria-label')).toBe('Découverts');
    expect(overdrafts.closest('[data-testid="net-worth-owe"]')).not.toBeNull();
  });

  it('should keep the figures on screen while a write refetches them', () => {
    render(populated);
    status.set('loading');
    fixture.detectChanges();

    expect(byTestId('net-worth-loading')).toBeNull();
    expect(byTestId('net-worth-add-button')).not.toBeNull();
    expect(sections().length).toBeGreaterThan(0);
    expect(TestBed.inject(LoadingIndicator).isLoading()).toBe(true);

    status.set('resolved');
    fixture.detectChanges();
    expect(TestBed.inject(LoadingIndicator).isLoading()).toBe(false);
  });

  it('shows no debts block and no second action when I owe nothing', () => {
    render({
      ...populated,
      totals: { ...populated.totals, debts: 0, net: 10_000 },
      assets: [populated.assets[0]],
    });

    expect(byTestId('net-worth-owe')).toBeNull();
    expect(byTestId('net-worth-categories-button')).toBeNull();
    expect(sections()).toHaveLength(1);
  });

  // Comptes 10'000 + Épargne 2'000 = 12'000 of what I own: 83.3 % and 16.7 %.
  const SAVINGS = '33333333-3333-4333-8333-333333333333';
  const twoOwnTypes: NetWorth = {
    ...populated,
    totals: { ...populated.totals, gross: 12_000, net: 8700 },
    categories: [
      ...populated.categories,
      { id: SAVINGS, name: 'Épargne', total: 2000 },
    ],
    assets: [
      ...populated.assets,
      makeAsset({
        id: 'a5',
        name: 'Livret',
        categoryId: SAVINGS,
        latestValue: 2000,
        convertedValue: 2000,
      }),
    ],
  };
  const shares = () =>
    [
      ...fixture.nativeElement.querySelectorAll(
        '[data-testid="net-worth-section-share"]',
      ),
    ] as HTMLElement[];

  it('should show each owned Type as a rounded share of what I own, in the app locale', () => {
    render(twoOwnTypes);

    expect(
      shares().map(
        (share) => share.querySelector('[aria-hidden="true"]')?.textContent,
      ),
    ).toEqual(['· 83\u00a0%', '· 17\u00a0%']);
    expect(shares()[0].querySelector('.sr-only')?.textContent?.trim()).toBe(
      "83\u00a0% de ce que j'ai",
    );
  });

  it('should keep the shares under 100 % even when debts sink the net worth below zero', () => {
    render({
      ...twoOwnTypes,
      totals: { ...twoOwnTypes.totals, debts: 20_000, net: -8000 },
    });

    expect(shares()).toHaveLength(2);
  });

  it('should hide the share when a single Type holds everything I own', () => {
    render(populated);

    expect(byTestId('net-worth-section-total')).not.toBeNull();
    expect(shares()).toHaveLength(0);
  });

  it('should show the share on owned Types only', () => {
    render(twoOwnTypes);
    byTestId('net-worth-archived-toggle')!.click();
    fixture.detectChanges();

    expect(sections()).toHaveLength(5);
    expect(
      shares().every((share) => share.closest('[data-testid="net-worth-own"]')),
    ).toBe(true);
    expect(shares()).toHaveLength(2);
  });

  it('renames a Type, own or debt, from its header menu', async () => {
    matDialog.open.mockReturnValue({ afterClosed: () => of('Crédits') });
    store.renameCategory.mockResolvedValue(undefined);
    render(populated);

    const buttons = fixture.nativeElement.querySelectorAll(
      '[data-testid="net-worth-type-menu-button"]',
    ) as NodeListOf<HTMLButtonElement>;
    // The overdrafts card is not a Type: only « Comptes » and « Prêts » rename.
    expect(buttons).toHaveLength(2);
    buttons[1].click();
    fixture.detectChanges();
    document
      .querySelector<HTMLElement>(
        '[data-testid="net-worth-type-rename-action"]',
      )!
      .click();
    await fixture.whenStable();

    expect(matDialog.open).toHaveBeenCalledWith(
      RenameTypeDialog,
      expect.objectContaining({ data: { name: 'Prêts' } }),
    );
    expect(store.renameCategory).toHaveBeenCalledWith(LOANS, 'Crédits');
  });

  it('keeps archived assets out until asked, and out of the category sections', () => {
    render(populated);
    expect(text('net-worth-archived-toggle')).toContain('(1)');
    expect(sections()).toHaveLength(3);

    byTestId('net-worth-archived-toggle')!.click();
    fixture.detectChanges();

    expect(sections()).toHaveLength(4);
    expect(rowNames(sections()[3])).toEqual(['Ancien compte']);
  });

  it('should fold a Type to its total and keep it folded on the next visit', () => {
    render(populated);
    const toggle = () =>
      sections()[1].querySelector<HTMLButtonElement>(
        '[data-testid="net-worth-section-toggle"]',
      )!;
    expect(toggle().getAttribute('aria-expanded')).toBe('true');

    toggle().click();
    fixture.detectChanges();

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(rowNames(sections()[1])).toEqual([]);
    expect(sections()[1].textContent).toContain('3’000');
    expect(rowNames(sections()[0])).toEqual(['UBS']);

    fixture.destroy();
    fixture = TestBed.createComponent(NetWorthPage);
    render(populated);
    expect(rowNames(sections()[1])).toEqual([]);
  });

  it('turns the hero amber, never red, when the net is negative', () => {
    render({
      ...populated,
      totals: { ...populated.totals, gross: 1000, debts: 3300, net: -2300 },
    });

    expect(byTestId('net-worth-hero')!.classList.contains('hero-warning')).toBe(
      true,
    );
    expect(
      byTestId('net-worth-net')!.classList.contains('text-financial-negative'),
    ).toBe(true);
    expect(text('net-worth-hero')).toContain('dépasse');
  });

  it('tells which assets the total leaves out when a rate is missing', () => {
    render({
      ...populated,
      totals: { ...populated.totals, incomplete: true },
      assets: [
        ...populated.assets,
        makeAsset({
          id: 'a5',
          name: 'Livret EUR',
          currency: 'EUR',
          latestValue: 500,
          convertedValue: null,
        }),
      ],
    });

    const notice = text('net-worth-incomplete');
    expect(notice).toContain('EUR');
    expect(notice).toContain('Livret EUR');
  });

  it('hides the incomplete notice when every asset is converted', () => {
    render(populated);

    expect(byTestId('net-worth-incomplete')).toBeNull();
  });

  it('surfaces a refused write in a snackbar instead of failing silently', async () => {
    render(populated);
    store.setArchived.mockRejectedValue(new Error('boom'));

    await fixture.componentInstance['onAction']({
      asset: populated.assets[0],
      action: 'archive',
    });

    expect(store.setArchived).toHaveBeenCalledWith('a1', true);
    expect(snackBar.open).toHaveBeenCalledOnce();
  });

  describe('default account (PUL-378)', () => {
    const rowOf = (name: string) =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="asset-row"]')]
        .map((row) => row as HTMLElement)
        .find((row) => row.textContent?.includes(name))!;
    const badgeNames = () =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="asset-row"]')]
        .filter((row) =>
          row.querySelector('[data-testid="asset-default-chip"]'),
        )
        .map((row) =>
          row
            .querySelector('[data-testid="asset-row-name"]')!
            .textContent!.trim(),
        );
    const chooseFromMenu = async (name: string, action: string) => {
      rowOf(name)
        .querySelector<HTMLElement>('[data-testid="asset-row-menu-button"]')!
        .click();
      fixture.detectChanges();
      document.querySelector<HTMLElement>(`[data-testid="${action}"]`)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('CA47: the badge sits on the default account only', () => {
      defaultAccountId.set('a1');
      render(populated);

      expect(badgeNames()).toEqual(['UBS']);
    });

    // The undo runs a chain of awaited writes: let it settle before asserting.
    const clickUndo = async () => {
      undoClicks.next();
      await new Promise((resolve) => setTimeout(resolve));
    };

    const clickBadge = async () => {
      (
        fixture.nativeElement.querySelector(
          '[data-testid="asset-default-chip"]',
        ) as HTMLElement
      ).click();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    it('CA29, CA47: « Utiliser par défaut… » asks first, then moves the badge and writes the setting', async () => {
      defaultAccountId.set('a1');
      render(populated);

      await chooseFromMenu('Leasing', 'asset-default-action');

      expect(dialogs.confirmDefaultAccount).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'a3' }),
        'set',
      );
      expect(settings.setDefaultAccount).toHaveBeenCalledWith('a3');
      expect(badgeNames()).toEqual(['Leasing']);
    });

    it('CA29: leaving the dialog writes nothing', async () => {
      defaultAccountId.set('a1');
      dialogs.confirmDefaultAccount.mockResolvedValue(false);
      render(populated);

      await chooseFromMenu('Leasing', 'asset-default-action');

      expect(settings.setDefaultAccount).not.toHaveBeenCalled();
      expect(badgeNames()).toEqual(['UBS']);
    });

    it('CA30: the badge reopens the dialog in removal mode, and confirming puts the setting back on « Aucun »', async () => {
      defaultAccountId.set('a1');
      render(populated);

      await clickBadge();

      expect(dialogs.confirmDefaultAccount).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'a1' }),
        'unset',
      );
      expect(settings.setDefaultAccount).toHaveBeenCalledWith(null);
      expect(badgeNames()).toEqual([]);
    });

    it('CA30: leaving the removal dialog keeps the badge', async () => {
      defaultAccountId.set('a1');
      dialogs.confirmDefaultAccount.mockResolvedValue(false);
      render(populated);

      await clickBadge();

      expect(settings.setDefaultAccount).not.toHaveBeenCalled();
      expect(badgeNames()).toEqual(['UBS']);
    });

    it('CA32: archiving says where the account went, and « Annuler » unarchives it', async () => {
      render(populated);

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'archive',
      });

      expect(snackBar.open).toHaveBeenCalledWith(
        'UBS est dans les archives.',
        'Annuler',
        // Masked amounts blur the toast: « Annuler » must stay clickable.
        expect.objectContaining({
          panelClass: ['ph-no-capture', 'amounts-visible'],
        }),
      );
      expect(store.setArchived).toHaveBeenCalledTimes(1);

      await clickUndo();

      expect(store.setArchived).toHaveBeenLastCalledWith('a1', false);
      expect(settings.setDefaultAccount).not.toHaveBeenCalled();
    });

    it('CA32: « Annuler » on the default account gives it its role back', async () => {
      defaultAccountId.set('a1');
      render(populated);
      // The server drops the role with the archiving.
      settings.reload.mockImplementation(() => defaultAccountId.set(null));

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'archive',
      });
      expect(defaultAccountId()).toBeNull();

      await clickUndo();

      expect(store.setArchived).toHaveBeenLastCalledWith('a1', false);
      expect(settings.setDefaultAccount).toHaveBeenCalledWith('a1');
      expect(defaultAccountId()).toBe('a1');
    });

    it('CA32: a refused archiving shows the error and no message', async () => {
      render(populated);
      store.setArchived.mockRejectedValue(new Error('boom'));

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'archive',
      });

      expect(snackBar.open).toHaveBeenCalledOnce();
      expect(snackBar.open.mock.calls[0][0]).not.toContain('archives');
    });

    it('CA32: a refused « Annuler » shows the error and does not touch the default account', async () => {
      defaultAccountId.set('a1');
      render(populated);
      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'archive',
      });
      store.setArchived.mockRejectedValue(new Error('boom'));

      await clickUndo();

      expect(snackBar.open).toHaveBeenCalledTimes(2);
      expect(settings.setDefaultAccount).not.toHaveBeenCalled();
    });

    it('CA35: archiving or deleting reloads the setting the server may have cleared', async () => {
      defaultAccountId.set('a1');
      render(populated);

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'archive',
      });
      expect(settings.reload).toHaveBeenCalledTimes(1);

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'delete',
      });
      expect(store.deleteAsset).toHaveBeenCalledWith('a1');
      expect(settings.reload).toHaveBeenCalledTimes(2);
    });

    it('CA10: « Archiver plutôt » archives the account and deletes nothing', async () => {
      render(populated);
      dialogs.confirmDelete.mockResolvedValue('archive');

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'delete',
      });

      expect(store.setArchived).toHaveBeenCalledWith('a1', true);
      expect(store.deleteAsset).not.toHaveBeenCalled();
      expect(settings.reload).toHaveBeenCalledTimes(1);
    });

    it('CA10: leaving the confirmation changes nothing', async () => {
      render(populated);
      dialogs.confirmDelete.mockResolvedValue(null);

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'delete',
      });

      expect(store.deleteAsset).not.toHaveBeenCalled();
      expect(store.setArchived).not.toHaveBeenCalled();
      expect(settings.reload).not.toHaveBeenCalled();
    });

    it('CA10: a failed dry run shows the error and deletes nothing', async () => {
      render(populated);
      dialogs.confirmDelete.mockRejectedValue(new Error('boom'));

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'delete',
      });

      expect(snackBar.open).toHaveBeenCalled();
      expect(store.deleteAsset).not.toHaveBeenCalled();
    });

    it('CA6: setting the default account apart reloads the setting, which reads « Aucun »', async () => {
      defaultAccountId.set('a1');
      render(populated);
      dialogs.openEdit.mockImplementation(async (...args) => {
        await args.at(-1)({
          updates: { separatedFromBudget: true },
        });
      });
      // The server clears the default; the reload brings that back.
      settings.reload.mockImplementation(() => defaultAccountId.set(null));

      await fixture.componentInstance['onAction']({
        asset: populated.assets[0],
        action: 'edit',
      });
      fixture.detectChanges();

      expect(store.saveAsset).toHaveBeenCalledWith('a1', {
        updates: { separatedFromBudget: true },
      });
      expect(settings.reload).toHaveBeenCalledTimes(1);
      expect(badgeNames()).toEqual([]);
    });

    it('says so when the setting cannot be written', async () => {
      render(populated);
      settings.setDefaultAccount.mockRejectedValue(new Error('boom'));

      await chooseFromMenu('UBS', 'asset-default-action');

      expect(snackBar.open).toHaveBeenCalledOnce();
      expect(badgeNames()).toEqual([]);
    });
  });

  describe('« Noter un virement » (PUL-393)', () => {
    const openMenuOf = (name: string) => {
      [...fixture.nativeElement.querySelectorAll('[data-testid="asset-row"]')]
        .find((row) => row.textContent?.includes(name))!
        .querySelector('[data-testid="asset-row-menu-button"]')
        .click();
      fixture.detectChanges();
    };
    const entry = () =>
      document.querySelector<HTMLElement>(
        '[data-testid="asset-transfer-action"]',
      );

    const write = {
      kind: 'create',
      transfer: { fromAssetId: 'a1', toAssetId: 'a2', amount: 600 },
    };
    let isSaved: boolean | undefined;
    const confirmTransfer = () => {
      isSaved = undefined;
      dialogs.openTransfer.mockImplementation(async (_data, save) => {
        isSaved = await save(write);
      });
    };

    it('CA1: opens the transfer dialog on the account and writes what it confirms', async () => {
      confirmTransfer();
      render(populated);

      openMenuOf('UBS');
      entry()!.click();
      await fixture.whenStable();

      expect(dialogs.openTransfer).toHaveBeenCalledWith(
        { fromId: 'a1' },
        expect.any(Function),
      );
      expect(store.saveTransfer).toHaveBeenCalledWith(write);
      expect(isSaved).toBe(true);
    });

    it('tells the sheet a refused transfer did not go through, in a snackbar', async () => {
      store.saveTransfer.mockRejectedValue(
        new Error('Another write is in flight'),
      );
      confirmTransfer();
      render(populated);

      openMenuOf('UBS');
      entry()!.click();
      await fixture.whenStable();

      expect(isSaved).toBe(false);
      expect(snackBar.open).toHaveBeenCalledOnce();
    });

    it('CA1: a debt has no such entry', () => {
      render(populated);

      openMenuOf('Leasing');

      expect(entry()).toBeNull();
    });
  });

  describe('explainer', () => {
    it('should open by itself once the page settles, then never again on this device', async () => {
      status.set('loading');
      render(undefined);
      expect(dialogs.openIntro).not.toHaveBeenCalled();

      status.set('resolved');
      render(populated);
      await fixture.whenStable();

      expect(dialogs.openIntro).toHaveBeenCalledExactlyOnceWith({
        source: 'auto',
        isEmpty: false,
      });
      expect(
        TestBed.inject(StorageService).get<boolean>(
          STORAGE_KEYS.NET_WORTH_INTRO_SEEN,
        ),
      ).toBe(true);

      render({ ...populated });
      await fixture.whenStable();
      expect(dialogs.openIntro).toHaveBeenCalledOnce();
    });

    it('should not open by itself once seen, nor while loading failed', async () => {
      TestBed.inject(StorageService).set(
        STORAGE_KEYS.NET_WORTH_INTRO_SEEN,
        true,
      );
      render(populated);
      await fixture.whenStable();
      expect(dialogs.openIntro).not.toHaveBeenCalled();

      TestBed.inject(StorageService).remove(STORAGE_KEYS.NET_WORTH_INTRO_SEEN);
      status.set('error');
      render(undefined);
      await fixture.whenStable();
      expect(dialogs.openIntro).not.toHaveBeenCalled();
      expect(byTestId('net-worth-help-button')).toBeNull();
    });

    it('should reopen from « ? » on an empty net worth and lead to the creation form', async () => {
      TestBed.inject(StorageService).set(
        STORAGE_KEYS.NET_WORTH_INTRO_SEEN,
        true,
      );
      render({ ...populated, categories: [], assets: [] });
      dialogs.openIntro.mockResolvedValue('add');

      byTestId('net-worth-help-button')!.click();
      await fixture.whenStable();

      expect(dialogs.openIntro).toHaveBeenCalledWith({
        source: 'help',
        isEmpty: true,
      });
      expect(dialogs.openCreate).toHaveBeenCalledWith(
        [],
        [],
        expect.any(Function),
      );
    });
  });
});
