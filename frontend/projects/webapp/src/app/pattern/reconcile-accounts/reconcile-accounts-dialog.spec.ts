import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LOCALE_ID,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import {
  ANALYTICS_EVENTS,
  type Asset,
  type EarlierSeparatedMonth,
} from 'pulpe-shared';

import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { PostHogService } from '@core/analytics/posthog';
import { ApiError } from '@core/api/api-error';
import { AssetApi } from '@core/asset/asset-api';
import { BudgetApi } from '@core/budget/budget-api';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { createMockDataCache } from '@core/testing';
import { UserSettingsStore } from '@core/user-settings';
import {
  ReconcileAccountsDialog,
  type RealizedPosition,
  type ReconcileAccountsDialogData,
  type ReconcileLedger,
} from './reconcile-accounts-dialog';
import { money } from './reconcile-compare-step';
import { ReconcileReasonsSheet } from './reconcile-reasons-sheet';
import type { AddAccountSheetData } from './reconcile-add-account-sheet';
import { ReconcileSheet } from './reconcile-sheet';

const REALIZED: RealizedPosition = { balance: 1499.99, available: 900 };
const ASSURANCE = createMockBudgetLine({
  id: 'line-assurance',
  name: 'Assurance',
  amount: 100,
});
const ESSENCE = createMockTransaction({
  id: 'tx-essence',
  name: 'Essence',
  amount: 60,
  transactionDate: '2026-11-18T10:00:00+01:00',
});
const BUDGET_ID = '99999999-9999-4999-8999-999999999999';
const PRIVATE_ACCOUNT_NAME = 'Compte Zébulon';
const UBS_ID = '11111111-1111-4111-8111-111111111111';
const POSTFINANCE_ID = '22222222-2222-4222-8222-222222222222';

function daysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function linkedAsset(overrides: Partial<Asset>): Asset {
  return {
    id: UBS_ID,
    categoryId: '33333333-3333-4333-8333-333333333333',
    name: 'Compte UBS',
    currency: 'CHF',
    direction: 'own',
    inPulpe: true,
    separatedFromBudget: false,
    archivedAt: null,
    recordedValue: 12000,
    latestValue: 12000,
    latestRecordedAt: daysAgo(3),
    convertedValue: 12000,
    suggestion: null,
    ...overrides,
  };
}

const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const REVOLUT_ID = '44444444-4444-4444-8444-444444444444';
const UBS = linkedAsset({});
const POSTFINANCE = linkedAsset({
  id: POSTFINANCE_ID,
  name: 'Compte PostFinance',
  recordedValue: 1902.1,
  latestValue: 1902.1,
  latestRecordedAt: daysAgo(1),
});
const REVOLUT = linkedAsset({
  id: REVOLUT_ID,
  name: 'Revolut',
  inPulpe: false,
});

// The month's separated movements, left out unless a scenario is about them.
type SpecLedger = Omit<ReconcileLedger, 'separatedAccounts'> &
  Partial<Pick<ReconcileLedger, 'separatedAccounts'>>;
const withSeparated = (ledger: SpecLedger): ReconcileLedger => ({
  separatedAccounts: [],
  ...ledger,
});

async function setup(
  options: {
    realized?: RealizedPosition;
    ledger?: SpecLedger;
    /** The separated accounts « Choisir » offers; left out, none. */
    separated?: Asset[];
    /** What the server answers after a pointing, for the next read of the accounts. */
    reread?: () => Asset[];
    checkItem?: ReconcileAccountsDialogData['checkItem'];
    uncheckItem?: ReconcileAccountsDialogData['uncheckItem'];
    /** What the server says about past comparisons; `'error'` refuses it. */
    recordAdjustment?: ReconcileAccountsDialogData['recordAdjustment'];
    /** My accounts in « Mon patrimoine »; left out, the feature is off. */
    accounts?: Asset[];
    recordSnapshots?: AssetApi['recordSnapshots$'];
    showGuide?: boolean;
    /** The « I no longer change your accounts' values » notice: seen unless a case is about it. */
    noticeSeen?: boolean;
    defaultAccountId?: string | null;
    /** Names and sides remembered on this device. */
    free?: { name: string; side: 'own' | 'owe' }[];
    /** What the reasons sheet answers. */
    sheetAnswer?: unknown;
    /** One answer per opening, in order; wins over `sheetAnswer`. */
    sheetAnswers?: unknown[];
    payDayOfMonth?: number;
    /** What the server still has to point in the months before; `'error'` refuses the read. */
    earlier?:
      | EarlierSeparatedMonth[]
      | 'error'
      | (() => EarlierSeparatedMonth[]);
  } = {},
) {
  localStorage.clear();
  if (options.noticeSeen !== false) {
    localStorage.setItem(
      STORAGE_KEYS.RECONCILE_VALUES_NOTICE_SEEN,
      JSON.stringify({ version: 1, data: true, updatedAt: '2026-12-02' }),
    );
  }
  if (options.free) {
    localStorage.setItem(
      STORAGE_KEYS.RECONCILE_FREE_ACCOUNTS,
      JSON.stringify({
        version: 1,
        data: options.free,
        updatedAt: new Date().toISOString(),
      }),
    );
  }
  const backdropClick = new Subject<MouseEvent>();
  const keydownEvents = new Subject<KeyboardEvent>();
  const dialogRef = {
    close: vi.fn(),
    backdropClick: () => backdropClick,
    keydownEvents: () => keydownEvents,
  };
  const postHog = { captureEvent: vi.fn() };
  const realized = signal<RealizedPosition | null>(
    options.realized ?? REALIZED,
  );
  const ledger = signal<ReconcileLedger | null>(
    withSeparated(options.ledger ?? { budgetLines: [], transactions: [] }),
  );
  const data: ReconcileAccountsDialogData = {
    realized,
    ledger,
    checkItem: options.checkItem ?? vi.fn().mockResolvedValue(undefined),
    uncheckItem: options.uncheckItem ?? vi.fn().mockResolvedValue(undefined),
    currency: signal('CHF'),
    budgetId: BUDGET_ID,
    period: { month: 11, year: 2026 },
    recordAdjustment:
      options.recordAdjustment ?? vi.fn().mockResolvedValue(true),
    viewItemsToCheck: vi.fn(),
    netWorth: options.accounts
      ? {
          items: options.accounts,
          separated: options.separated ?? [],
          categories: [{ id: CATEGORY_ID, name: 'Comptes', total: 0 }],
        }
      : null,
    showGuide: options.showGuide ?? false,
  };
  const assetApi = {
    cache: createMockDataCache(),
    syncWithBudget: vi.fn(),
    update$: vi.fn(() => of({ success: true as const, data: UBS })),
    create$: vi.fn(() => of({ success: true as const, data: UBS })),
    createCategory$: vi.fn(),
    getNetWorth$: vi.fn(() =>
      of({
        success: true as const,
        data: {
          totals: {
            baseCurrency: 'CHF' as const,
            gross: 0,
            debts: 0,
            net: 0,
            incomplete: false,
          },
          categories: [],
          assets: options.reread?.() ?? options.separated ?? [],
          rates: {},
        },
      }),
    ),
    recordSnapshots$: vi.fn(
      options.recordSnapshots ??
        (() =>
          of({
            success: true as const,
            data: { recordedAt: '2026-11-03T10:00:00.000Z' },
          })),
    ),
  };
  const budgetApi = {
    cache: createMockDataCache(),
    earlierSeparatedMovements$: vi.fn(() => {
      const { earlier } = options;
      if (earlier === 'error') return throwError(() => new Error('refused'));
      return of(typeof earlier === 'function' ? earlier() : (earlier ?? []));
    }),
    toggleBudgetLineCheck$: vi.fn(() => of({ success: true as const })),
    toggleTransactionCheck$: vi.fn(() => of({ success: true as const })),
  };
  const sheet = {
    open: vi.fn(() =>
      Promise.resolve(
        options.sheetAnswers
          ? options.sheetAnswers.shift()
          : options.sheetAnswer,
      ),
    ),
  };
  const snackBar = { open: vi.fn() };

  TestBed.configureTestingModule({
    imports: [ReconcileAccountsDialog],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      { provide: LOCALE_ID, useValue: 'fr-CH' },
      { provide: MatDialogRef, useValue: dialogRef },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: PostHogService, useValue: postHog },
      { provide: AssetApi, useValue: assetApi },
      { provide: BudgetApi, useValue: budgetApi },
      { provide: MatSnackBar, useValue: snackBar },
      { provide: ReconcileSheet, useValue: sheet },
      {
        provide: UserSettingsStore,
        useValue: {
          payDayOfMonth: signal(options.payDayOfMonth ?? null),
          currency: signal('CHF'),
          defaultAccountId: signal(options.defaultAccountId ?? null),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ReconcileAccountsDialog);
  fixture.detectChanges();
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;

  // A macrotask first, so a settled write has run its continuation.
  const render = async () => {
    await new Promise((settle) => setTimeout(settle));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const byTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    host.querySelector<T>(`[data-testid="${id}"]`);
  const allByTestId = <T extends HTMLElement = HTMLElement>(id: string) =>
    Array.from(host.querySelectorAll<T>(`[data-testid="${id}"]`));
  const type = async (input: HTMLElement | null | undefined, value: string) => {
    if (!(input instanceof HTMLInputElement)) {
      throw new Error('input not rendered');
    }
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await render();
  };
  const click = async (element: HTMLElement | null | undefined) => {
    if (!element) throw new Error('element not rendered');
    element.click();
    await render();
  };

  return {
    fixture,
    host,
    dialogRef,
    data,
    realized,
    ledger: {
      set: (next: SpecLedger) => ledger.set(withSeparated(next)),
    },
    postHog,
    assetApi,
    budgetApi,
    snackBar,
    sheet,
    backdropClick,
    keydownEvents,
    render,
    byTestId,
    allByTestId,
    type,
    click,
  };
}

async function compare(
  view: Awaited<ReturnType<typeof setup>>,
  ...amounts: string[]
) {
  for (const [index, amount] of amounts.entries()) {
    await view.type(view.allByTestId('reconcile-amount-input')[index], amount);
  }
  await view.click(view.byTestId('reconcile-next-button'));
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => (resolve = settle));
  return { promise, resolve };
}

// What session replay serializes: the attributes and text of every element
// outside a `ph-no-capture` subtree, which posthog-js blocks whole.
function recordedValues(host: HTMLElement): string[] {
  return [host, ...Array.from(host.querySelectorAll('*'))]
    .filter((element) => !element.closest('.ph-no-capture'))
    .flatMap((element) => [
      ...Array.from(element.attributes, (attribute) => attribute.value),
      ...Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent ?? ''),
    ]);
}

describe('ReconcileAccountsDialog', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  describe('the guide', () => {
    it('should start on step 1 when the guide was already seen', async () => {
      const view = await setup();

      expect(view.byTestId('reconcile-guide')).toBeNull();
      expect(view.byTestId('reconcile-accounts-step')).not.toBeNull();
      expect(view.host.classList).not.toContain('guide-open');
    });

    it('should start on the guide the first time, then land on step 1 from « Comparer maintenant »', async () => {
      const view = await setup({ showGuide: true });

      expect(view.byTestId('reconcile-guide')).not.toBeNull();
      expect(view.host.classList).toContain('guide-open');
      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
        { source: 'auto' },
      );

      await view.click(view.byTestId('reconcile-guide-primary'));
      await view.click(view.byTestId('reconcile-guide-primary'));
      await view.click(view.byTestId('reconcile-guide-primary'));

      expect(view.byTestId('reconcile-guide')).toBeNull();
      expect(view.host.classList).not.toContain('guide-open');
      expect(view.byTestId('reconcile-accounts-step')).not.toBeNull();
    });

    it('should not leave the replayed guide on a repeated Escape keydown', async () => {
      const view = await setup();
      await view.click(view.byTestId('reconcile-guide-help-button'));

      view.keydownEvents.next(
        new KeyboardEvent('keydown', { key: 'Escape', repeat: true }),
      );
      await view.render();

      expect(view.byTestId('reconcile-guide')).not.toBeNull();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });

    it('should replay from « ? » on the step it came from, typed values kept', async () => {
      const view = await setup();
      await view.type(view.byTestId('reconcile-amount-input'), '890');
      await view.click(view.byTestId('reconcile-next-button'));
      expect(view.byTestId('reconcile-compare-step')).not.toBeNull();

      await view.click(view.byTestId('reconcile-guide-help-button'));
      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_GUIDE_VIEWED,
        { source: 'help' },
      );
      await view.click(view.byTestId('reconcile-guide-skip'));

      expect(view.byTestId('reconcile-guide')).toBeNull();
      expect(view.byTestId('reconcile-compare-step')).not.toBeNull();
      await view.click(view.byTestId('reconcile-back-button'));
      expect(
        view.byTestId<HTMLInputElement>('reconcile-amount-input')?.value,
      ).toBe('890');
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });

    it('should go back to the step, values kept, on Escape or backdrop when replayed from « ? »', async () => {
      const view = await setup();
      await view.type(view.byTestId('reconcile-amount-input'), '890');
      await view.click(view.byTestId('reconcile-guide-help-button'));

      view.keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));
      await view.render();
      expect(view.byTestId('reconcile-guide')).toBeNull();
      expect(view.dialogRef.close).not.toHaveBeenCalled();

      await view.click(view.byTestId('reconcile-guide-help-button'));
      view.backdropClick.next(new MouseEvent('click'));
      await view.render();
      expect(view.byTestId('reconcile-guide')).toBeNull();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
      expect(
        view.byTestId<HTMLInputElement>('reconcile-amount-input')?.value,
      ).toBe('890');
    });

    it('should close the whole dialog on Escape when the guide opened by itself', async () => {
      const view = await setup({ showGuide: true });

      view.keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));
      await view.render();

      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should name the dialog « Comparer avec mes comptes » and the help button for screen readers', async () => {
      const view = await setup();

      expect(view.host.querySelector('h2')?.textContent?.trim()).toBe(
        'Comparer avec mes comptes',
      );
      expect(
        view
          .byTestId('reconcile-guide-help-button')
          ?.getAttribute('aria-label'),
      ).toBe('Revoir le guide');
    });
  });

  describe('step 1 — the accounts', () => {
    it('should have no way back, only the close button, and ask « Étape 1 sur 2 »', async () => {
      const view = await setup();

      expect(view.byTestId('reconcile-back-button')).toBeNull();
      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        "Combien as-tu aujourd'hui ?",
      );
      expect(view.byTestId('reconcile-accounts-step')?.textContent).toContain(
        'Étape 1 sur 2',
      );
      await view.click(view.byTestId('reconcile-close-button'));
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
    });

    it('should show the timing tip under the heading', async () => {
      const view = await setup();

      expect(view.byTestId('reconcile-timing-tip')?.textContent).toContain(
        'Le plus simple : compare le jour de ta paie, juste après le débit de ta carte.',
      );
      const heading = view.byTestId('reconcile-step-heading')!;
      expect(
        heading.compareDocumentPosition(
          view.byTestId('reconcile-timing-tip')!,
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it('should start with a single empty amount and keep « Comparer » disabled until it reads', async () => {
      const view = await setup();

      expect(view.allByTestId('reconcile-amount-input')).toHaveLength(1);
      const next = view.byTestId<HTMLButtonElement>('reconcile-next-button');
      expect(next?.textContent).toContain('Comparer');
      expect(next?.disabled).toBe(true);

      await view.type(view.byTestId('reconcile-amount-input'), '12.');
      expect(next?.disabled).toBe(true);

      await view.type(view.byTestId('reconcile-amount-input'), '1250.40');
      expect(next?.disabled).toBe(false);
    });

    it('should total what I have minus what I owe, and say so only with a « Je dois » row', async () => {
      const view = await setup({
        free: [
          { name: 'Revolut', side: 'own' },
          { name: 'Carte', side: 'owe' },
        ],
      });
      expect(view.byTestId('reconcile-total-breakdown')).toBeNull();
      await view.type(view.allByTestId('reconcile-amount-input')[0], '1000');
      await view.type(view.allByTestId('reconcile-amount-input')[1], '800');

      expect(view.byTestId('reconcile-total')?.textContent).toContain('200.00');
      expect(
        view
          .byTestId('reconcile-total-breakdown')
          ?.textContent?.replace(/\s+/g, ' '),
      ).toContain('1’000.00 CHF − 800.00 CHF que tu dois');
      // « Masquer les montants » blurs the two amounts, never « que tu dois ».
      const breakdown = view.byTestId('reconcile-total-breakdown');
      expect(breakdown?.closest('.ph-no-capture')).toBeNull();
      expect(
        Array.from(
          breakdown?.querySelectorAll('.ph-no-capture') ?? [],
          (element) => element.textContent,
        ),
      ).toEqual([money(1000, 'CHF'), money(800, 'CHF')]);
    });

    it('should count each « Je dois » row against the total as a magnitude', async () => {
      const view = await setup({
        free: [
          { name: 'Revolut', side: 'own' },
          { name: 'Carte', side: 'owe' },
          { name: 'Klarna', side: 'owe' },
        ],
      });
      await view.type(view.allByTestId('reconcile-amount-input')[0], '3000');
      await view.type(view.allByTestId('reconcile-amount-input')[1], '800');
      await view.type(view.allByTestId('reconcile-amount-input')[2], '-200');

      expect(view.byTestId('reconcile-total')?.textContent).toContain(
        '2’000.00',
      );
      expect(
        view
          .byTestId('reconcile-total-breakdown')
          ?.textContent?.replace(/\s+/g, ' '),
      ).toContain('3’000.00 CHF − 1’000.00 CHF que tu dois');
    });

    it('should show the card help until a « Je dois » row exists, and focus its name', async () => {
      const view = await setup();
      expect(view.byTestId('reconcile-card-help')).not.toBeNull();

      await view.click(view.byTestId('reconcile-add-owe-help-button'));

      expect(view.byTestId('reconcile-card-help')).toBeNull();
      const names = view.allByTestId('reconcile-label-input');
      expect(names).toHaveLength(2);
      expect(document.activeElement).toBe(names[1]);
      expect(
        view
          .allByTestId('reconcile-side-owe-radio')[1]
          .classList.contains('mat-button-toggle-checked'),
      ).toBe(true);
    });

    it('should remove a row through a button that names it, leaving Mon patrimoine alone', async () => {
      const view = await setup({
        accounts: [UBS],
        free: [{ name: 'Revolut', side: 'own' }],
      });
      expect(
        view
          .allByTestId('reconcile-remove-button')
          .map((button) => button.getAttribute('aria-label')),
      ).toEqual([
        'Retirer Compte UBS de la liste',
        'Retirer Revolut de la liste',
      ]);

      await view.click(view.allByTestId('reconcile-remove-button')[0]);

      expect(view.allByTestId('reconcile-account-row')).toHaveLength(1);
      expect(view.assetApi.update$).not.toHaveBeenCalled();
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });

    it('should keep account names out of everything session replay records', async () => {
      const view = await setup({
        accounts: [UBS],
        free: [{ name: PRIVATE_ACCOUNT_NAME, side: 'own' }],
      });

      expect(
        view.allByTestId('reconcile-label-input')[0].closest('.ph-no-capture'),
      ).not.toBeNull();
      expect(
        recordedValues(view.host).filter(
          (value) =>
            value.includes(PRIVATE_ACCOUNT_NAME) ||
            value.includes('Compte UBS'),
        ),
      ).toEqual([]);
    });

    it('should refuse an unreadable amount and keep the total back', async () => {
      const view = await setup();
      const amount = view.byTestId<HTMLInputElement>('reconcile-amount-input');
      await view.type(amount, '-80');
      expect(view.byTestId('reconcile-total')?.textContent).toContain('−80.00');

      await view.type(amount, '12abc');
      amount?.dispatchEvent(new Event('blur'));
      await view.render();

      expect(view.host.textContent).toContain(
        'Saisis un montant comme 1250.40 ou -80',
      );
      expect(view.byTestId('reconcile-total')?.textContent).not.toContain(
        '−80.00',
      );
      expect(
        view.byTestId<HTMLButtonElement>('reconcile-next-button')?.disabled,
      ).toBe(true);
    });

    it('should remember the names and sides of free rows on « Comparer », never their amounts', async () => {
      const view = await setup({ free: [{ name: 'Revolut', side: 'own' }] });
      await view.type(view.allByTestId('reconcile-amount-input')[0], '1000');

      await view.click(view.byTestId('reconcile-next-button'));

      const stored = localStorage.getItem(STORAGE_KEYS.RECONCILE_FREE_ACCOUNTS);
      expect(stored).toContain('Revolut');
      expect(stored).not.toContain('1000');
    });

    it('should forget a removed free row at the next « Comparer », and keep nothing when step 1 is abandoned', async () => {
      const view = await setup({
        free: [
          { name: 'Revolut', side: 'own' },
          { name: 'Klarna', side: 'owe' },
        ],
      });
      await view.type(view.allByTestId('reconcile-amount-input')[0], '10');
      await view.click(view.allByTestId('reconcile-remove-button')[1]);
      await view.click(view.byTestId('reconcile-close-button'));
      expect(
        localStorage.getItem(STORAGE_KEYS.RECONCILE_FREE_ACCOUNTS),
      ).toContain('Klarna');

      await view.click(view.byTestId('reconcile-next-button'));

      const stored = localStorage.getItem(STORAGE_KEYS.RECONCILE_FREE_ACCOUNTS);
      expect(stored).toContain('Revolut');
      expect(stored).not.toContain('Klarna');
    });

    it('should open on the remembered free rows with empty amounts', async () => {
      const view = await setup({
        free: [
          { name: 'Revolut', side: 'own' },
          { name: 'Klarna', side: 'owe' },
        ],
      });

      expect(
        view
          .allByTestId<HTMLInputElement>('reconcile-label-input')
          .map((input) => input.value),
      ).toEqual(['Revolut', 'Klarna']);
      expect(
        view
          .allByTestId<HTMLInputElement>('reconcile-amount-input')
          .map((input) => input.value),
      ).toEqual(['', '']);
    });
  });

  describe('step 2 — the comparison', () => {
    it('should title the gap', async () => {
      const view = await setup({ realized: { ...REALIZED, balance: 1050 } });
      await compare(view, '950');

      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        'Tes comptes ont 100.00 CHF de moins que Pulpe',
      );
      expect(view.byTestId('reconcile-close-button')).toBeNull();
    });

    it('should move focus to the heading of each step it reaches, scroll reset', async () => {
      const view = await setup();
      const content = view.host.querySelector(
        'mat-dialog-content',
      ) as HTMLElement;
      const scrollTo = vi.fn();
      content.scrollTo = scrollTo;
      await compare(view, '1500');

      expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
      expect(document.activeElement).toBe(
        view.byTestId('reconcile-step-heading'),
      );

      await view.click(view.byTestId('reconcile-back-button'));

      expect(document.activeElement?.textContent).toContain(
        "Combien as-tu aujourd'hui ?",
      );
    });

    it('should keep the typed accounts when going back to step 1', async () => {
      const view = await setup({ free: [{ name: 'Joint', side: 'own' }] });
      await compare(view, '1500');

      await view.click(view.byTestId('reconcile-back-button'));

      expect(
        view.byTestId<HTMLInputElement>('reconcile-amount-input')?.value,
      ).toBe('1500');
      expect(
        view.byTestId<HTMLInputElement>('reconcile-label-input')?.value,
      ).toBe('Joint');
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });
  });

  describe('suggestions', () => {
    it('should check a movement of the month through the page, then strike the old figure', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [ASSURANCE], transactions: [ESSENCE] },
      });
      await compare(view, '950');
      expect(
        view
          .allByTestId('reconcile-suggestion')
          .map((row) => row.textContent?.replace(/\s+/g, ' ').trim()),
      ).toEqual([
        expect.stringContaining('Assurance'),
        expect.stringContaining('Essence'),
      ]);

      await view.click(view.allByTestId('reconcile-suggestion')[1]);
      expect(view.data.checkItem).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'transaction', id: 'tx-essence' }),
      );
      // The page applies the check: its figures move.
      view.realized.set({ ...REALIZED, balance: 990 });
      view.ledger.set({
        budgetLines: [ASSURANCE],
        transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
      });
      await view.render();

      expect(view.byTestId('reconcile-compared-before')?.textContent).toBe(
        '1’050.00 CHF',
      );
      expect(view.byTestId('reconcile-found')?.textContent).toContain(
        '60.00 CHF trouvés',
      );
      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        '40.00 CHF de moins',
      );
    });

    // The API toggles: a second press while the first is out would uncheck the item.
    it('should make one check when a suggestion is pressed twice while its check is out', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [ASSURANCE], transactions: [ESSENCE] },
        checkItem: vi.fn(() => new Promise<void>(() => undefined)),
      });
      await compare(view, '950');

      await view.click(view.allByTestId('reconcile-suggestion')[1]);
      await view.click(view.allByTestId('reconcile-suggestion')[1]);

      expect(view.data.checkItem).toHaveBeenCalledTimes(1);
    });

    // Pulpe 1 050.00, the accounts 900.00: two checks of 60.00 and 40.00
    // leave 50.00 to find.
    it('should keep the figure from before the first check, and add up what each check found', async () => {
      const pharmacie = {
        ...ESSENCE,
        id: 'tx-pharmacie',
        name: 'Pharmacie',
        amount: 40,
      };
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [], transactions: [ESSENCE, pharmacie] },
      });
      await compare(view, '900');
      const checkRow = async (name: string) =>
        view.click(
          view
            .allByTestId('reconcile-suggestion')
            .find((row) => row.textContent?.includes(name)),
        );

      await checkRow('Essence');
      view.realized.set({ ...REALIZED, balance: 990 });
      view.ledger.set({
        budgetLines: [],
        transactions: [
          { ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' },
          pharmacie,
        ],
      });
      await view.render();
      await checkRow('Pharmacie');
      view.realized.set({ ...REALIZED, balance: 950 });
      view.ledger.set({
        budgetLines: [],
        transactions: [
          { ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' },
          { ...pharmacie, checkedAt: '2026-11-20T10:05:00Z' },
        ],
      });
      await view.render();

      expect(view.data.checkItem).toHaveBeenCalledTimes(2);
      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        `${money(50, 'CHF')} de moins`,
      );
      expect(view.byTestId('reconcile-compared')?.textContent).toBe(
        money(950, 'CHF'),
      );
      expect(view.byTestId('reconcile-compared-before')?.textContent).toBe(
        money(1050, 'CHF'),
      );
      expect(view.byTestId('reconcile-found')?.textContent).toContain(
        `${money(100, 'CHF')} trouvés`,
      );
    });

    // The page applies each toggle to its own figures, as its store does.
    describe('reversible checks', () => {
      const PHARMACIE = {
        ...ESSENCE,
        id: 'tx-pharmacie',
        name: 'Pharmacie',
        amount: 40,
      };
      const ASSURANCE_TX = {
        ...ESSENCE,
        id: 'tx-assurance',
        name: 'Assurance',
        amount: 100,
      };
      const CHECKED_AT = '2026-11-20T10:00:00Z';

      async function setupPage(
        bank: string,
        options: {
          refuse?: boolean;
          checked?: (typeof ESSENCE)[];
          payDayOfMonth?: number;
        } = {},
      ) {
        const state = {
          transactions: [
            ASSURANCE_TX,
            ESSENCE,
            PHARMACIE,
            ...(options.checked ?? []).map((t) => ({
              ...t,
              checkedAt: CHECKED_AT,
            })),
          ],
          balance: 1050,
        };
        const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
        const toggle = (isChecked: boolean) =>
          vi.fn(async ({ id }: { id: string }) => {
            if (options.refuse) return;
            const item = state.transactions.find((t) => t.id === id)!;
            state.transactions = state.transactions.map((t) =>
              t.id === id
                ? { ...t, checkedAt: isChecked ? CHECKED_AT : null }
                : t,
            );
            state.balance += isChecked ? -item.amount : item.amount;
            holder.view!.realized.set({ ...REALIZED, balance: state.balance });
            holder.view!.ledger.set({
              budgetLines: [],
              transactions: state.transactions,
            });
          });
        const view = await setup({
          realized: { ...REALIZED, balance: state.balance },
          ledger: { budgetLines: [], transactions: state.transactions },
          checkItem: toggle(true),
          uncheckItem: toggle(false),
          payDayOfMonth: options.payDayOfMonth,
        });
        holder.view = view;
        await compare(view, bank);
        return view;
      }

      const rows = (view: Awaited<ReturnType<typeof setup>>) =>
        view.allByTestId('reconcile-suggestion').map((row) => ({
          name: row.textContent?.match(/Assurance|Essence|Pharmacie/)?.[0],
          checked: row.getAttribute('aria-checked'),
        }));
      const tap = (view: Awaited<ReturnType<typeof setup>>, name: string) =>
        view.click(
          view
            .allByTestId('reconcile-suggestion')
            .find((row) => row.textContent?.includes(name)),
        );

      it('should keep a checked row in its place, checked, and recalculate the figures (CA5)', async () => {
        const view = await setupPage('950');
        const before = rows(view).map(({ name }) => name);
        const place = before.indexOf('Essence');

        await tap(view, 'Essence');

        expect(view.data.checkItem).toHaveBeenCalledTimes(1);
        expect(rows(view)[place]).toEqual({ name: 'Essence', checked: 'true' });
        expect(view.byTestId('reconcile-found')?.textContent).toContain(
          `${money(60, 'CHF')} trouvés`,
        );
      });

      it('should uncheck the row on a second tap and recalculate the figures (CA6)', async () => {
        const view = await setupPage('950');
        await tap(view, 'Essence');

        await tap(view, 'Essence');

        expect(view.data.uncheckItem).toHaveBeenCalledTimes(1);
        expect(view.data.checkItem).toHaveBeenCalledTimes(1);
        expect(rows(view).find(({ name }) => name === 'Essence')?.checked).toBe(
          'false',
        );
        expect(view.byTestId('reconcile-compared')?.textContent).toBe(
          money(1050, 'CHF'),
        );
        expect(view.byTestId('reconcile-found')).toBeNull();
      });

      it('should never list an item checked before the dialog opened (CA7)', async () => {
        const view = await setupPage('950', {
          checked: [{ ...ESSENCE, id: 'tx-old', name: 'Loyer', amount: 5 }],
        });

        expect(view.host.textContent).not.toContain('Loyer');
        expect(view.data.uncheckItem).not.toHaveBeenCalled();
      });

      it('should stay on the list at a gap of 0, then end matched on the explicit button (CA8, CA9)', async () => {
        const view = await setupPage('950');
        expect(view.byTestId('reconcile-continue-button')).toBeNull();
        expect(view.byTestId('reconcile-suggestions-lead')).not.toBeNull();

        await tap(view, 'Assurance');

        expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
          'Pareil des deux côtés',
        );
        expect(view.allByTestId('reconcile-suggestion')).toHaveLength(1);
        expect(view.byTestId('reconcile-suggestions-lead')).toBeNull();
        expect(view.byTestId('reconcile-finish-button')).toBeNull();
        expect(view.byTestId('reconcile-dismiss-button')).toBeNull();
        const button = view.byTestId('reconcile-continue-button');
        expect(button?.textContent).toContain(
          "C'est bon, pareil des deux côtés",
        );
        expect(view.byTestId('reconcile-leave-button')).not.toBeNull();

        await view.click(button);

        expect(view.byTestId('reconcile-finish-button')).not.toBeNull();
        expect(view.allByTestId('reconcile-suggestion')).toHaveLength(0);
      });

      it('should offer Continuer as the one filled button once a row is checked, with « Aucun… » as text (CA9)', async () => {
        const view = await setupPage('950');
        const dismissBefore = view.byTestId('reconcile-dismiss-button');
        expect(dismissBefore?.className).toContain('mat-mdc-outlined-button');

        await tap(view, 'Essence');

        const continueButton = view.byTestId('reconcile-continue-button');
        expect(continueButton?.textContent).toContain('Continuer');
        expect(continueButton?.className).toContain(
          'mat-mdc-unelevated-button',
        );
        expect(
          view.byTestId('reconcile-dismiss-button')?.className,
        ).not.toContain('mat-mdc-outlined-button');
      });

      it.each([
        ['smallGap', '945', 'Assurance', null, 'reconcile-small-gap'],
        ['largeGap', '950', 'Essence', null, 'reconcile-large-gap'],
        // The page moved on its own while the list was open.
        ['moreOnAccounts', '950', 'Pharmacie', 850, 'reconcile-large-gap'],
      ])(
        'should go to %s on Continuer once the list is left (CA9)',
        async (_screen, bank, name, laterBalance, testId) => {
          const view = await setupPage(bank);
          await tap(view, name);
          if (laterBalance !== null) {
            view.realized.set({ ...REALIZED, balance: laterBalance });
            await view.render();
            expect(view.allByTestId('reconcile-suggestion')).not.toHaveLength(
              0,
            );
          }

          await view.click(view.byTestId('reconcile-continue-button'));

          expect(view.allByTestId('reconcile-suggestion')).toHaveLength(0);
          expect(view.byTestId(testId)).not.toBeNull();
        },
      );

      it('should go to salaryEarly on Continuer when the pay day is close (CA9)', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2026, 10, 23));
        try {
          const view = await setupPage('950', { payDayOfMonth: 25 });
          await tap(view, 'Pharmacie');
          view.realized.set({ ...REALIZED, balance: 850 });
          await view.render();

          await view.click(view.byTestId('reconcile-continue-button'));

          expect(view.byTestId('reconcile-salary-early')).not.toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it('should give the displayed state back when the page refuses the check (CA10)', async () => {
        const view = await setupPage('950', { refuse: true });

        await tap(view, 'Essence');

        expect(view.data.checkItem).toHaveBeenCalledTimes(1);
        expect(rows(view).find(({ name }) => name === 'Essence')?.checked).toBe(
          'false',
        );
        expect(view.byTestId('reconcile-compared')?.textContent).toBe(
          money(1050, 'CHF'),
        );
        // Nothing was checked: the footer still offers « Rien ne correspond », not « Continuer ».
        expect(view.byTestId('reconcile-continue-button')).toBeNull();
        expect(view.byTestId('reconcile-dismiss-button')).not.toBeNull();
      });

      it('should keep the checks on the page when the dialog closes (CA10)', async () => {
        const view = await setupPage('950');
        await tap(view, 'Essence');

        view.byTestId('reconcile-close-button')?.click();

        expect(view.data.uncheckItem).not.toHaveBeenCalled();
      });
    });

    it('should open the items still to check', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: {
          budgetLines: [ASSURANCE, { ...ASSURANCE, id: 'line-2', amount: 200 }],
          transactions: [ESSENCE, { ...ESSENCE, id: 'tx-2', amount: 250 }],
        },
      });
      await compare(view, '950');

      const link = view.byTestId('reconcile-view-items-button');
      expect(link?.textContent).toContain('Voir les 2 autres à cocher');
      await view.click(link);
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(view.data.viewItemsToCheck).toHaveBeenCalledTimes(1);
    });

    it('should complete with nothing noted on « Laisser comme ça »', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
      });
      await compare(view, '950');

      await view.click(view.byTestId('reconcile-leave-button'));

      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        'account_reconciliation_completed',
        { adjustment_kind: 'none' },
      );
      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should speak of the card and remove the « Je dois » rows from the comparison', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        free: [
          { name: 'UBS', side: 'own' },
          { name: 'Visa', side: 'owe' },
        ],
      });
      await compare(view, '1750', '800');

      expect(view.byTestId('reconcile-compare-step')?.textContent).toContain(
        'Coche les achats faits avec ta carte.',
      );
      // From the keyboard: the button holds the focus when it is pressed.
      view.byTestId('reconcile-remove-owe-button')?.focus();
      await view.click(view.byTestId('reconcile-remove-owe-button'));

      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        'Tes comptes ont 700.00 CHF de plus que Pulpe',
      );
      // Not the emptied suggestions list: its actions are gone, the large-gap screen answers.
      expect(view.byTestId('reconcile-large-gap')).not.toBeNull();
      expect(view.byTestId('reconcile-dismiss-button')).toBeNull();
      // The button left with the focus: the heading takes it.
      expect(document.activeElement).toBe(
        view.byTestId('reconcile-step-heading'),
      );
      await view.click(view.byTestId('reconcile-back-button'));
      expect(view.allByTestId('reconcile-amount-input')).toHaveLength(1);
    });

    // Owing 0 still offers it: the card row is what makes the lead speak of the card.
    it.each(['200', '0'])(
      'should offer to remove the card when it is the only account (owing %s), then go back to the balances',
      async (owed) => {
        const view = await setup({
          realized: { ...REALIZED, balance: 1050 },
          ledger: { budgetLines: [], transactions: [ESSENCE] },
          free: [{ name: 'Visa', side: 'owe' }],
        });
        await compare(view, owed);

        await view.click(view.byTestId('reconcile-remove-owe-button'));

        expect(view.byTestId('reconcile-compare-step')).toBeNull();
        expect(view.byTestId('reconcile-accounts-step')).not.toBeNull();
      },
    );

    it('should drop what was found but keep the struck figure once removing « Je dois » moves the accounts total', async () => {
      const pharmacie = { ...ESSENCE, id: 'tx-pharmacie', amount: 40 };
      const view = await setup({
        realized: { ...REALIZED, balance: 1050 },
        ledger: { budgetLines: [], transactions: [ESSENCE, pharmacie] },
        free: [
          { name: 'UBS', side: 'own' },
          { name: 'Visa', side: 'owe' },
        ],
      });
      await compare(view, '1750', '800');
      await view.click(
        view
          .allByTestId('reconcile-suggestion')
          .find((row) => row.textContent?.includes('Essence')),
      );
      view.realized.set({ ...REALIZED, balance: 990 });
      view.ledger.set({
        budgetLines: [],
        transactions: [
          { ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' },
          pharmacie,
        ],
      });
      await view.render();
      expect(view.byTestId('reconcile-found')).not.toBeNull();

      await view.click(view.byTestId('reconcile-remove-owe-button'));

      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        'Tes comptes ont 760.00\u00a0CHF de plus que Pulpe',
      );
      expect(view.byTestId('reconcile-found')).toBeNull();
      // The checked balance did move: its old figure stays struck.
      expect(view.byTestId('reconcile-compared-before')?.textContent).toBe(
        money(1050, 'CHF'),
      );
    });
  });

  describe('gaps below and the noted entry', () => {
    // A saving is no expense: the button stops naming one, the card lead stays.
    it.each([
      { owe: false, lead: "Coche les dépenses et l'épargne" },
      { owe: true, lead: 'Coche les achats faits avec ta carte.' },
    ])(
      'should offer « Rien ne correspond » when a saving is suggested (« Je dois » row: $owe)',
      async ({ owe, lead }) => {
        const view = await setup({
          realized: { ...REALIZED, balance: 1050 },
          ledger: {
            budgetLines: [
              createMockBudgetLine({
                id: 'line-epargne',
                name: 'Épargne',
                amount: 100,
                kind: 'saving',
              }),
            ],
            transactions: [],
          },
          free: owe
            ? [
                { name: 'UBS', side: 'own' },
                { name: 'Visa', side: 'owe' },
              ]
            : undefined,
        });
        await compare(view, ...(owe ? ['1750', '800'] : ['950']));

        expect(view.byTestId('reconcile-compare-step')?.textContent).toContain(
          lead,
        );
        expect(
          view.byTestId('reconcile-dismiss-button')?.textContent?.trim(),
        ).toBe('Rien ne correspond');
        await view.click(view.byTestId('reconcile-dismiss-button'));
        expect(view.byTestId('reconcile-large-gap')).not.toBeNull();
      },
    );

    it('should speak of incomes when the accounts hold more, down to the small gap example', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 900 },
        ledger: {
          budgetLines: [],
          transactions: [{ ...ESSENCE, kind: 'income', amount: 2 }],
        },
      });
      await compare(view, '902.40');
      expect(view.byTestId('reconcile-dismiss-button')?.textContent).toContain(
        'Aucun revenu ne correspond',
      );

      await view.click(view.byTestId('reconcile-dismiss-button'));
      expect(view.byTestId('reconcile-small-gap')?.textContent).toContain(
        'Café · payé 3.00 · noté 3.80',
      );
    });

    it('should offer the small gap once the suggestions are dismissed', async () => {
      const view = await setup({
        realized: { ...REALIZED, balance: 900 },
        ledger: {
          budgetLines: [],
          transactions: [{ ...ESSENCE, amount: 2 }],
        },
      });
      await compare(view, '897.60');
      expect(view.byTestId('reconcile-dismiss-button')?.textContent).toContain(
        'Aucune dépense ne correspond',
      );

      view.byTestId('reconcile-dismiss-button')?.focus();
      await view.click(view.byTestId('reconcile-dismiss-button'));
      expect(document.activeElement).toBe(
        view.byTestId('reconcile-step-heading'),
      );

      expect(view.byTestId('reconcile-small-gap')?.textContent).toContain(
        'Café · payé 3.80 · noté 3.00',
      );
      const record = view.byTestId('reconcile-record-button');
      expect(record?.textContent).toContain('Noter une dépense de 2.40 CHF');
      // « Masquer les montants » blurs the amount, never the action.
      expect(
        Array.from(
          record?.querySelectorAll('.ph-no-capture') ?? [],
          (element) => element.textContent,
        ),
      ).toEqual([money(2.4, 'CHF')]);
      expect(record?.closest('.ph-no-capture')).toBeNull();
      // One inline run: the button's flex layout would drop the space before the amount.
      expect(
        record?.querySelector('.ph-no-capture')?.parentElement?.textContent,
      ).toContain('Noter une dépense de');
      // The note masks its two amounts, never « Disponible ».
      const note = view.byTestId('reconcile-available-note');
      expect(note?.closest('.ph-no-capture')).toBeNull();
      expect(note?.querySelectorAll('.ph-no-capture')).toHaveLength(2);
      expect(view.byTestId('reconcile-available-note')?.textContent).toBe(
        'Disponible : 900.00 CHF → 897.60 CHF',
      );
    });

    it('should note « Écart avec mes comptes » once on a double tap, and complete once', async () => {
      const write = deferred<boolean>();
      const recordAdjustment = vi.fn(() => write.promise);
      const view = await setup({
        recordAdjustment,
        realized: { ...REALIZED, balance: 1020 },
      });
      await compare(view, '900');
      expect(view.byTestId('reconcile-large-gap')?.textContent).toContain(
        "Tu vois −120.00 CHF dans l'app de ta banque, mais pas dans Pulpe ?",
      );
      const button = view.byTestId<HTMLButtonElement>(
        'reconcile-record-button',
      );
      expect(button?.textContent).toContain(
        'Oui, noter une dépense de 120.00 CHF',
      );

      button?.click();
      button?.click();
      view.backdropClick.next(new MouseEvent('click'));
      write.resolve(true);
      await view.render();

      expect(recordAdjustment).toHaveBeenCalledTimes(1);
      expect(recordAdjustment).toHaveBeenCalledWith({
        name: 'Écart avec mes comptes',
        kind: 'expense',
        amount: 120,
      });
      expect(view.postHog.captureEvent).toHaveBeenCalledTimes(1);
      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        'account_reconciliation_completed',
        { adjustment_kind: 'expense' },
      );
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should keep the screen and complete nothing when the write is refused', async () => {
      const view = await setup({
        recordAdjustment: vi.fn().mockResolvedValue(false),
      });
      await compare(view, '1500');

      await view.click(view.byTestId('reconcile-record-button'));

      expect(
        view.byTestId<HTMLButtonElement>('reconcile-record-button')?.disabled,
      ).toBe(false);
      expect(view.postHog.captureEvent).not.toHaveBeenCalled();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });

    it('should never write a « Je dois » or a balance into the event', async () => {
      const view = await setup();
      await compare(view, '1500');

      await view.click(view.byTestId('reconcile-record-button'));

      expect(view.postHog.captureEvent.mock.calls).toEqual([
        ['account_reconciliation_completed', { adjustment_kind: 'income' }],
      ]);
    });
  });

  describe('matched', () => {
    it('should title matched alone and complete once on [Terminer]', async () => {
      const view = await setup({ realized: { balance: 1050, available: 900 } });
      await compare(view, '1050');

      expect(view.byTestId('reconcile-step-heading')?.textContent?.trim()).toBe(
        'Pareil des deux côtés',
      );
      expect(view.byTestId('reconcile-matched')?.textContent).toContain(
        'Encore prévu',
      );
      await view.click(view.byTestId('reconcile-finish-button'));
      await view.click(view.byTestId('reconcile-finish-button'));

      expect(view.postHog.captureEvent).toHaveBeenCalledTimes(1);
      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        'account_reconciliation_completed',
        { adjustment_kind: 'none' },
      );
      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
    });

    it('should close on Escape or a click outside when nothing is pending', async () => {
      const view = await setup();

      view.keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));
      view.backdropClick.next(new MouseEvent('click'));

      expect(view.dialogRef.close).toHaveBeenCalledTimes(2);
    });
  });

  describe('separated accounts', () => {
    const CHANTIER = linkedAsset({
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Chantier Dupont',
      inPulpe: false,
      separatedFromBudget: true,
      latestValue: 20_000,
      recordedValue: 20_000,
      latestRecordedAt: '2026-11-01T08:00:00.000Z',
    });
    const COMMUN = linkedAsset({
      id: '77777777-7777-4777-8777-777777777777',
      name: 'Compte commun',
      inPulpe: false,
      separatedFromBudget: true,
      latestValue: 3_000,
      latestRecordedAt: '2026-11-01T08:00:00.000Z',
    });
    const CARRELEUR = createMockTransaction({
      id: 'tx-carreleur',
      name: 'Carreleur',
      amount: 3_000,
      kind: 'expense',
      accountId: CHANTIER.id,
      checkedAt: null,
      transactionDate: '2026-11-20T10:00:00+01:00',
    });
    const sections = (carreleur = CARRELEUR) => [
      {
        accountId: CHANTIER.id,
        accountName: CHANTIER.name,
        budgetLines: [],
        transactions: [carreleur],
      },
    ];
    const PRO = linkedAsset({ name: 'Compte pro' });
    const pointed = { ...REALIZED, balance: 5_000 };

    it('should ask the question and offer « Choisir » only with an offerable separated account', async () => {
      const offered = await setup({ accounts: [PRO], separated: [CHANTIER] });
      expect(offered.byTestId('reconcile-separated')?.textContent).toContain(
        'Une partie de cet argent est à un compte séparé ?',
      );
      expect(
        offered.byTestId('reconcile-separated-button')?.textContent,
      ).toContain('Choisir');

      TestBed.resetTestingModule();
      const none = await setup({ accounts: [PRO], separated: [] });
      expect(none.byTestId('reconcile-separated')).toBeNull();

      TestBed.resetTestingModule();
      const flagOff = await setup();
      expect(flagOff.byTestId('reconcile-separated')).toBeNull();
    });

    it('should list the chosen names under the question, and compare without the chosen account', async () => {
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER, COMMUN],
        sheetAnswer: [CHANTIER.id],
        realized: pointed,
      });

      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');

      expect(view.sheet.open).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          accounts: [CHANTIER, COMMUN],
          chosenIds: [],
        }),
        'Comptes séparés',
        expect.anything(),
      );
      expect(view.byTestId('reconcile-at-bank')?.textContent).toContain(
        '25’000.00',
      );
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '20’000.00',
      );
      expect(view.byTestId('reconcile-for-budget')?.textContent).toContain(
        '5’000.00',
      );
      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        'Pareil des deux côtés',
      );
    });

    it('should show the chosen names on step 1 and remember none of them (CA6)', async () => {
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
      });

      await view.click(view.byTestId('reconcile-separated-button'));
      expect(
        view.byTestId('reconcile-separated-chosen')?.textContent,
      ).toContain('Chantier Dupont');
      view.fixture.destroy();
      TestBed.resetTestingModule();
      const next = await setup({ accounts: [PRO], separated: [CHANTIER] });

      expect(next.byTestId('reconcile-separated-chosen')).toBeNull();
      expect(JSON.stringify({ ...localStorage })).not.toContain(CHANTIER.id);
    });

    it('should keep « Retour » disabled while a pointing is in flight', async () => {
      const pointing = new Subject<void>();
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
        realized: pointed,
        ledger: {
          budgetLines: [],
          transactions: [],
          separatedAccounts: sections(),
        },
        checkItem: vi.fn(() => firstValueFrom(pointing)),
      });
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '22000');

      void view.click(view.allByTestId('reconcile-suggestion')[0]);
      await view.fixture.whenStable();
      view.fixture.detectChanges();

      expect(
        (view.byTestId('reconcile-back-button') as HTMLButtonElement).disabled,
      ).toBe(true);
      pointing.next();
    });

    it('should read the values again after a pointing, before handing back the screen (CA5, CA8)', async () => {
      const pointing = { done: false };
      const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
        realized: pointed,
        ledger: {
          budgetLines: [],
          transactions: [],
          separatedAccounts: sections(),
        },
        reread: () => [
          {
            ...CHANTIER,
            latestValue: pointing.done ? 17_000 : 20_000,
          },
        ],
        checkItem: vi.fn(async () => {
          pointing.done = true;
          holder.view?.ledger.set({
            budgetLines: [],
            transactions: [],
            separatedAccounts: sections({
              ...CARRELEUR,
              checkedAt: '2026-11-21T10:00:00Z',
            }),
          });
        }),
      });
      holder.view = view;
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '22000');
      expect(view.allByTestId('reconcile-suggestion')).toHaveLength(1);
      expect(view.host.textContent).toContain('Carreleur');
      expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);

      await view.click(view.allByTestId('reconcile-suggestion')[0]);

      expect(view.data.checkItem).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'transaction', id: 'tx-carreleur' }),
      );
      expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(2);
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '17’000.00',
      );
      expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
        'Pareil des deux côtés',
      );
    });

    const recordButton = (view: Awaited<ReturnType<typeof setup>>) =>
      view.byTestId<HTMLButtonElement>('reconcile-record-button');

    it('should read the values again after a pointing with none chosen, for « Oui, le retirer »', async () => {
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
      });
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '5000');
      expect(view.assetApi.getNetWorth$).not.toHaveBeenCalled();

      await view.click(view.allByTestId('reconcile-suggestion')[0]);

      expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);
    });

    it("should keep « Noter l'écart » disabled while a failed read stands, and enable it after a retry", async () => {
      const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
      const read = { fails: true };
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        checkItem: vi.fn(async () => {
          holder.view?.ledger.set({
            budgetLines: [],
            transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          });
        }),
        reread: () => {
          if (read.fails) throw new Error('offline');
          return [{ ...CHANTIER, latestValue: 17_000 }];
        },
      });
      holder.view = view;
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');
      await view.click(view.allByTestId('reconcile-suggestion')[0]);
      await view.click(view.byTestId('reconcile-continue-button'));

      expect(view.byTestId('reconcile-separated-stale')?.textContent).toContain(
        "Je n'ai pas pu mettre à jour la valeur des comptes choisis.",
      );
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '20’000.00',
      );
      expect(recordButton(view)?.disabled).toBe(true);

      read.fails = false;
      await view.click(view.byTestId('reconcile-separated-retry-button'));

      expect(view.byTestId('reconcile-separated-stale')).toBeNull();
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '17’000.00',
      );
      expect(recordButton(view)?.disabled).toBe(false);
    });

    it("should keep « Noter l'écart » disabled while the re-read after choosing is pending", async () => {
      const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswers: [[CHANTIER.id], [CHANTIER.id]],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        checkItem: vi.fn(async () => {
          holder.view?.ledger.set({
            budgetLines: [],
            transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          });
        }),
      });
      holder.view = view;
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');
      await view.click(view.allByTestId('reconcile-suggestion')[0]);
      await view.click(view.byTestId('reconcile-continue-button'));
      expect(recordButton(view)?.disabled).toBe(false);

      const read = new Subject<never>();
      view.assetApi.getNetWorth$.mockImplementationOnce(
        () => read as unknown as ReturnType<typeof view.assetApi.getNetWorth$>,
      );
      await view.click(view.byTestId('reconcile-back-button'));
      await view.click(view.byTestId('reconcile-separated-button'));
      await view.click(view.byTestId('reconcile-next-button'));

      expect(recordButton(view)?.disabled).toBe(true);

      read.error(new Error('offline'));
      await view.render();
      expect(view.byTestId('reconcile-separated-stale')).not.toBeNull();
    });

    it('should grey « Réessayer » while another read of the separated accounts is out', async () => {
      const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswers: [[CHANTIER.id], [CHANTIER.id]],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        checkItem: vi.fn(async () => {
          holder.view?.ledger.set({
            budgetLines: [],
            transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          });
        }),
        reread: () => {
          throw new Error('offline');
        },
      });
      holder.view = view;
      const retryButton = () =>
        view.byTestId<HTMLButtonElement>('reconcile-separated-retry-button');
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');
      await view.click(view.allByTestId('reconcile-suggestion')[0]);
      expect(retryButton()?.disabled).toBe(false);

      const read = new Subject<never>();
      view.assetApi.getNetWorth$.mockImplementationOnce(
        () => read as unknown as ReturnType<typeof view.assetApi.getNetWorth$>,
      );
      await view.click(view.byTestId('reconcile-back-button'));
      await view.click(view.byTestId('reconcile-separated-button'));
      await view.click(view.byTestId('reconcile-next-button'));

      expect(retryButton()?.disabled).toBe(true);

      read.error(new Error('offline'));
      await view.render();
      expect(retryButton()?.disabled).toBe(false);
    });

    it('should read the values when an account is chosen, even if a pointing moved them before', async () => {
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        reread: () => [{ ...CHANTIER, latestValue: 18_000 }],
      });

      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '23000');

      expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '18’000.00',
      );
    });

    it("should keep « Noter l'écart » disabled after un-choosing and choosing again until a read succeeds", async () => {
      const holder: { view?: Awaited<ReturnType<typeof setup>> } = {};
      const read = { fails: false, value: 20_000 };
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswers: [[CHANTIER.id], [], [CHANTIER.id]],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        checkItem: vi.fn(async () => {
          holder.view?.ledger.set({
            budgetLines: [],
            transactions: [{ ...ESSENCE, checkedAt: '2026-11-20T10:00:00Z' }],
          });
        }),
        reread: () => {
          if (read.fails) throw new Error('offline');
          return [{ ...CHANTIER, latestValue: read.value }];
        },
      });
      holder.view = view;
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');
      read.fails = true;
      read.value = 17_000;
      await view.click(view.allByTestId('reconcile-suggestion')[0]);
      expect(view.byTestId('reconcile-separated-stale')).not.toBeNull();

      const chooseAndCompare = async () => {
        await view.click(view.byTestId('reconcile-back-button'));
        await view.click(view.byTestId('reconcile-separated-button'));
        await view.click(view.byTestId('reconcile-next-button'));
      };
      await chooseAndCompare();
      expect(view.byTestId('reconcile-separated-stale')).toBeNull();
      await chooseAndCompare();

      expect(view.byTestId('reconcile-separated-stale')).not.toBeNull();
      expect(recordButton(view)?.disabled).toBe(true);

      read.fails = false;
      await view.click(view.byTestId('reconcile-separated-retry-button'));

      expect(view.byTestId('reconcile-separated-stale')).toBeNull();
      expect(view.byTestId('reconcile-deduction')?.textContent).toContain(
        '17’000.00',
      );
      expect(recordButton(view)?.disabled).toBe(false);
    });

    it('should drop a chosen account that the next read no longer offers', async () => {
      const read = { dropped: false };
      const view = await setup({
        accounts: [PRO],
        separated: [CHANTIER],
        sheetAnswer: [CHANTIER.id],
        realized: { ...REALIZED, balance: 5_060 },
        ledger: { budgetLines: [], transactions: [ESSENCE] },
        reread: () => (read.dropped ? [] : [CHANTIER]),
        checkItem: vi.fn(async () => {
          read.dropped = true;
        }),
      });
      await view.click(view.byTestId('reconcile-separated-button'));
      await compare(view, '25000');
      expect(view.byTestId('reconcile-deduction')).not.toBeNull();

      await view.click(view.allByTestId('reconcile-suggestion')[0]);

      expect(view.byTestId('reconcile-deduction')).toBeNull();
    });
  });

  describe('followed accounts', () => {
    it('should save the followed accounts once when the dialog goes without close(), as on browser back', async () => {
      const view = await setup({
        realized: { balance: 300, available: 900 },
        accounts: [UBS, POSTFINANCE],
      });
      await view.click(view.byTestId('reconcile-remove-button'));
      await view.type(view.byTestId('reconcile-amount-input'), '300');
      await view.click(view.byTestId('reconcile-next-button'));
      await view.click(view.byTestId('reconcile-finish-button'));

      view.fixture.destroy();

      expect(view.assetApi.update$).toHaveBeenCalledExactlyOnceWith(UBS_ID, {
        inPulpe: false,
      });
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });
  });

  describe('more on the accounts', () => {
    it('should add one « Je dois » row on two presses before step 1 shows', async () => {
      const view = await setup({ realized: { balance: 900, available: 900 } });
      await compare(view, '1700');

      const button = view.byTestId('reconcile-card-owe-button');
      button?.click();
      button?.click();
      await view.render();

      expect(view.allByTestId('reconcile-label-input')).toHaveLength(2);
    });

    it('should go back to step 1 on a new « Je dois » row, its name focused', async () => {
      const view = await setup({ realized: { balance: 900, available: 900 } });
      await compare(view, '1700');
      expect(view.byTestId('reconcile-large-gap')?.textContent).toContain(
        'Tu vois +800.00',
      );

      await view.click(view.byTestId('reconcile-card-owe-button'));

      expect(view.byTestId('reconcile-accounts-step')).not.toBeNull();
      expect(
        view.allByTestId<HTMLInputElement>('reconcile-amount-input')[0]?.value,
      ).toBe('1700');
      const names = view.allByTestId('reconcile-label-input');
      expect(names).toHaveLength(2);
      expect(document.activeElement).toBe(names[1]);
      expect(view.byTestId('reconcile-card-help')).toBeNull();
    });
  });

  // Pay day 25, the 23rd: the salary may be early, so the other reasons are offered.
  describe('other reasons', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 23, 12));
    });
    afterEach(() => vi.useRealTimers());

    const REALIZED_900 = { balance: 900, available: 900 };
    const heading = (view: Awaited<ReturnType<typeof setup>>) =>
      view.byTestId('reconcile-step-heading');
    // Courses 600.00 checked, 200.00 noted on it: the rest is still on the account.
    const GROCERIES = createMockBudgetLine({
      id: 'line-courses',
      name: 'Courses',
      amount: 600,
      checkedAt: '2026-11-02T10:00:00+01:00',
    });
    const LEDGER = {
      budgetLines: [GROCERIES],
      transactions: [
        createMockTransaction({
          id: 'tx-migros',
          amount: 200,
          budgetLineId: GROCERIES.id,
          checkedAt: '2026-11-03T10:00:00+01:00',
        }),
      ],
    };

    it('should open from « Voir les autres raisons » with the gap, the card question and the partly spent prévision', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        ledger: LEDGER,
      });
      await compare(view, '4000');

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(
        view.byTestId('reconcile-reasons-button')?.textContent?.trim(),
      ).toBe('Voir les autres raisons');
      expect(view.sheet.open).toHaveBeenCalledExactlyOnceWith(
        ReconcileReasonsSheet,
        {
          gap: 3100,
          currency: 'CHF',
          hasOwe: false,
          partlySpent: {
            id: GROCERIES.id,
            name: 'Courses',
            amount: 600,
            spent: 200,
            left: 400,
          },
          note: { before: 900, after: 4000 },
        },
        'Autres raisons',
        expect.anything(),
      );
    });

    it('should note the gap as an income once, then complete once', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        sheetAnswer: 'noteIncome',
      });
      await compare(view, '4000');

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.data.recordAdjustment).toHaveBeenCalledExactlyOnceWith({
        name: 'Écart avec mes comptes',
        kind: 'income',
        amount: 3100,
      });
      expect(view.postHog.captureEvent).toHaveBeenCalledExactlyOnceWith(
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_COMPLETED,
        { adjustment_kind: 'income' },
      );
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should write nothing when the gap moved while the sheet was open', async () => {
      const view = await setup({ payDayOfMonth: 25, realized: REALIZED_900 });
      await compare(view, '4000');
      view.sheet.open.mockImplementationOnce(() => {
        view.realized.set({ balance: 1000, available: 1000 });
        return Promise.resolve('noteIncome');
      });
      view.byTestId('reconcile-reasons-button')?.focus();

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(heading(view)?.textContent).toContain(money(3000, 'CHF'));
      expect(document.activeElement).toBe(heading(view));
    });

    it('should write nothing when an item now explains the same gap', async () => {
      const view = await setup({ payDayOfMonth: 25, realized: REALIZED_900 });
      await compare(view, '4000');
      view.sheet.open.mockImplementationOnce(() => {
        view.ledger.set({
          budgetLines: [],
          transactions: [
            createMockTransaction({
              id: 'tx-prime',
              name: 'Prime',
              kind: 'income',
              amount: 3100,
            }),
          ],
        });
        return Promise.resolve('noteIncome');
      });
      view.byTestId('reconcile-reasons-button')?.focus();

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.allByTestId('reconcile-suggestion')).toHaveLength(1);
      expect(document.activeElement).toBe(heading(view));
    });

    it('should keep the screen, the focus on its heading, when the income is refused', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        sheetAnswer: 'noteIncome',
        recordAdjustment: vi.fn().mockResolvedValue(false),
      });
      await compare(view, '4000');

      // The sheet hands the focus back to the button that opened it.
      view.byTestId('reconcile-reasons-button')?.focus();
      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.byTestId('reconcile-salary-early')).not.toBeNull();
      expect(document.activeElement).toBe(heading(view));
      expect(view.postHog.captureEvent).not.toHaveBeenCalled();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });

    it('should go back to step 1 on « Revoir mes comptes », the amounts kept', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        sheetAnswer: 'reviewAccounts',
      });
      await compare(view, '4000');

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.byTestId('reconcile-accounts-step')).not.toBeNull();
      expect(
        view.allByTestId<HTMLInputElement>('reconcile-amount-input')[0]?.value,
      ).toBe('4000');
      expect(document.activeElement).toBe(heading(view));
    });

    it('should add a « Je dois » row on step 1, its name focused', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        sheetAnswer: 'addOwe',
      });
      await compare(view, '4000');

      await view.click(view.byTestId('reconcile-reasons-button'));

      const names = view.allByTestId('reconcile-label-input');
      expect(names).toHaveLength(2);
      expect(document.activeElement).toBe(names[1]);
    });

    it('should complete with nothing noted on « Laisser comme ça »', async () => {
      const view = await setup({
        payDayOfMonth: 25,
        realized: REALIZED_900,
        sheetAnswer: 'leave',
      });
      await compare(view, '4000');

      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.postHog.captureEvent).toHaveBeenCalledExactlyOnceWith(
        ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_COMPLETED,
        { adjustment_kind: 'none' },
      );
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should write nothing and hand the focus back to the heading when closed', async () => {
      const view = await setup({ payDayOfMonth: 25, realized: REALIZED_900 });
      await compare(view, '4000');

      // The sheet hands the focus back to the button that opened it.
      view.byTestId('reconcile-reasons-button')?.focus();
      await view.click(view.byTestId('reconcile-reasons-button'));

      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(heading(view));
    });
  });

  describe('when the page no longer holds the month it opened on', () => {
    it('should close without writing or claiming anything', async () => {
      const view = await setup();
      await compare(view, '1500');

      view.realized.set(null);
      await view.render();

      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.postHog.captureEvent).not.toHaveBeenCalled();
    });

    it('should let a write already out settle on its own month, then close', async () => {
      const write = deferred<boolean>();
      const recordAdjustment = vi.fn(() => write.promise);
      const view = await setup({ recordAdjustment });
      await compare(view, '1500');
      await view.click(view.byTestId('reconcile-record-button'));

      view.realized.set(null);
      await view.render();
      expect(view.dialogRef.close).not.toHaveBeenCalled();

      write.resolve(false);
      await view.render();

      expect(recordAdjustment).toHaveBeenCalledTimes(1);
      expect(view.postHog.captureEvent).not.toHaveBeenCalled();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('the values notice (PUL-394)', () => {
    const WITH_DEFAULT =
      'Je ne recopie plus tes soldes dans Mon patrimoine quand tu compares. Ils bougent quand tu pointes un mouvement, ou quand tu modifies leur valeur. Un virement entre deux de tes comptes se note depuis Mon patrimoine.';
    const WITHOUT_DEFAULT =
      'Je ne recopie plus tes soldes dans Mon patrimoine quand tu compares. Ils bougent quand tu pointes un mouvement où tu as choisi un compte, ou quand tu modifies leur valeur. Un virement entre deux de tes comptes se note depuis Mon patrimoine.';
    const SETTLED = { ...REALIZED, balance: 300 };
    const isNoticeSeen = (view: Awaited<ReturnType<typeof setup>>) =>
      view.fixture.debugElement.injector
        .get(StorageService)
        .get<boolean>(STORAGE_KEYS.RECONCILE_VALUES_NOTICE_SEEN);
    const notice = (view: Awaited<ReturnType<typeof setup>>) =>
      view.byTestId('reconcile-values-notice');

    // Types 300 on the first row, which matches the realized balance, and finishes.
    async function finish(view: Awaited<ReturnType<typeof setup>>) {
      await view.type(view.allByTestId('reconcile-amount-input')[0], '300');
      await view.click(view.byTestId('reconcile-next-button'));
      await view.click(view.byTestId('reconcile-finish-button'));
      await view.render();
    }

    it('CA8: shows the notice in place of the steps when a followed account ended the first comparison, and closes on « Compris »', async () => {
      const view = await setup({
        accounts: [UBS],
        realized: SETTLED,
        noticeSeen: false,
        defaultAccountId: UBS_ID,
      });

      await finish(view);

      expect(notice(view)?.textContent).toContain(WITH_DEFAULT);
      expect(view.host.classList).toContain('notice-open');
      expect(
        view.byTestId('reconcile-values-notice-done')?.textContent?.trim(),
      ).toBe('Compris');
      expect(view.dialogRef.close).not.toHaveBeenCalled();
      expect(isNoticeSeen(view)).toBe(true);

      await view.click(view.byTestId('reconcile-values-notice-done'));

      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('CA8: drops « un mouvement où tu as choisi un compte » only with a default account', async () => {
      const view = await setup({
        accounts: [UBS],
        realized: SETTLED,
        noticeSeen: false,
      });

      await finish(view);

      expect(notice(view)?.textContent).toContain(WITHOUT_DEFAULT);
    });

    it('CA8: sends the completion once and still saves the followed accounts once', async () => {
      const view = await setup({
        accounts: [UBS, POSTFINANCE],
        realized: SETTLED,
        noticeSeen: false,
      });
      await view.click(view.byTestId('reconcile-remove-button'));

      await finish(view);

      expect(notice(view)).not.toBeNull();
      expect(
        view.postHog.captureEvent.mock.calls.filter(
          ([name]) =>
            name === ANALYTICS_EVENTS.ACCOUNT_RECONCILIATION_COMPLETED,
        ),
      ).toHaveLength(1);
      expect(view.assetApi.update$).toHaveBeenCalledTimes(1);
      expect(view.assetApi.update$).toHaveBeenCalledWith(UBS_ID, {
        inPulpe: false,
      });
    });

    it('CA8: reads « followed before » at the opening, whatever the comparison stops following', async () => {
      const view = await setup({
        accounts: [UBS],
        free: [{ name: 'Cash', side: 'own' }],
        realized: SETTLED,
        noticeSeen: false,
      });
      await view.click(view.byTestId('reconcile-remove-button'));

      await finish(view);

      expect(view.assetApi.update$).toHaveBeenCalledWith(UBS_ID, {
        inPulpe: false,
      });
      expect(notice(view)).not.toBeNull();
    });

    it('CA8: closes as before when the notice was already seen', async () => {
      const view = await setup({ accounts: [UBS], realized: SETTLED });

      await finish(view);

      expect(notice(view)).toBeNull();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('CA8: closes and marks the notice seen when no account was followed', async () => {
      const view = await setup({
        accounts: [REVOLUT],
        realized: SETTLED,
        noticeSeen: false,
      });

      await finish(view);

      expect(notice(view)).toBeNull();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(isNoticeSeen(view)).toBe(true);
    });

    it('CA8: closes without deciding when the accounts were not read', async () => {
      const view = await setup({ realized: SETTLED, noticeSeen: false });

      await finish(view);

      expect(notice(view)).toBeNull();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(isNoticeSeen(view)).toBeNull();
    });

    it('closes the notice on Escape or a click outside', async () => {
      const view = await setup({
        accounts: [UBS],
        realized: SETTLED,
        noticeSeen: false,
      });
      await finish(view);

      view.keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));
      view.backdropClick.next(new MouseEvent('click'));

      expect(view.dialogRef.close).toHaveBeenCalledTimes(2);
    });
  });

  describe('accounts linked to « Mon patrimoine »', () => {
    // Types into the amount inputs by position, then compares.
    async function compareOn(
      view: Awaited<ReturnType<typeof setup>>,
      amounts: Record<number, string>,
    ) {
      for (const [index, amount] of Object.entries(amounts)) {
        await view.type(
          view.allByTestId('reconcile-amount-input')[Number(index)],
          amount,
        );
      }
      await view.click(view.byTestId('reconcile-next-button'));
    }

    it('should open on one row per followed item, own or owe, amount empty', async () => {
      const card = linkedAsset({
        id: '55555555-5555-4555-8555-555555555555',
        name: 'Carte Cembra',
        direction: 'owe',
      });
      const view = await setup({ accounts: [UBS, POSTFINANCE, REVOLUT, card] });

      expect(
        view
          .allByTestId('reconcile-row-name')
          .map((name) => name.textContent?.trim()),
      ).toEqual(['Compte UBS', 'Compte PostFinance', 'Carte Cembra']);
      expect(
        view
          .allByTestId('reconcile-row-side')
          .map((side) => side.textContent?.trim()),
      ).toEqual(["J'ai", "J'ai", 'Je dois']);
      expect(view.allByTestId('reconcile-label-input')).toHaveLength(0);
      expect(
        view
          .allByTestId<HTMLInputElement>('reconcile-amount-input')
          .map((input) => input.value),
      ).toEqual(['', '', '']);
      expect(view.host.textContent).not.toContain(
        'Mis à jour dans Mon patrimoine',
      );
      expect(view.host.textContent).toContain(
        'Tout ce que tu dois, achats récents compris. Pas ta limite.',
      );
      expect(view.byTestId('reconcile-card-help')).toBeNull();
    });

    it('should hide the names of linked items from session replay', async () => {
      const view = await setup({ accounts: [UBS] });

      expect(
        recordedValues(view.host).filter((value) =>
          value.includes('Compte UBS'),
        ),
      ).toEqual([]);
    });

    it('should write no balance for the filled linked rows when the adjustment is recorded', async () => {
      const view = await setup({
        accounts: [UBS, POSTFINANCE],
        free: [{ name: 'Cash', side: 'own' }],
      });
      await compareOn(view, { 0: '12340', 2: '50' });

      await view.click(view.byTestId('reconcile-record-button'));

      expect(view.data.recordAdjustment).toHaveBeenCalledTimes(1);
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
      expect(view.assetApi.update$).not.toHaveBeenCalled();
      expect(view.snackBar.open).not.toHaveBeenCalled();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should write no balance when the accounts are already up to date', async () => {
      const view = await setup({
        accounts: [UBS],
        realized: { ...REALIZED, balance: 12340 },
      });
      await compareOn(view, { 0: '12340' });

      await view.click(view.byTestId('reconcile-finish-button'));

      expect(view.data.recordAdjustment).not.toHaveBeenCalled();
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should stop following an account whose row is removed', async () => {
      const view = await setup({
        accounts: [UBS, POSTFINANCE],
        realized: { ...REALIZED, balance: 300 },
      });
      expect(
        view.byTestId('reconcile-remove-button')?.getAttribute('aria-label'),
      ).toBe('Retirer Compte UBS de la liste');
      await view.click(view.byTestId('reconcile-remove-button'));
      await compareOn(view, { 0: '300' });

      await view.click(view.byTestId('reconcile-finish-button'));
      await view.render();

      expect(view.assetApi.update$).toHaveBeenCalledTimes(1);
      expect(view.assetApi.update$).toHaveBeenCalledWith(UBS_ID, {
        inPulpe: false,
      });
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });

    it('should create nothing in Mon patrimoine for a free row, whatever it holds', async () => {
      const view = await setup({
        free: [{ name: 'Neon', side: 'own' }],
        realized: { ...REALIZED, balance: 300 },
      });
      await compareOn(view, { 0: '300' });

      await view.click(view.byTestId('reconcile-finish-button'));
      await view.render();

      expect(view.assetApi.create$).not.toHaveBeenCalled();
      expect(view.assetApi.update$).not.toHaveBeenCalled();
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });

    it('should offer no select, no switch and no Mon patrimoine row when the feature is off', async () => {
      const view = await setup();

      expect(view.byTestId('reconcile-row-name')).toBeNull();
      expect(view.byTestId('reconcile-add-to-net-worth-toggle')).toBeNull();
    });

    it.each([
      ['not offer an item that a saving prévision', 'saving', ['Compte UBS']],
      [
        'keep offering an item that a non-saving prévision',
        'expense',
        ['Compte UBS', 'Compte PostFinance'],
      ],
    ] as const)(
      'should %s of the month points to',
      async (_title, kind, offered) => {
        const view = await setup({
          accounts: [UBS, POSTFINANCE],
          ledger: {
            budgetLines: [
              createMockBudgetLine({ kind, assetId: POSTFINANCE_ID }),
            ],
            transactions: [],
          },
        });
        // Both are followed, so listed: off the list, the add sheet may offer them again.
        for (const name of ['Compte UBS', 'Compte PostFinance']) {
          await view.click(
            view.host.querySelector<HTMLElement>(
              `[aria-label="Retirer ${name} de la liste"]`,
            ),
          );
        }
        await view.click(view.byTestId('reconcile-add-account-button'));

        // The add sheet is a double here: what it is handed is what it lists.
        const [, sheetData] = view.sheet.open.mock.calls.at(-1) as unknown as [
          unknown,
          AddAccountSheetData,
        ];
        expect(
          sheetData.groups.flatMap((group) =>
            group.items.map((asset) => asset.name),
          ),
        ).toEqual(offered);
      },
    );

    it('should write no snapshot when only free rows are filled', async () => {
      const view = await setup({
        accounts: [UBS],
        free: [{ name: 'Cash', side: 'own' }],
        realized: { ...REALIZED, balance: 50 },
      });
      await compareOn(view, { 1: '50' });

      await view.click(view.byTestId('reconcile-finish-button'));

      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should end the same way and say so in a toast when the followed accounts are not kept', async () => {
      const view = await setup({
        accounts: [UBS, POSTFINANCE],
        realized: { ...REALIZED, balance: 300 },
      });
      view.assetApi.update$.mockReturnValueOnce(
        throwError(() => new Error('offline')),
      );
      await view.click(view.byTestId('reconcile-remove-button'));
      await compareOn(view, { 0: '1500' });

      await view.click(view.byTestId('reconcile-record-button'));

      expect(view.snackBar.open).toHaveBeenCalledTimes(1);
      expect(view.snackBar.open).toHaveBeenCalledWith(
        "Comparaison faite, mais je n'ai pas pu retenir tes comptes.",
        'Fermer',
        expect.objectContaining({ duration: 5000 }),
      );
      expect(view.postHog.captureEvent).toHaveBeenCalledWith(
        'account_reconciliation_completed',
        { adjustment_kind: 'income' },
      );
      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it('should write no snapshot when the adjustment is refused', async () => {
      const view = await setup({
        accounts: [UBS],
        recordAdjustment: vi.fn().mockResolvedValue(false),
      });
      await compareOn(view, { 0: '1500' });

      await view.click(view.byTestId('reconcile-record-button'));

      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
      expect(view.dialogRef.close).not.toHaveBeenCalled();
    });

    it('should write no snapshot when the close button leaves the first step', async () => {
      const view = await setup({ accounts: [UBS] });
      await view.type(view.byTestId('reconcile-amount-input'), '1500');

      await view.click(view.byTestId('reconcile-close-button'));

      expect(view.dialogRef.close).toHaveBeenCalledTimes(1);
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });

    it('should write no snapshot when the dialog is closed on step 2', async () => {
      const view = await setup({ accounts: [UBS] });
      await compareOn(view, { 0: '1500' });

      view.backdropClick.next(new MouseEvent('click'));
      view.keydownEvents.next(new KeyboardEvent('keydown', { key: 'Escape' }));

      expect(view.dialogRef.close).toHaveBeenCalled();
      expect(view.assetApi.recordSnapshots$).not.toHaveBeenCalled();
    });
  });

  describe('the account that carries a separated one (PUL-391)', () => {
    const PRO = linkedAsset({ name: 'Compte pro' });
    const CHANTIER = linkedAsset({
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Chantier Dupont',
      inPulpe: false,
      separatedFromBudget: true,
      latestValue: 20_000,
      recordedValue: 20_000,
      holdingAccountId: PRO.id,
    });
    const UNLINKED = { ...CHANTIER, holdingAccountId: null };
    const pointed = { ...REALIZED, balance: 5_000 };
    const text = (view: Awaited<ReturnType<typeof setup>>, id: string) =>
      view.byTestId(id)?.textContent?.replace(/[\s\u202f\u00a0]+/g, ' ');

    describe('starting choice', () => {
      const chosen = (view: Awaited<ReturnType<typeof setup>>) =>
        view.byTestId('reconcile-separated-chosen')?.textContent;

      it('should choose the accounts held on a balance once its amount is valid, and compare without them', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          realized: pointed,
        });
        expect(chosen(view)).toBeUndefined();

        await compare(view, '25000');

        expect(chosen(view)).toBeUndefined();
        expect(text(view, 'reconcile-deduction')).toContain('20’000.00');
        expect(text(view, 'reconcile-for-budget')).toContain('5’000.00');
        expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
          'Pareil des deux côtés',
        );
        expect(view.byTestId('reconcile-gap-match')).toBeNull();
      });

      const COMMUN = linkedAsset({
        id: '99999999-9999-4999-8999-999999999999',
        name: 'Compte commun',
        inPulpe: false,
        separatedFromBudget: true,
        latestValue: 3_000,
        recordedValue: 3_000,
      });

      it('should read the values when a balance chooses its account, and not when clearing one un-chooses it', async () => {
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [
            CHANTIER,
            { ...COMMUN, holdingAccountId: POSTFINANCE.id },
          ],
          realized: pointed,
        });
        const [pro, postFinance] = view.allByTestId('reconcile-amount-input');
        await view.type(pro, '25000');
        await view.type(postFinance, '4000');
        expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(2);

        await view.type(postFinance, '');
        await view.type(pro, '');

        expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(2);
      });

      it('should not read the values again when a balance holds an account already chosen by hand', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          realized: pointed,
          sheetAnswer: [CHANTIER.id],
        });
        await view.click(view.byTestId('reconcile-separated-button'));
        expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);

        await view.type(view.byTestId('reconcile-amount-input'), '25000');

        expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);
      });

      it('should keep the values of the last read when an earlier one answers after it', async () => {
        const HELD_COMMUN = { ...COMMUN, holdingAccountId: POSTFINANCE.id };
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [CHANTIER, HELD_COMMUN],
          realized: pointed,
        });
        const answer = (assets: Asset[]) => ({
          success: true as const,
          data: {
            totals: {
              baseCurrency: 'CHF' as const,
              gross: 0,
              debts: 0,
              net: 0,
              incomplete: false,
            },
            categories: [],
            assets,
            rates: {},
          },
        });
        const first = new Subject<ReturnType<typeof answer>>();
        const second = new Subject<ReturnType<typeof answer>>();
        view.assetApi.getNetWorth$
          .mockImplementationOnce(
            () =>
              first as unknown as ReturnType<typeof view.assetApi.getNetWorth$>,
          )
          .mockImplementationOnce(
            () =>
              second as unknown as ReturnType<
                typeof view.assetApi.getNetWorth$
              >,
          );

        await view.type(view.allByTestId('reconcile-amount-input')[0], '25000');
        await view.type(view.allByTestId('reconcile-amount-input')[1], '3000');
        second.next(
          answer([
            { ...CHANTIER, latestValue: 17_000 },
            { ...HELD_COMMUN, latestValue: 2_000 },
          ]),
        );
        second.complete();
        await view.fixture.whenStable();
        first.next(answer([{ ...CHANTIER, latestValue: 20_000 }, HELD_COMMUN]));
        first.complete();
        await view.fixture.whenStable();
        await view.click(view.byTestId('reconcile-next-button'));

        expect(text(view, 'reconcile-deduction')).toContain('17’000.00');
      });

      it('should not choose what a followed account holds while its row is empty', async () => {
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [CHANTIER],
          realized: pointed,
        });

        await view.type(view.allByTestId('reconcile-amount-input')[1], '200');
        expect(chosen(view)).toBeUndefined();

        await compare(view, '', '200');
        expect(view.byTestId('reconcile-deduction')).toBeNull();
      });

      it('should choose on a valid amount and drop again when it is cleared', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
        });
        const input = view.byTestId('reconcile-amount-input');

        await view.type(input, '25000');
        expect(chosen(view)).toContain('Chantier Dupont');

        await view.type(input, '');
        expect(chosen(view)).toBeUndefined();
      });

      it('should keep an account ticked by hand and add the ones the balance holds', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER, COMMUN],
          sheetAnswer: [COMMUN.id],
        });

        await view.click(view.byTestId('reconcile-separated-button'));
        await view.type(view.byTestId('reconcile-amount-input'), '22000');

        expect(chosen(view)).toContain('Chantier Dupont');
        expect(chosen(view)).toContain('Compte commun');
      });

      it('should drop what a removed balance held even after « Oui, le retirer »', async () => {
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [CHANTIER],
          sheetAnswer: [],
          realized: pointed,
        });
        await view.type(view.allByTestId('reconcile-amount-input')[0], '25000');
        await view.click(view.byTestId('reconcile-separated-button'));
        await view.click(view.byTestId('reconcile-next-button'));
        await view.click(view.byTestId('reconcile-gap-match-button'));
        await view.click(view.byTestId('reconcile-back-button'));
        expect(chosen(view)).toContain('Chantier Dupont');

        await view.click(view.allByTestId('reconcile-remove-button')[0]);
        expect(chosen(view)).toBeUndefined();
        await compare(view, '5000');
        expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
          'Pareil des deux côtés',
        );
        expect(view.byTestId('reconcile-gap-match')).toBeNull();
      });

      it('should keep an account unticked by hand when the amount changes to another valid one', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          sheetAnswer: [],
        });
        const input = view.byTestId('reconcile-amount-input');
        await view.type(input, '25000');
        await view.click(view.byTestId('reconcile-separated-button'));

        await view.type(input, '25001');

        expect(chosen(view)).toBeUndefined();
      });

      it('should choose only once the amount of the held balance is valid, and drop it when cleared', async () => {
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [CHANTIER],
        });
        const inputs = view.allByTestId('reconcile-amount-input');
        await view.type(inputs[1], '200');
        expect(chosen(view)).toBeUndefined();

        await view.type(inputs[0], '25000');
        expect(chosen(view)).toContain('Chantier Dupont');

        await view.type(inputs[0], '');
        expect(chosen(view)).toBeUndefined();
      });

      it('should choose on a balance typed after « Choisir » was confirmed unchanged', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          sheetAnswer: [],
        });
        await view.click(view.byTestId('reconcile-separated-button'));

        await view.type(view.byTestId('reconcile-amount-input'), '25000');

        expect(chosen(view)).toContain('Chantier Dupont');
      });

      it('should hand the sheet the starting choice, which « Choisir » can drop', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          sheetAnswer: [],
          realized: pointed,
        });
        await view.type(view.byTestId('reconcile-amount-input'), '25000');

        await view.click(view.byTestId('reconcile-separated-button'));

        expect(view.sheet.open).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ chosenIds: [CHANTIER.id] }),
          expect.anything(),
          expect.anything(),
        );
        expect(chosen(view)).toBeUndefined();
      });

      it('should start with nothing chosen for an account linked to no compared balance', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [{ ...CHANTIER, holdingAccountId: REVOLUT_ID }],
        });
        await view.type(view.byTestId('reconcile-amount-input'), '25000');

        expect(chosen(view)).toBeUndefined();
      });

      it('should drop what a removed balance held, and take it back with the balance', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          sheetAnswers: [{ kind: 'asset', asset: PRO }],
        });
        await view.type(view.byTestId('reconcile-amount-input'), '25000');
        expect(chosen(view)).toContain('Chantier Dupont');

        await view.click(view.byTestId('reconcile-remove-button'));
        expect(chosen(view)).toBeUndefined();

        await view.click(view.byTestId('reconcile-add-account-button'));
        await view.type(view.byTestId('reconcile-amount-input'), '25000');
        expect(chosen(view)).toContain('Chantier Dupont');
      });
    });

    describe('the gap equals an account not chosen', () => {
      it('should ask whether its money is on the compared account, and take it out on « Oui, le retirer »', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [UNLINKED],
          realized: pointed,
          ledger: {
            budgetLines: [],
            transactions: [
              {
                ...ESSENCE,
                id: 'tx-refund',
                name: 'Remboursement',
                kind: 'income',
              },
            ],
          },
        });
        await compare(view, '25000');
        // A suggestion is listed beside the question, so the list holds the screen.
        expect(view.allByTestId('reconcile-suggestion')).toHaveLength(1);

        expect(text(view, 'reconcile-gap-match')).toContain(
          'Chantier Dupont vaut 20’000.00 CHF : son argent est sur ce compte ?',
        );

        await view.click(view.byTestId('reconcile-gap-match-button'));

        expect(view.byTestId('reconcile-gap-match')).toBeNull();
        expect(text(view, 'reconcile-for-budget')).toContain('5’000.00');
        expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
          'Pareil des deux côtés',
        );
        // The matched screen ends the comparison: no emptied suggestions list.
        expect(view.byTestId('reconcile-finish-button')).not.toBeNull();
        expect(view.byTestId('reconcile-dismiss-button')).toBeNull();
        expect(view.assetApi.getNetWorth$).toHaveBeenCalledTimes(1);
      });

      it('should keep « sur ce compte » when the second row is a debt or empty', async () => {
        const CARD = linkedAsset({
          id: '77777777-7777-4777-8777-777777777777',
          name: 'Carte pro',
          direction: 'owe',
        });
        const view = await setup({
          accounts: [PRO, CARD],
          separated: [{ ...UNLINKED, latestValue: 19_900 }],
          realized: pointed,
        });
        await compare(view, '25000', '100');

        expect(text(view, 'reconcile-gap-match')).toContain('sur ce compte ?');
      });

      it('should say « sur un de ces comptes » with two balances', async () => {
        const view = await setup({
          accounts: [PRO, POSTFINANCE],
          separated: [UNLINKED],
          realized: pointed,
        });
        await compare(view, '25000', '0');

        expect(text(view, 'reconcile-gap-match')).toContain(
          'sur un de ces comptes ?',
        );
      });
    });

    describe('earlier months', () => {
      const CARRELEUR = createMockTransaction({
        id: 'tx-carreleur',
        name: 'Carreleur',
        amount: 3_000,
        kind: 'expense',
        accountId: CHANTIER.id,
        checkedAt: null,
        transactionDate: '2026-10-20T10:00:00+02:00',
      });
      const PEINTURE = createMockBudgetLine({
        id: 'line-peinture',
        name: 'Peinture',
        amount: 3_000,
        kind: 'expense',
        accountId: CHANTIER.id,
        checkedAt: null,
      });
      const october = (
        movements: Pick<
          EarlierSeparatedMonth['separatedAccounts'][number],
          'budgetLines' | 'transactions'
        >,
        year = 2026,
      ): EarlierSeparatedMonth[] => [
        {
          budgetId: '88888888-8888-4888-8888-888888888888',
          month: 10,
          year,
          separatedAccounts: [
            {
              accountId: CHANTIER.id,
              accountName: CHANTIER.name,
              ...movements,
            },
          ],
        },
      ];
      const withCarreleur = october({
        budgetLines: [],
        transactions: [CARRELEUR],
      });
      const suggestions = (view: Awaited<ReturnType<typeof setup>>) =>
        view
          .allByTestId('reconcile-suggestion')
          .map((row) => row.textContent?.replace(/\s+/g, ' ').trim());

      it('should read the earlier months of the compared budget and propose « Carreleur, octobre »', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: withCarreleur,
          realized: pointed,
        });
        await compare(view, '22000');

        expect(view.budgetApi.earlierSeparatedMovements$).toHaveBeenCalledWith(
          BUDGET_ID,
        );
        expect(suggestions(view)).toEqual([
          expect.stringContaining('Carreleur, octobre'),
        ]);
        expect(text(view, 'reconcile-for-budget')).toContain('2’000.00');
      });

      it('should add the year of another year', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: october(
            { budgetLines: [], transactions: [CARRELEUR] },
            2025,
          ),
          realized: pointed,
        });
        await compare(view, '22000');

        expect(suggestions(view)[0]).toContain('Carreleur, octobre 2025');
      });

      it('should point it by id, read both lists again and settle the gap', async () => {
        const pointing = { done: false };
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: () => (pointing.done ? [] : withCarreleur),
          reread: () => [
            { ...CHANTIER, latestValue: pointing.done ? 17_000 : 20_000 },
          ],
          realized: pointed,
        });
        view.budgetApi.toggleTransactionCheck$.mockImplementation(() => {
          pointing.done = true;
          return of({ success: true as const });
        });
        await compare(view, '22000');

        await view.click(view.allByTestId('reconcile-suggestion')[0]);

        expect(view.budgetApi.toggleTransactionCheck$).toHaveBeenCalledWith(
          'tx-carreleur',
        );
        expect(view.data.checkItem).not.toHaveBeenCalled();
        expect(view.budgetApi.cache.invalidate).toHaveBeenCalledWith([
          'budget',
          'details',
        ]);
        expect(view.budgetApi.earlierSeparatedMovements$).toHaveBeenCalledTimes(
          2,
        );
        expect(text(view, 'reconcile-deduction')).toContain('17’000.00');
        expect(view.byTestId('reconcile-step-heading')?.textContent).toContain(
          'Pareil des deux côtés',
        );
      });

      it('should say why in the snackbar and keep the row when an earlier pointing is refused', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: withCarreleur,
          realized: pointed,
        });
        view.budgetApi.toggleTransactionCheck$.mockReturnValue(
          throwError(() => new ApiError('refused', undefined, 429, undefined)),
        );
        await compare(view, '22000');

        view.assetApi.getNetWorth$.mockClear();
        await view.click(view.allByTestId('reconcile-suggestion')[0]);

        expect(view.snackBar.open).toHaveBeenCalledWith(
          expect.stringContaining('patiente une minute'),
          expect.any(String),
          expect.objectContaining({ verticalPosition: 'top' }),
        );
        expect(suggestions(view)).toEqual([
          expect.stringContaining('Carreleur, octobre'),
        ]);
        expect(view.budgetApi.earlierSeparatedMovements$).toHaveBeenCalledTimes(
          1,
        );
        expect(view.assetApi.getNetWorth$).not.toHaveBeenCalled();
      });

      it('should keep an earlier row listed, checked, then unchecked by a second tap (CA12)', async () => {
        const state = { checked: false };
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: () => (state.checked ? [] : withCarreleur),
          reread: () => [
            { ...CHANTIER, latestValue: state.checked ? 17_000 : 20_000 },
          ],
          realized: pointed,
        });
        view.budgetApi.toggleTransactionCheck$.mockImplementation(() => {
          state.checked = !state.checked;
          return of({ success: true as const });
        });
        await compare(view, '22000');

        await view.click(view.allByTestId('reconcile-suggestion')[0]);

        expect(suggestions(view)).toEqual([
          expect.stringContaining('Carreleur, octobre'),
        ]);
        expect(
          view
            .allByTestId('reconcile-suggestion')[0]
            .getAttribute('aria-checked'),
        ).toBe('true');

        await view.click(view.allByTestId('reconcile-suggestion')[0]);

        expect(view.budgetApi.toggleTransactionCheck$).toHaveBeenCalledTimes(2);
        expect(
          view
            .allByTestId('reconcile-suggestion')[0]
            .getAttribute('aria-checked'),
        ).toBe('false');
        expect(text(view, 'reconcile-deduction')).toContain('20’000.00');
      });

      it('should point an earlier prévision through the budget line route', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: october({ budgetLines: [PEINTURE], transactions: [] }),
          realized: pointed,
        });
        await compare(view, '22000');

        await view.click(view.allByTestId('reconcile-suggestion')[0]);

        expect(view.budgetApi.toggleBudgetLineCheck$).toHaveBeenCalledWith(
          'line-peinture',
        );
        expect(view.budgetApi.toggleTransactionCheck$).not.toHaveBeenCalled();
      });

      it('should show no earlier row, and block nothing, when the read fails', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [CHANTIER],
          earlier: 'error',
          realized: pointed,
        });
        await compare(view, '22000');

        expect(suggestions(view)).toEqual([]);
        expect(view.byTestId('reconcile-separated-stale')).toBeNull();
        expect(view.byTestId('reconcile-record-button')).not.toBeNull();
      });

      it('should propose nothing of an account that is not chosen', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [UNLINKED],
          earlier: withCarreleur,
          realized: pointed,
        });
        await compare(view, '22000');

        expect(view.host.textContent).not.toContain('Carreleur');
      });

      it('should never read the route when no separated account is offered', async () => {
        const view = await setup({
          accounts: [PRO],
          separated: [],
          earlier: withCarreleur,
        });
        await compare(view, '22000');

        expect(
          view.budgetApi.earlierSeparatedMovements$,
        ).not.toHaveBeenCalled();
      });
    });
  });
});
