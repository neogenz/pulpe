import { computed, LOCALE_ID, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Asset, AssetHistoryTransfer, Budget } from 'pulpe-shared';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMockBudget,
  createMockBudgetLine,
} from '@app/testing/mock-factories';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  buildAsset,
  CHANTIER_DUPONT,
  CHANTIER_LYON_TRANSFER,
  CHANTIER_MARTIN,
  COMPTE_COURANT,
  netWorthResponse,
  OLD_ACCOUNT,
  REVOLUT_TRANSFER,
  TRANSFER_ASSETS,
} from '@app/testing/net-worth-fixtures';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { injectNetWorthResource } from '@core/asset/net-worth';
import { BudgetApi, type BudgetDetailsViewModel } from '@core/budget';
import { CurrencyConverterService } from '@core/currency';
import { MoneyCache } from '@core/cache/money-cache';
import { UserSettingsStore } from '@core/user-settings';
import { NetWorthStore } from '../services/net-worth-store';
import {
  TransferFormDialog,
  type TransferFormDialogData,
} from './transfer-form-dialog';

const NOW = new Date('2026-11-12T09:00:00.000Z');
const TRANSFER_ID = '00000000-0000-4000-8000-0000000000f9';
const NOVEMBER_BUDGET_ID = '00000000-0000-4000-8000-000000000b11';

const NOVEMBER_BUDGET = createMockBudget({
  id: NOVEMBER_BUDGET_ID,
  month: 11,
  year: 2026,
  description: 'Novembre 2026',
  endingBalance: 3_000,
  rollover: 0,
});

const NOVEMBER_DETAILS: BudgetDetailsViewModel = {
  ...NOVEMBER_BUDGET,
  budgetLines: [
    createMockBudgetLine({
      id: 'line-income',
      budgetId: NOVEMBER_BUDGET_ID,
      name: 'Salaire',
      amount: 6_000,
      kind: 'income',
      accountId: COMPTE_COURANT.id,
    }),
  ],
  transactions: [],
  separatedAccounts: [],
};

const TWO_BUDGET_CHF_ACCOUNTS = [COMPTE_COURANT, REVOLUT_TRANSFER];

const stored = (
  overrides: Partial<AssetHistoryTransfer> = {},
): AssetHistoryTransfer => ({
  id: TRANSFER_ID,
  fromAssetId: COMPTE_COURANT.id,
  toAssetId: REVOLUT_TRANSFER.id,
  amount: 600,
  transferredAt: NOW.toISOString(),
  isCreation: false,
  label: { kind: 'to', name: 'Revolut', nameStartsWithVowel: false },
  ...overrides,
});

describe('TransferFormDialog', () => {
  const close = vi.fn();
  const store = {
    addTransfer: vi.fn(),
    addCrossSideTransfer: vi.fn(),
    updateTransfer: vi.fn(),
    removeTransfer: vi.fn(),
  };
  const openSnackBar = vi.fn();
  const refused = new Error('refused');
  /** Every write asked, whichever it is. */
  const writes = () => Object.values(store).flatMap(({ mock }) => mock.calls);
  const getNetWorth$ = vi.fn();
  const getAllBudgets$ = vi.fn();
  const getBudgetWithDetails$ = vi.fn();
  const fetchRate = vi.fn();
  const convertWithMetadata = vi.fn();
  const postHog = createMockPostHogService();
  const payDayOfMonth = signal(1);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    TestBed.resetTestingModule();
    close.mockClear();
    openSnackBar.mockReset();
    for (const write of Object.values(store))
      write.mockReset().mockResolvedValue(undefined);
    getNetWorth$.mockReset();
    getAllBudgets$.mockReset();
    getAllBudgets$.mockReturnValue(of([NOVEMBER_BUDGET]));
    getBudgetWithDetails$.mockReset();
    getBudgetWithDetails$.mockReturnValue(of(NOVEMBER_DETAILS));
    fetchRate.mockReset();
    fetchRate.mockResolvedValue({ rate: 0.94, cachedDate: '2026-11-12' });
    convertWithMetadata.mockReset();
    convertWithMetadata.mockImplementation(
      async (amount: number, from: string, to: string) =>
        from === to
          ? { convertedAmount: amount, metadata: null }
          : {
              convertedAmount: Number((amount * 0.94).toFixed(2)),
              metadata: {
                originalAmount: amount,
                originalCurrency: from,
                targetCurrency: to,
                exchangeRate: 0.94,
              },
              cachedDate: '2026-11-12',
              fromFallback: false,
            },
    );
    postHog.isFeatureEnabled.mockReturnValue(true);
    payDayOfMonth.set(1);
  });

  afterEach(() => vi.useRealTimers());

  async function render(
    data: ({ fromId: string } | { transfer: AssetHistoryTransfer }) & {
      isFullScreen?: boolean;
    },
    assets: Asset[] = TRANSFER_ASSETS,
  ): Promise<ComponentFixture<TransferFormDialog>> {
    const response = netWorthResponse(assets);
    getNetWorth$.mockReturnValue(
      of({ ...response, data: { ...response.data, rates: { EUR: 0.94 } } }),
    );
    TestBed.configureTestingModule({
      imports: [TransferFormDialog],
      providers: [
        provideNativeDateAdapter(),
        { provide: LOCALE_ID, useValue: 'fr-FR' },
        { provide: MatDialogRef, useValue: { close } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: data satisfies TransferFormDialogData,
        },
        {
          provide: NetWorthStore,
          useFactory: () => {
            const netWorth = injectNetWorthResource();
            return {
              ...store,
              netWorth,
              assets: computed(() => netWorth.value()?.assets ?? []),
            };
          },
        },
        { provide: MatSnackBar, useValue: { open: openSnackBar } },
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: { getNetWorth$ },
        },
        {
          provide: BudgetApi,
          useValue: {
            getAllBudgets$,
            getBudgetWithDetails$,
          },
        },
        {
          provide: CurrencyConverterService,
          useValue: {
            fetchRate,
            convert: (amount: number, rate: number) => amount * rate,
            convertWithMetadata,
          },
        },
        {
          provide: UserSettingsStore,
          useValue: {
            currency: signal('CHF' as const),
            payDayOfMonth,
            locale: signal('fr' as const),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TransferFormDialog);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const byTestId = (fixture: ComponentFixture<unknown>, id: string) =>
    fixture.nativeElement.querySelector(
      `[data-testid="${id}"]`,
    ) as HTMLElement | null;
  const plain = (value: string | null | undefined) =>
    (value ?? '').replace(/[\s\u202f\u00a0]+/g, ' ').trim();
  const text = (fixture: ComponentFixture<unknown>, id: string) =>
    plain(byTestId(fixture, id)?.textContent);
  const effectLines = (fixture: ComponentFixture<unknown>) =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll(
        '[data-testid="movement-effect-account"]',
      ),
    ).map((row) =>
      Array.from(row.children)
        .map((cell) => plain(cell.textContent))
        .join(' '),
    );
  const submit = (fixture: ComponentFixture<unknown>) =>
    byTestId(fixture, 'transfer-submit-button') as HTMLButtonElement;
  // `disabledInteractive` shows the state through aria, not the native attribute.
  const isDisabled = (button: HTMLElement | null) =>
    button?.getAttribute('aria-disabled') === 'true';

  async function type(
    fixture: ComponentFixture<unknown>,
    id: string,
    value: string,
  ): Promise<void> {
    const input = byTestId(fixture, id) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function pick(
    fixture: ComponentFixture<unknown>,
    field: 'from' | 'to',
    accountId: string,
  ): Promise<void> {
    byTestId(fixture, `transfer-${field}-select`)!
      .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
      .click();
    fixture.detectChanges();
    await fixture.whenStable();
    document
      .querySelector<HTMLElement>(
        `[data-testid="transfer-${field}-option-${accountId}"]`,
      )!
      .click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function swap(fixture: ComponentFixture<unknown>): Promise<void> {
    byTestId(fixture, 'transfer-swap-button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const select = (fixture: ComponentFixture<unknown>, field: 'from' | 'to') =>
    plain(
      byTestId(fixture, `transfer-${field}-select`)?.querySelector(
        '.mat-mdc-select-trigger',
      )?.textContent,
    );

  function setDate(
    fixture: ComponentFixture<TransferFormDialog>,
    date: Date,
  ): void {
    (
      fixture.componentInstance as unknown as {
        date: { set(value: Date): void };
      }
    ).date.set(date);
    fixture.detectChanges();
  }

  describe('noting a transfer', () => {
    it('starts on the account, prefills « Vers » when only one other account exists, announces the figures and sends without a date', async () => {
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );

      expect(text(fixture, 'transfer-title')).toBe('Noter un virement');
      expect(text(fixture, 'transfer-subtitle')).toBe(
        "Note un virement déjà fait à ta banque. Je n'envoie pas d'argent.",
      );
      expect(select(fixture, 'from')).toBe('Compte courant');
      expect(select(fixture, 'to')).toBe('Revolut');
      expect(isDisabled(submit(fixture))).toBe(true);

      await type(fixture, 'transfer-amount-input', '600');

      expect(text(fixture, 'movement-effect-verdict')).toBe(
        'Ton disponible ne bouge pas',
      );
      expect(effectLines(fixture)).toEqual([
        'Compte courant −600 5’000 → 4’400',
        'Revolut +600 200 → 800',
      ]);
      submit(fixture).click();
      expect(store.addTransfer).toHaveBeenCalledWith({
        fromAssetId: COMPTE_COURANT.id,
        toAssetId: REVOLUT_TRANSFER.id,
        amount: 600,
      });
    });

    it('stays open with what was typed when the write is refused, and closes once it goes through', async () => {
      store.addTransfer.mockRejectedValueOnce(refused);
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '600');

      submit(fixture).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(openSnackBar).toHaveBeenCalledOnce();

      submit(fixture).click();
      await fixture.whenStable();

      const transfer = {
        fromAssetId: COMPTE_COURANT.id,
        toAssetId: REVOLUT_TRANSFER.id,
        amount: 600,
      };
      expect(store.addTransfer.mock.calls).toEqual([[transfer], [transfer]]);
      expect(close).toHaveBeenCalledWith();
    });

    it('shows « Noter le virement » disabled and writes once while the write is pending', async () => {
      let answer!: () => void;
      store.addTransfer.mockReturnValueOnce(
        new Promise<void>((resolve) => (answer = resolve)),
      );
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '600');

      submit(fixture).click();
      fixture.detectChanges();

      expect(isDisabled(submit(fixture))).toBe(true);
      submit(fixture).click();
      answer();
      await fixture.whenStable();

      expect(writes()).toHaveLength(1);
      expect(close).toHaveBeenCalledOnce();
    });

    it('writes once when « Noter le virement » is pressed again as the sheet closes', async () => {
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '600');

      submit(fixture).click();
      await fixture.whenStable();
      submit(fixture).click();
      await fixture.whenStable();

      expect(writes()).toHaveLength(1);
    });

    it('offers both sides on creation without a side-restriction hint, and swaps when « De » takes the account of « Vers »', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });

      expect(byTestId(fixture, 'transfer-hint')).toBeNull();
      await pick(fixture, 'to', REVOLUT_TRANSFER.id);
      await pick(fixture, 'from', REVOLUT_TRANSFER.id);

      expect(select(fixture, 'from')).toBe('Revolut');
      expect(select(fixture, 'to')).toBe('Compte courant');
    });

    it('« De » never offers « Aucun » nor a debt', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });

      byTestId(fixture, 'transfer-from-select')!
        .querySelector<HTMLElement>('.mat-mdc-select-trigger')!
        .click();
      fixture.detectChanges();
      await fixture.whenStable();
      const options = plain(
        document.querySelector('.cdk-overlay-container')?.textContent,
      );

      expect(options).not.toContain('Aucun');
      expect(options).not.toContain('Crédit auto');
      expect(options).toContain('Chantier Lyon');
    });

    it('with no other account in the same currency, « Vers » reads « Aucun compte possible » and the button is disabled', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id }, [
        COMPTE_COURANT,
        CHANTIER_LYON_TRANSFER,
      ]);
      await type(fixture, 'transfer-amount-input', '600');

      expect(select(fixture, 'to')).toBe('Aucun compte possible');
      expect(text(fixture, 'transfer-hint')).toBe('Aucun autre compte en CHF.');
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    it('from a separated account, offers the other separated ones and announces both figures', async () => {
      const fixture = await render({ fromId: CHANTIER_DUPONT.id });

      await pick(fixture, 'to', CHANTIER_MARTIN.id);
      await type(fixture, 'transfer-amount-input', '2000');
      expect(effectLines(fixture)).toEqual([
        'Chantier Dupont −2’000 20’000 → 18’000',
        'Chantier Martin +2’000 3’000 → 5’000',
      ]);
    });

    it('from an account with no other in its currency, says so and offers nothing', async () => {
      const fixture = await render({ fromId: CHANTIER_LYON_TRANSFER.id });

      expect(select(fixture, 'to')).toBe('Aucun compte possible');
      expect(text(fixture, 'transfer-hint')).toBe('Aucun autre compte en EUR.');
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    it('a past day sends the start of that day and the account whose entry holds it reads « déjà compris »', async () => {
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '600');
      const tenth = new Date(2026, 10, 10);
      setDate(fixture, tenth);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(effectLines(fixture)).toEqual([
        'Compte courant −600 5’000 → 4’400',
        'Revolut : déjà compris dans ta saisie du 11 novembre',
      ]);
      submit(fixture).click();
      expect(store.addTransfer).toHaveBeenCalledWith({
        fromAssetId: COMPTE_COURANT.id,
        toAssetId: REVOLUT_TRANSFER.id,
        amount: 600,
        transferredAt: tenth.toISOString(),
      });
    });

    it('the date cannot be after today', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });

      expect(
        byTestId(fixture, 'transfer-date-input')!.getAttribute('max'),
      ).toBe('2026-11-12');
    });

    it('an overdraft is announced like any other figure', async () => {
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '6000');

      expect(effectLines(fixture)[0]).toBe(
        'Compte courant −6’000 5’000 → −1’000',
      );
    });
  });

  describe('noting a cross-side transfer (Budget ↔ Separated)', () => {
    it('Budget → Separated: defaults to saving, prefills description, previews target month and creates a checked transaction', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '4500');

      expect(byTestId(fixture, 'transfer-kind-toggle')).not.toBeNull();
      expect(
        (byTestId(fixture, 'transfer-description-input') as HTMLInputElement)
          .value,
      ).toBe('Virement vers Chantier Dupont');
      expect(text(fixture, 'movement-effect-month')).toBe(
        'Budget · novembre 2026',
      );
      expect(text(fixture, 'movement-effect-verdict')).toBe(
        'Ton disponible baisse de 4’500',
      );
      expect(effectLines(fixture)).toEqual([
        'Compte courant −4’500 5’000 → 500',
        'Chantier Dupont +4’500 20’000 → 24’500',
      ]);

      // Switch kind to expense and customize description
      byTestId(fixture, 'transfer-kind-expense')!
        .querySelector<HTMLElement>('button')!
        .click();
      await type(
        fixture,
        'transfer-description-input',
        'Versement 3ème pilier',
      );

      submit(fixture).click();
      await fixture.whenStable();

      expect(store.addCrossSideTransfer).toHaveBeenCalledWith({
        id: expect.any(String),
        budgetId: NOVEMBER_BUDGET_ID,
        name: 'Versement 3ème pilier',
        amount: 4500,
        kind: 'expense',
        accountId: COMPTE_COURANT.id,
        assetId: CHANTIER_DUPONT.id,
        transactionDate: NOW.toISOString(),
        checkedAt: NOW.toISOString(),
      });
    });

    it('keeps a typed description when « Vers » or « De » changes, while the prefilled or emptied one follows the account', async () => {
      const epargne = buildAsset({
        id: '00000000-0000-4000-8000-0000000000e1',
        name: 'Épargne projet',
        separatedFromBudget: true,
      });
      const fixture = await render({ fromId: COMPTE_COURANT.id }, [
        COMPTE_COURANT,
        REVOLUT_TRANSFER,
        CHANTIER_DUPONT,
        epargne,
      ]);
      const description = () =>
        (byTestId(fixture, 'transfer-description-input') as HTMLInputElement)
          .value;

      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await pick(fixture, 'to', epargne.id);
      expect(description()).toBe('Virement vers Épargne projet');

      await type(fixture, 'transfer-description-input', 'Rachat LPP');
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await pick(fixture, 'from', REVOLUT_TRANSFER.id);
      expect(description()).toBe('Rachat LPP');

      await type(fixture, 'transfer-description-input', '');
      await pick(fixture, 'to', epargne.id);
      expect(description()).toBe('Virement vers Épargne projet');
    });

    it('Separated → Budget: creates an income with elided description and no Épargne/Dépense toggle', async () => {
      const epargne = buildAsset({
        id: '00000000-0000-4000-8000-0000000000e1',
        name: 'Épargne projet',
        separatedFromBudget: true,
        latestValue: 10_000,
        recordedValue: 10_000,
        latestRecordedAt: '2026-11-01T10:00:00.000Z',
      });
      const fixture = await render({ fromId: epargne.id }, [
        COMPTE_COURANT,
        epargne,
      ]);

      expect(select(fixture, 'to')).toBe('Compte courant');
      expect(byTestId(fixture, 'transfer-kind-toggle')).toBeNull();
      expect(
        (byTestId(fixture, 'transfer-description-input') as HTMLInputElement)
          .value,
      ).toBe("Virement d'Épargne projet");

      await type(fixture, 'transfer-amount-input', '2000');

      expect(text(fixture, 'movement-effect-verdict')).toBe(
        'Ton disponible monte de 2’000',
      );
      expect(effectLines(fixture)).toEqual([
        'Épargne projet −2’000 10’000 → 8’000',
        'Compte courant +2’000 5’000 → 7’000',
      ]);

      const past = new Date(2026, 10, 5);
      setDate(fixture, past);
      await fixture.whenStable();
      fixture.detectChanges();

      submit(fixture).click();
      await fixture.whenStable();

      expect(store.addCrossSideTransfer).toHaveBeenCalledWith({
        id: expect.any(String),
        budgetId: NOVEMBER_BUDGET_ID,
        name: "Virement d'Épargne projet",
        amount: 2000,
        kind: 'income',
        accountId: COMPTE_COURANT.id,
        assetId: epargne.id,
        transactionDate: past.toISOString(),
        checkedAt: past.toISOString(),
      });
    });

    it('blocks submit with an explicit message when no budget exists for the chosen month', async () => {
      getAllBudgets$.mockReturnValue(of([]));
      const fixture = await render({ fromId: COMPTE_COURANT.id }, [
        COMPTE_COURANT,
        CHANTIER_DUPONT,
      ]);
      await type(fixture, 'transfer-amount-input', '1000');

      expect(text(fixture, 'transfer-missing-budget-error')).toContain(
        'novembre 2026',
      );
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    const budgetEur = buildAsset({
      id: '00000000-0000-4000-8000-0000000000e2',
      name: 'Compte EUR',
      currency: 'EUR',
      separatedFromBudget: false,
      latestValue: 2_000,
      recordedValue: 2_000,
      latestRecordedAt: '2026-11-01T10:00:00.000Z',
    });

    const renderEur = (others: (typeof CHANTIER_LYON_TRANSFER)[] = []) =>
      render({ fromId: budgetEur.id }, [
        budgetEur,
        CHANTIER_LYON_TRANSFER,
        ...others,
      ]);

    it('should keep the submitted accounts while the rate loads', async () => {
      const other = {
        ...CHANTIER_LYON_TRANSFER,
        id: '00000000-0000-4000-8000-0000000000e3',
        name: 'Autre compte EUR',
      };
      const fixture = await renderEur([other]);
      await pick(fixture, 'to', CHANTIER_LYON_TRANSFER.id);
      await type(fixture, 'transfer-amount-input', '100');
      let answerRate!: () => void;
      convertWithMetadata.mockReturnValueOnce(
        new Promise((resolve) => {
          answerRate = () => resolve({ convertedAmount: 94, metadata: null });
        }),
      );

      submit(fixture).click();
      await pick(fixture, 'to', other.id);
      answerRate();

      await vi.waitFor(() =>
        expect(store.addCrossSideTransfer).toHaveBeenCalledWith(
          expect.objectContaining({
            assetId: CHANTIER_LYON_TRANSFER.id,
            accountId: budgetEur.id,
            amount: 94,
          }),
        ),
      );
    });

    it('converts EUR cross-side transfers to CHF and blocks when FX rate is unavailable', async () => {
      const fixture = await renderEur();
      await type(fixture, 'transfer-amount-input', '100');

      submit(fixture).click();
      await fixture.whenStable();

      expect(store.addCrossSideTransfer).toHaveBeenCalledWith(
        expect.objectContaining({
          budgetId: NOVEMBER_BUDGET_ID,
          amount: 94,
          kind: 'saving',
          accountId: budgetEur.id,
          assetId: CHANTIER_LYON_TRANSFER.id,
          originalAmount: 100,
          originalCurrency: 'EUR',
          targetCurrency: 'CHF',
          exchangeRate: 0.94,
        }),
      );
    });

    it('stays open and writes nothing when the rate is refused at the moment of sending', async () => {
      convertWithMetadata.mockRejectedValueOnce(new Error('offline'));
      const fixture = await renderEur();
      await type(fixture, 'transfer-amount-input', '100');

      submit(fixture).click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(writes()).toEqual([]);
      expect(close).not.toHaveBeenCalled();
      expect(text(fixture, 'transfer-fx-error')).toContain('EUR');
      expect(isDisabled(submit(fixture))).toBe(false);
    });

    it('displays an explicit FX error and disables submit when EUR rate cannot be fetched', async () => {
      fetchRate.mockRejectedValue(new Error('offline'));
      const fixture = await renderEur();
      await type(fixture, 'transfer-amount-input', '100');

      expect(text(fixture, 'transfer-fx-error')).toContain('EUR');
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    it('previews the target month from the entry the budget page cached', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      TestBed.inject(MoneyCache).set(
        ['budget', 'details', NOVEMBER_BUDGET_ID],
        NOVEMBER_DETAILS,
      );
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '4500');

      expect(getBudgetWithDetails$).not.toHaveBeenCalled();
      expect(text(fixture, 'movement-effect-verdict')).toBe(
        'Ton disponible baisse de 4’500',
      );
    });

    it('picks the budget of the pay period, not the calendar month: paid on the 27th, the 28 October lands in November', async () => {
      payDayOfMonth.set(27);
      const october: Budget = {
        ...NOVEMBER_BUDGET,
        id: '00000000-0000-4000-8000-000000000b10',
        month: 10,
      };
      getAllBudgets$.mockReturnValue(of([october, NOVEMBER_BUDGET]));
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '100');
      setDate(fixture, new Date(2026, 9, 28));
      await fixture.whenStable();
      fixture.detectChanges();

      expect(text(fixture, 'movement-effect-month')).toBe(
        'Budget · novembre 2026',
      );
      submit(fixture).click();
      await fixture.whenStable();
      expect(store.addCrossSideTransfer).toHaveBeenCalledWith(
        expect.objectContaining({ budgetId: NOVEMBER_BUDGET_ID }),
      );
    });

    it('says the budgets could not be read and reads them again on « Réessayer »', async () => {
      getAllBudgets$.mockReturnValue(throwError(() => new Error('offline')));
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '100');

      expect(text(fixture, 'transfer-budgets-load-error')).toContain(
        'Impossible de charger tes budgets',
      );
      expect(byTestId(fixture, 'transfer-missing-budget-error')).toBeNull();
      expect(isDisabled(submit(fixture))).toBe(true);

      getAllBudgets$.mockReturnValue(of([NOVEMBER_BUDGET]));
      byTestId(fixture, 'transfer-budgets-retry-button')!.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(byTestId(fixture, 'transfer-budgets-load-error')).toBeNull();
      expect(isDisabled(submit(fixture))).toBe(false);
    });

    it('keeps the prefilled description within 100 characters for a 100-character account name, and blocks a longer typed one', async () => {
      const longName = 'C'.repeat(100);
      const fixture = await render({ fromId: COMPTE_COURANT.id }, [
        COMPTE_COURANT,
        { ...CHANTIER_DUPONT, name: longName },
      ]);
      await type(fixture, 'transfer-amount-input', '100');
      const input = byTestId(
        fixture,
        'transfer-description-input',
      ) as HTMLInputElement;

      expect(input.value).toHaveLength(100);
      expect(input.value.startsWith('Virement vers C')).toBe(true);
      expect(isDisabled(submit(fixture))).toBe(false);

      await type(fixture, 'transfer-description-input', 'D'.repeat(101));

      expect(byTestId(fixture, 'transfer-description-too-long')).not.toBeNull();
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    it('sends the same id again when the first write did not answer, so the transfer lands once', async () => {
      store.addCrossSideTransfer.mockRejectedValueOnce(refused);
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '4500');

      submit(fixture).click();
      await fixture.whenStable();
      fixture.detectChanges();
      submit(fixture).click();
      await fixture.whenStable();

      expect(store.addCrossSideTransfer).toHaveBeenCalledTimes(2);
      const ids = store.addCrossSideTransfer.mock.calls.map(([{ id }]) => id);
      expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
      expect(ids[1]).toBe(ids[0]);
    });
  });

  describe('swapping « De » and « Vers »', () => {
    const description = (fixture: ComponentFixture<unknown>) =>
      (byTestId(fixture, 'transfer-description-input') as HTMLInputElement)
        .value;
    const swapButton = (fixture: ComponentFixture<unknown>) =>
      byTestId(fixture, 'transfer-swap-button') as HTMLButtonElement | null;

    it('should exchange the two accounts and update the effect', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', REVOLUT_TRANSFER.id);
      await type(fixture, 'transfer-amount-input', '600');

      await swap(fixture);

      expect(select(fixture, 'from')).toBe('Revolut');
      expect(select(fixture, 'to')).toBe('Compte courant');
      expect(effectLines(fixture)).toEqual([
        'Revolut −600 200 → −400',
        'Compte courant +600 5’000 → 5’600',
      ]);
    });

    it('should be disabled while « Vers » is empty', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id }, [
        COMPTE_COURANT,
      ]);

      expect(swapButton(fixture)!.disabled).toBe(true);
    });

    it('should be disabled while the write is pending', async () => {
      store.addTransfer.mockReturnValueOnce(new Promise(() => undefined));
      const fixture = await render(
        { fromId: COMPTE_COURANT.id },
        TWO_BUDGET_CHF_ACCOUNTS,
      );
      await type(fixture, 'transfer-amount-input', '600');
      expect(swapButton(fixture)!.disabled).toBe(false);

      submit(fixture).click();
      fixture.detectChanges();

      expect(swapButton(fixture)!.disabled).toBe(true);
    });

    it('should be absent on a creation line and on a transfer whose other account was deleted', async () => {
      const creation = await render({
        transfer: stored({ toAssetId: CHANTIER_MARTIN.id, isCreation: true }),
      });
      expect(swapButton(creation)).toBeNull();

      TestBed.resetTestingModule();
      const orphan = await render({ transfer: stored({ toAssetId: null }) });
      expect(swapButton(orphan)).toBeNull();
    });

    it('should turn budget → separated into separated → budget: no Épargne/Dépense choice, the « from » description, an income', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '4500');
      expect(byTestId(fixture, 'transfer-kind-toggle')).not.toBeNull();
      expect(description(fixture)).toBe('Virement vers Chantier Dupont');

      await swap(fixture);

      expect(byTestId(fixture, 'transfer-kind-toggle')).toBeNull();
      expect(description(fixture)).toBe('Virement de Chantier Dupont');
      expect(text(fixture, 'movement-effect-verdict')).toBe(
        'Ton disponible monte de 4’500',
      );
    });

    it('should keep a typed description', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-description-input', 'Rachat LPP');

      await swap(fixture);

      expect(description(fixture)).toBe('Rachat LPP');
    });

    it('should leave « Vers » empty and block saving when the stored « De » is archived', async () => {
      const fixture = await render({
        transfer: stored({ fromAssetId: 'archived-account' }),
      });

      await swap(fixture);

      expect(select(fixture, 'from')).toBe('Revolut');
      expect(select(fixture, 'to')).toBe('Aucun');
      expect(isDisabled(submit(fixture))).toBe(true);
    });

    it('should be disabled when the stored « Vers » is archived, since « De » cannot offer it', async () => {
      const fixture = await render({
        transfer: stored({ toAssetId: OLD_ACCOUNT.id }),
      });

      expect(select(fixture, 'to')).toBe('Ancien compte');
      expect(swapButton(fixture)!.disabled).toBe(true);
    });

    it('should change the « Compté dans » line when Épargne or Dépense is picked', async () => {
      const fixture = await render({ fromId: COMPTE_COURANT.id });
      await pick(fixture, 'to', CHANTIER_DUPONT.id);
      await type(fixture, 'transfer-amount-input', '4500');
      expect(text(fixture, 'movement-effect-counted-as')).toBe(
        'Compté dans ce que tu mets de côté',
      );

      byTestId(fixture, 'transfer-kind-expense')!
        .querySelector<HTMLElement>('button')!
        .click();
      fixture.detectChanges();

      expect(text(fixture, 'movement-effect-counted-as')).toBe(
        'Compté dans tes dépenses du mois',
      );
    });
  });

  describe('editing a transfer', () => {
    const afterTransfer = [
      { ...COMPTE_COURANT, latestValue: 4_400 },
      { ...REVOLUT_TRANSFER, latestValue: 800 },
      ...TRANSFER_ASSETS.slice(2),
    ];

    it('opens filled, stays same-side with the side hint, announces the new amount and patches the amount only', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);

      expect(text(fixture, 'transfer-title')).toBe('Modifier le virement');
      expect(text(fixture, 'transfer-subtitle')).toBe(
        "Note un virement déjà fait à ta banque. Je n'envoie pas d'argent.",
      );
      expect(text(fixture, 'transfer-hint')).toContain(
        'Les comptes séparés du budget ne sont pas proposés',
      );
      expect(select(fixture, 'from')).toBe('Compte courant');
      expect(select(fixture, 'to')).toBe('Revolut');
      expect(
        (byTestId(fixture, 'transfer-amount-input') as HTMLInputElement).value,
      ).not.toBe('');

      await type(fixture, 'transfer-amount-input', '700');

      expect(effectLines(fixture)).toEqual([
        'Compte courant −100 4’400 → 4’300',
        'Revolut +100 800 → 900',
      ]);
      submit(fixture).click();
      expect(store.updateTransfer).toHaveBeenCalledWith(TRANSFER_ID, {
        amount: 700,
      });
    });

    it.each([
      ['Épargne projet', "tiré d'Épargne projet."],
      ['Yuh', 'tiré de Yuh.'],
    ])(
      'names « %s » in the edit hint with the right elision when editing a separated transfer',
      async (name, expected) => {
        const from = { ...CHANTIER_DUPONT, name };
        const fixture = await render(
          {
            transfer: stored({
              fromAssetId: from.id,
              toAssetId: CHANTIER_MARTIN.id,
            }),
          },
          [COMPTE_COURANT, from, CHANTIER_MARTIN],
        );

        expect(text(fixture, 'transfer-hint')).toContain(expected);
      },
    );

    it('closes without a write when nothing changed', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);

      submit(fixture).click();

      expect(writes()).toEqual([]);
      expect(close).toHaveBeenCalledWith();
    });

    it('changing « De » keeps the stored « Vers » only while the pair stays valid, and sends both accounts', async () => {
      const fixture = await render({ transfer: stored() }, [
        ...afterTransfer,
        buildAsset({ id: 'e1', name: 'Livret' }),
      ]);

      await pick(fixture, 'from', 'e1');

      expect(select(fixture, 'from')).toBe('Livret');
      expect(select(fixture, 'to')).toBe('Revolut');
      submit(fixture).click();
      expect(store.updateTransfer).toHaveBeenCalledWith(TRANSFER_ID, {
        fromAssetId: 'e1',
      });
    });

    it('sends null to date a transfer back to today', async () => {
      const past = new Date(2026, 10, 10);
      const fixture = await render(
        { transfer: stored({ transferredAt: past.toISOString() }) },
        afterTransfer,
      );

      setDate(fixture, NOW);
      submit(fixture).click();

      expect(store.updateTransfer).toHaveBeenCalledWith(TRANSFER_ID, {
        transferredAt: null,
      });
    });

    it('deleting asks first, with both accounts coming back, then deletes', async () => {
      const fixture = await render({ transfer: stored({ amount: 700 }) }, [
        { ...COMPTE_COURANT, latestValue: 4_300 },
        { ...REVOLUT_TRANSFER, latestValue: 900 },
        ...TRANSFER_ASSETS.slice(2),
      ]);

      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();

      expect(text(fixture, 'transfer-title')).toBe('Supprimer ce virement ?');
      expect(byTestId(fixture, 'transfer-subtitle')).toBeNull();
      expect(effectLines(fixture)).toEqual([
        'Compte courant +700 4’300 → 5’000',
        'Revolut −700 900 → 200',
      ]);
      expect(close).not.toHaveBeenCalled();
      byTestId(fixture, 'transfer-delete-confirm-button')!.click();
      expect(store.removeTransfer).toHaveBeenCalledWith(TRANSFER_ID);
    });

    it('cannot be left, even by an untouched submit, while the write is pending, and can again once it is refused', async () => {
      let refuse!: (error: Error) => void;
      store.updateTransfer.mockReturnValueOnce(
        new Promise((_, reject) => (refuse = reject)),
      );
      const fixture = await render(
        { transfer: stored(), isFullScreen: true },
        afterTransfer,
      );
      const dialogRef = TestBed.inject(MatDialogRef);
      await type(fixture, 'transfer-amount-input', '700');

      submit(fixture).click();
      fixture.detectChanges();
      byTestId(fixture, 'transfer-cancel-button')!.click();
      byTestId(fixture, 'transfer-close-button')!.click();
      await type(fixture, 'transfer-amount-input', '600');
      submit(fixture).click();

      expect(close).not.toHaveBeenCalled();
      expect(dialogRef.disableClose).toBe(true);
      expect(isDisabled(byTestId(fixture, 'transfer-cancel-button'))).toBe(
        true,
      );
      expect(isDisabled(byTestId(fixture, 'transfer-close-button'))).toBe(true);

      refuse(refused);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(dialogRef.disableClose).toBe(false);
      byTestId(fixture, 'transfer-cancel-button')!.click();
      expect(close).toHaveBeenCalledOnce();
    });

    it('stays on the delete confirmation while the deletion is pending', async () => {
      store.removeTransfer.mockReturnValueOnce(new Promise(() => undefined));
      const fixture = await render({ transfer: stored() }, afterTransfer);
      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();

      byTestId(fixture, 'transfer-delete-confirm-button')!.click();
      fixture.detectChanges();
      const back = byTestId(fixture, 'transfer-delete-back-button')!;
      expect(isDisabled(back)).toBe(true);
      back.click();
      fixture.detectChanges();

      expect(text(fixture, 'transfer-title')).toBe('Supprimer ce virement ?');
    });

    it('does not open the delete confirmation while an edit is pending', async () => {
      store.updateTransfer.mockReturnValueOnce(new Promise(() => undefined));
      const fixture = await render({ transfer: stored() }, afterTransfer);
      await type(fixture, 'transfer-amount-input', '700');

      submit(fixture).click();
      fixture.detectChanges();
      const remove = byTestId(fixture, 'transfer-delete-button')!;
      expect(isDisabled(remove)).toBe(true);
      remove.click();
      fixture.detectChanges();

      expect(text(fixture, 'transfer-title')).toBe('Modifier le virement');
    });

    it('stays on the delete confirmation once the deletion is refused, and deletes on the next press', async () => {
      store.removeTransfer.mockRejectedValueOnce(refused);
      const fixture = await render({ transfer: stored() }, afterTransfer);
      const dialogRef = TestBed.inject(MatDialogRef);
      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();
      const confirm = byTestId(fixture, 'transfer-delete-confirm-button')!;

      confirm.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(close).not.toHaveBeenCalled();
      expect(text(fixture, 'transfer-title')).toBe('Supprimer ce virement ?');
      expect(dialogRef.disableClose).toBe(false);
      expect(isDisabled(confirm)).toBe(false);
      expect(isDisabled(byTestId(fixture, 'transfer-delete-back-button'))).toBe(
        false,
      );

      confirm.click();
      await fixture.whenStable();

      expect(store.removeTransfer).toHaveBeenCalledTimes(2);
      expect(store.removeTransfer).toHaveBeenLastCalledWith(TRANSFER_ID);
    });

    it('deletes once when the confirmation is pressed again as the sheet closes', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);
      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();
      const confirm = byTestId(fixture, 'transfer-delete-confirm-button')!;

      confirm.click();
      fixture.detectChanges();
      expect(isDisabled(confirm)).toBe(true);
      await fixture.whenStable();
      confirm.click();
      await fixture.whenStable();

      expect(writes()).toHaveLength(1);
      expect(store.removeTransfer).toHaveBeenCalledWith(TRANSFER_ID);
    });

    it('moves the focus to the confirm button, then back to the delete button', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);

      byTestId(fixture, 'transfer-delete-button')!.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        byTestId(fixture, 'transfer-delete-confirm-button'),
      );

      byTestId(fixture, 'transfer-delete-back-button')!.click();
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        byTestId(fixture, 'transfer-delete-button'),
      );
    });

    it('paints the confirm button with the error color', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);

      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();

      expect(
        byTestId(fixture, 'transfer-delete-confirm-button')!.classList,
      ).toContain('warn-theme');
    });

    it('going back from the confirmation returns to the form', async () => {
      const fixture = await render({ transfer: stored() }, afterTransfer);

      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();
      byTestId(fixture, 'transfer-delete-back-button')!.click();
      fixture.detectChanges();

      expect(text(fixture, 'transfer-title')).toBe('Modifier le virement');
      expect(close).not.toHaveBeenCalled();
    });

    it('a transfer whose other account is deleted reads « Compte supprimé », read-only, and keeps amount, date and delete', async () => {
      const fixture = await render(
        {
          transfer: stored({
            toAssetId: null,
            label: { kind: 'to', name: null, nameStartsWithVowel: false },
          }),
        },
        afterTransfer,
      );

      expect(
        (byTestId(fixture, 'transfer-to-readonly') as HTMLInputElement).value,
      ).toBe('Compte supprimé');
      expect(byTestId(fixture, 'transfer-to-select')).toBeNull();
      expect(byTestId(fixture, 'transfer-delete-button')).not.toBeNull();
      await type(fixture, 'transfer-amount-input', '700');
      submit(fixture).click();
      expect(store.updateTransfer).toHaveBeenCalledWith(TRANSFER_ID, {
        amount: 700,
      });
    });
  });

  describe('a creation line', () => {
    const line = stored({
      toAssetId: CHANTIER_MARTIN.id,
      amount: 3_000,
      isCreation: true,
      transferredAt: CHANTIER_MARTIN.latestRecordedAt,
      label: {
        kind: 'creation',
        name: 'Chantier Martin',
        nameStartsWithVowel: false,
      },
    });
    const accounts = [
      { ...COMPTE_COURANT, latestValue: 2_000 },
      ...TRANSFER_ASSETS.slice(1),
    ];

    it('is titled by its label, edits the amount only and announces both accounts', async () => {
      const fixture = await render({ transfer: line }, accounts);

      expect(text(fixture, 'transfer-title')).toBe(
        'Création de Chantier Martin',
      );
      expect(byTestId(fixture, 'transfer-subtitle')).toBeNull();
      expect(byTestId(fixture, 'transfer-from-select')).toBeNull();
      expect(
        (byTestId(fixture, 'transfer-from-readonly') as HTMLInputElement).value,
      ).toBe('Compte courant');
      expect(
        (byTestId(fixture, 'transfer-date-input') as HTMLInputElement).disabled,
      ).toBe(true);

      await type(fixture, 'transfer-amount-input', '3500');

      expect(effectLines(fixture)).toEqual([
        'Compte courant −500 2’000 → 1’500',
        'Chantier Martin +500 3’000 → 3’500',
      ]);
      submit(fixture).click();
      expect(store.updateTransfer).toHaveBeenCalledWith(TRANSFER_ID, {
        amount: 3500,
      });
    });

    it('« Supprimer la ligne » asks « Supprimer cette ligne ? » with the accounts going back', async () => {
      const fixture = await render({ transfer: line }, accounts);

      expect(text(fixture, 'transfer-delete-button')).toBe(
        'Supprimer la ligne',
      );
      byTestId(fixture, 'transfer-delete-button')!.click();
      fixture.detectChanges();

      expect(text(fixture, 'transfer-title')).toBe('Supprimer cette ligne ?');
      expect(effectLines(fixture)).toEqual([
        'Compte courant +3’000 2’000 → 5’000',
        'Chantier Martin −3’000 3’000 → 0',
      ]);
    });

    it('titles a line in the elided French form from the label flag', async () => {
      const fixture = await render(
        {
          transfer: {
            ...line,
            label: {
              kind: 'creation',
              name: 'Épargne',
              nameStartsWithVowel: true,
            },
          },
        },
        accounts,
      );

      expect(text(fixture, 'transfer-title')).toBe("Création d'Épargne");
    });
  });
});
