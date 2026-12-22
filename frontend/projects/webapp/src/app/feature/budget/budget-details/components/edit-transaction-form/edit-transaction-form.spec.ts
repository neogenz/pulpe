import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { provideRouter } from '@angular/router';
import { EditTransactionForm } from './edit-transaction-form';
import { type TransactionUpdate } from 'pulpe-shared';
import { setTestInput } from '@app/testing/signal-test-utils';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { provideLocale } from '@core/locale';
import { StorageService } from '@core/storage/storage.service';
import { Logger } from '@core/logging/logger';
import { CurrencyConverterService } from '@core/currency';
import { UserSettingsStore } from '@core/user-settings';
import { PostHogService } from '@core/analytics/posthog';
import { AssetApi } from '@core/asset/asset-api';
import { createMockDataCache } from '@core/testing';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import {
  CHANTIER_DUPONT,
  COMPTE_COURANT,
  REVOLUT,
  TICKET_ASSETS,
  netWorthResponse,
} from '@app/testing/net-worth-fixtures';
import { BudgetDetailsStore } from '../../store/budget-details-store';
import { of } from 'rxjs';
import { TagStore } from '@core/tag';
import { createMockTagStore } from '@app/testing/tag-store.mock';
import type {
  Asset,
  SupportedCurrency,
  SupportedLocale,
  Transaction,
} from 'pulpe-shared';
import { describe, it, expect, beforeEach, vi } from 'vitest';

const TAG_ID = '00000000-0000-4000-8000-0000000000f1';

const mockStorageService: Partial<StorageService> = {
  get: () => null,
  getString: () => null,
  set: vi.fn(),
  setString: vi.fn(),
  remove: vi.fn(),
};

const mockLogger = {
  info: vi.fn(),
  debug: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe('EditTransactionForm', () => {
  let component: EditTransactionForm;
  let fixture: ComponentFixture<EditTransactionForm>;

  beforeEach(async () => {
    const converter = {
      convertWithMetadata: vi.fn().mockResolvedValue({
        convertedAmount: 0,
        metadata: null,
      }),
    };

    await TestBed.configureTestingModule({
      imports: [EditTransactionForm],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        provideAnimationsAsync(),
        provideRouter([]),
        ...provideLocale(),
        { provide: StorageService, useValue: mockStorageService },
        { provide: Logger, useValue: mockLogger },
        { provide: CurrencyConverterService, useValue: converter },
        { provide: TagStore, useValue: createMockTagStore() },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(EditTransactionForm);
    component = fixture.componentInstance;
    setTestInput(component.transaction, makeTransaction());
    fixture.detectChanges();
  });

  describe('Component Structure', () => {
    it('should have required properties defined', () => {
      expect(component.transaction).toBeDefined();
      expect(typeof component.transaction).toBe('function');

      expect(component.updateTransaction).toBeDefined();
      expect(typeof component.updateTransaction.emit).toBe('function');
      expect(component.cancelEdit).toBeDefined();
      expect(typeof component.cancelEdit.emit).toBe('function');

      expect(component.isUpdating).toBeDefined();
      expect(typeof component.isUpdating).toBe('function');
      expect(component.isUpdating()).toBe(false);
    });

    it('should expose transactionForm signal-form', () => {
      const tf = component['transactionForm'];
      expect(tf).toBeDefined();
      expect(tf.name).toBeDefined();
      expect(tf.money).toBeDefined();
      expect(tf.kind).toBeDefined();
      expect(tf.transactionDate).toBeDefined();
      expect(tf.tagIds).toBeDefined();
    });

    it('should have proper field validators', () => {
      component['model'].update((m) => ({ ...m, name: '' }));
      expect(
        component['transactionForm']
          .name()
          .errors()
          .some((e) => e.kind === 'required'),
      ).toBe(true);

      component['model'].update((m) => ({
        ...m,
        money: { ...m.money, amount: null },
      }));
      expect(
        component['transactionForm'].money
          .amount()
          .errors()
          .some((e) => e.kind === 'required'),
      ).toBe(true);

      component['model'].update((m) => ({
        ...m,
        money: { ...m.money, amount: 0 },
      }));
      expect(
        component['transactionForm'].money
          .amount()
          .errors()
          .some((e) => e.kind === 'min'),
      ).toBe(true);

      component['model'].update((m) => ({
        ...m,
        money: { ...m.money, amount: 0.01 },
      }));
      expect(
        component['transactionForm'].money
          .amount()
          .errors()
          .some((e) => e.kind === 'min'),
      ).toBe(false);

      component['model'].update((m) => ({ ...m, kind: null! }));
      expect(
        component['transactionForm']
          .kind()
          .errors()
          .some((e) => e.kind === 'required'),
      ).toBe(true);

      component['model'].update((m) => ({ ...m, transactionDate: null! }));
      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'required'),
      ).toBe(true);
    });
  });

  describe('Form Initialization', () => {
    it('should initialize model with transaction data', () => {
      const tx = makeTransaction({
        name: 'Loyer',
        amount: 1200,
        kind: 'expense',
        tagIds: [TAG_ID],
      });
      setTestInput(component.transaction, tx);
      fixture.detectChanges();

      expect(component['model']().name).toBe('Loyer');
      expect(component['model']().money.amount).toBe(1200);
      expect(component['model']().kind).toBe('expense');
      expect(component['model']().tagIds).toEqual([TAG_ID]);
    });
  });

  describe('savings-goal source (PUL-329)', () => {
    const GOAL_ID = '00000000-0000-4000-8000-0000000000a1';

    it('should link an active source to its goal without offering to change it', () => {
      setTestInput(
        component.transaction,
        makeTransaction({
          kind: 'income',
          sourceSavingsGoalId: GOAL_ID,
          sourceSavingsGoalName: 'Maison',
        }),
      );
      fixture.detectChanges();

      const link = fixture.nativeElement.querySelector(
        '[data-testid="edit-transaction-source-link"]',
      );
      expect(link.getAttribute('href')).toBe(`/savings-goals/${GOAL_ID}`);
      expect(
        link.querySelector('pulpe-savings-goal-source-line'),
      ).not.toBeNull();
      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="savings-goal-withdrawal-select"]',
        ),
      ).toBeNull();
    });

    it('should keep a broken source static and free of any link', () => {
      setTestInput(
        component.transaction,
        makeTransaction({
          kind: 'income',
          sourceSavingsGoalId: null,
          sourceSavingsGoalName: 'Maison',
        }),
      );
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector(
          '[data-testid="edit-transaction-source-broken"]',
        ),
      ).not.toBeNull();
      expect(fixture.nativeElement.querySelector('a[href]')).toBeNull();
    });
  });

  describe('Form Submission', () => {
    beforeEach(() => {
      setTestInput(component.transaction, makeTransaction({ amount: 10 }));
      fixture.detectChanges();
    });

    it('should set loading state during submit and reset after', async () => {
      const converter = TestBed.inject(CurrencyConverterService) as unknown as {
        convertWithMetadata: ReturnType<typeof vi.fn>;
      };
      let resolveConvert: (value: {
        convertedAmount: number;
        metadata: null;
      }) => void;
      converter.convertWithMetadata.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveConvert = resolve;
        }),
      );

      component['model'].update((m) => ({
        ...m,
        name: 'Test',
        money: { ...m.money, amount: 100 },
        kind: 'expense',
        transactionDate: new Date(),
      }));

      expect(component.isUpdating()).toBe(false);

      const submitPromise = component.onSubmit();

      expect(component.isUpdating()).toBe(true);

      resolveConvert!({ convertedAmount: 100, metadata: null });
      await submitPromise;

      expect(component.isUpdating()).toBe(false);
    });

    it('should not submit when form is invalid', async () => {
      component['model'].update((m) => ({
        ...m,
        name: '',
        money: { ...m.money, amount: null },
      }));

      const initialLoadingState = component.isUpdating();
      await component.onSubmit();

      expect(component.isUpdating()).toBe(initialLoadingState);
    });

    it('should not submit when already updating', async () => {
      const converter = TestBed.inject(CurrencyConverterService) as unknown as {
        convertWithMetadata: ReturnType<typeof vi.fn>;
      };
      let resolveConvert: (value: {
        convertedAmount: number;
        metadata: null;
      }) => void;
      converter.convertWithMetadata.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveConvert = resolve;
        }),
      );

      component['model'].update((m) => ({
        ...m,
        name: 'Test',
        money: { ...m.money, amount: 100 },
        kind: 'expense',
        transactionDate: new Date(),
      }));

      const submitPromise = component.onSubmit();
      expect(component.isUpdating()).toBe(true);

      await component.onSubmit();

      expect(converter.convertWithMetadata).toHaveBeenCalledTimes(1);

      resolveConvert!({ convertedAmount: 100, metadata: null });
      await submitPromise;
    });
  });

  describe('Date Constraints', () => {
    beforeEach(() => {
      setTestInput(component.transaction, makeTransaction());
      fixture.detectChanges();
    });

    it('should default to current month bounds', () => {
      const now = new Date();
      component['model'].update((m) => ({ ...m, transactionDate: now }));

      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(false);
    });

    it('should reject dates outside current month when no custom bounds', () => {
      const lastYear = new Date(new Date().getFullYear() - 1, 0, 15);
      component['model'].update((m) => ({ ...m, transactionDate: lastYear }));

      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(true);
    });

    it('should validate against custom min/max when signal inputs are provided', () => {
      const customMin = new Date(2024, 0, 1);
      const customMax = new Date(2024, 0, 31);

      setTestInput(component.minDateInput, customMin);
      setTestInput(component.maxDateInput, customMax);

      component['model'].update((m) => ({
        ...m,
        transactionDate: new Date(2024, 0, 15),
      }));
      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(false);

      component['model'].update((m) => ({
        ...m,
        transactionDate: new Date(2024, 5, 15),
      }));
      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(true);
    });

    it('should re-validate when bounds change (signal-forms tracks signals natively)', () => {
      setTestInput(component.minDateInput, new Date(2024, 0, 1));
      setTestInput(component.maxDateInput, new Date(2024, 0, 31));

      component['model'].update((m) => ({
        ...m,
        transactionDate: new Date(2024, 0, 15),
      }));
      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(false);

      setTestInput(component.minDateInput, new Date(2024, 1, 1));
      setTestInput(component.maxDateInput, new Date(2024, 1, 29));

      expect(
        component['transactionForm']
          .transactionDate()
          .errors()
          .some((e) => e.kind === 'dateOutOfRange'),
      ).toBe(true);
    });
  });

  describe('hiddenFields', () => {
    it('should default to empty array (no hidden fields)', () => {
      expect(component.hiddenFields()).toEqual([]);
      expect(component['isFieldHidden']('kind')).toBe(false);
      expect(component['isFieldHidden']('tags')).toBe(false);
    });

    it('should still emit original values for hidden fields on submit', async () => {
      const converter = TestBed.inject(CurrencyConverterService) as unknown as {
        convertWithMetadata: ReturnType<typeof vi.fn>;
      };
      converter.convertWithMetadata.mockResolvedValue({
        convertedAmount: 100,
        metadata: null,
      });

      setTestInput(component.transaction, makeTransaction({ amount: 10 }));
      fixture.detectChanges();

      component['model'].update((m) => ({
        ...m,
        name: 'Test',
        money: { ...m.money, amount: 100 },
        kind: 'expense',
        transactionDate: new Date(),
        tagIds: [TAG_ID],
      }));

      let emittedData: TransactionUpdate | undefined;
      component.updateTransaction.subscribe((data) => {
        emittedData = data;
      });

      await component.onSubmit();

      expect(emittedData).toBeDefined();
      expect(emittedData!.kind).toBe('expense');
      expect(emittedData!.tagIds).toEqual([TAG_ID]);
    });
  });
});

interface SettingsMock {
  currency: ReturnType<typeof signal<SupportedCurrency>>;
  showCurrencySelector: ReturnType<typeof signal<boolean>>;
  locale: ReturnType<typeof signal<SupportedLocale>>;
}
interface ConverterMock {
  convertWithMetadata: ReturnType<typeof vi.fn>;
}

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    budgetId: 'b-1',
    budgetLineId: null,
    name: 'Loyer',
    amount: 1200,
    kind: 'expense',
    transactionDate: new Date().toISOString(),
    tagIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    checkedAt: null,
    ...overrides,
  } as Transaction;
}

function configureForm({ userCurrency }: { userCurrency: SupportedCurrency }) {
  const settings: SettingsMock = {
    currency: signal<SupportedCurrency>(userCurrency),
    showCurrencySelector: signal(true),
    locale: signal<SupportedLocale>('fr'),
  };
  const converter: ConverterMock = {
    convertWithMetadata: vi.fn().mockResolvedValue({
      convertedAmount: 0,
      metadata: null,
    }),
  };

  TestBed.configureTestingModule({
    imports: [EditTransactionForm],
    providers: [
      provideZonelessChangeDetection(),
      ...provideTranslocoForTest(),
      provideAnimationsAsync(),
      ...provideLocale(),
      { provide: StorageService, useValue: mockStorageService },
      { provide: Logger, useValue: mockLogger },
      { provide: UserSettingsStore, useValue: settings },
      { provide: CurrencyConverterService, useValue: converter },
    ],
  });

  const fixture = TestBed.createComponent(EditTransactionForm);
  const component = fixture.componentInstance;
  return { fixture, component, converter, settings };
}

describe('EditTransactionForm — currency edit rules', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('shows picker when originalCurrency differs from user currency', () => {
    const { fixture, component } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        originalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      }),
    );
    fixture.detectChanges();

    expect(component['showCurrencySelector']()).toBe(true);
  });

  it('hides picker when originalCurrency is null/undefined (mono-currency)', () => {
    const { fixture, component } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(component.transaction, makeTransaction({ amount: 200 }));
    fixture.detectChanges();

    expect(component['showCurrencySelector']()).toBe(false);
  });

  it('hides picker when originalCurrency equals user currency', () => {
    const { fixture, component } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        originalAmount: 200,
        originalCurrency: 'CHF',
        targetCurrency: 'CHF',
        exchangeRate: 1,
      }),
    );
    fixture.detectChanges();

    expect(component['showCurrencySelector']()).toBe(false);
  });

  it('pre-fills form with originalAmount when picker is visible (alternate currency)', () => {
    const { fixture, component } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        amount: 120,
        originalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      }),
    );
    fixture.detectChanges();

    expect(component['model']().money.amount).toBe(100);
  });

  it('emits update with metadata when alternate-currency edit submits', async () => {
    const { fixture, component, converter } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        amount: 120,
        originalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      }),
    );
    fixture.detectChanges();

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 180,
      metadata: {
        originalAmount: 150,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      },
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 150 },
    }));

    let emitted: TransactionUpdate | undefined;
    component.updateTransaction.subscribe((d) => {
      emitted = d;
    });

    await component.onSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      150,
      'EUR',
      'CHF',
    );
    expect(emitted).toBeDefined();
    expect(emitted!.amount).toBe(180);
    expect(emitted!.originalAmount).toBe(150);
    expect(emitted!.originalCurrency).toBe('EUR');
    expect(emitted!.targetCurrency).toBe('CHF');
    expect(emitted!.exchangeRate).toBe(1.2);
  });

  it('emits update with metadata=null when mono-currency edit submits (converter short-circuits)', async () => {
    const { fixture, component, converter } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({ amount: 200, name: 'Loyer' }),
    );
    fixture.detectChanges();

    converter.convertWithMetadata.mockResolvedValue({
      convertedAmount: 250,
      metadata: null,
    });

    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 250 },
    }));

    let emitted: TransactionUpdate | undefined;
    component.updateTransaction.subscribe((d) => {
      emitted = d;
    });

    await component.onSubmit();

    expect(converter.convertWithMetadata).toHaveBeenCalledWith(
      250,
      'CHF',
      'CHF',
    );
    expect(emitted).toBeDefined();
    expect(emitted!.amount).toBe(250);
    expect(emitted!.originalAmount).toBeUndefined();
    expect(emitted!.originalCurrency).toBeUndefined();
    expect(emitted!.targetCurrency).toBeUndefined();
    expect(emitted!.exchangeRate).toBeUndefined();
  });

  it('blocks submit and sets conversionError when convertWithMetadata throws on alternate-currency edit', async () => {
    const { fixture, component, converter } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        amount: 120,
        originalAmount: 100,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 1.2,
      }),
    );
    fixture.detectChanges();

    converter.convertWithMetadata.mockRejectedValue(new Error('rate down'));
    component['model'].update((m) => ({
      ...m,
      money: { ...m.money, amount: 150 },
    }));

    let emitted: TransactionUpdate | undefined;
    component.updateTransaction.subscribe((d) => {
      emitted = d;
    });

    await component.onSubmit();

    expect(emitted).toBeUndefined();
    expect(component['conversionError']()).toBe(true);
  });

  it('should NOT reset user-edited model fields when settings.currency() changes', () => {
    const { fixture, component, settings } = configureForm({
      userCurrency: 'CHF',
    });

    setTestInput(
      component.transaction,
      makeTransaction({
        name: 'Original Name',
        amount: 100,
        originalCurrency: 'EUR',
        originalAmount: 90,
      }),
    );
    fixture.detectChanges();

    // Verify initial name
    expect(component['model']().name).toBe('Original Name');

    // User edits the model — simulates typing in the name field
    component['model'].update((m) => ({ ...m, name: 'User Edit' }));
    expect(component['model']().name).toBe('User Edit');

    // Settings currency flips — pre-fix bug: linkedSignal computation re-runs and wipes 'User Edit'
    settings.currency.set('EUR');
    fixture.detectChanges();

    // Post-fix expectation: user's edit survives the settings change
    expect(component['model']().name).toBe('User Edit');
  });
});

describe('EditTransactionForm account field (PUL-378)', () => {
  const setup = async (
    transaction: Transaction,
    { isNetWorthEnabled = true, assets = TICKET_ASSETS, month = null } = {} as {
      isNetWorthEnabled?: boolean;
      assets?: Asset[];
      month?: unknown;
    },
  ) => {
    TestBed.resetTestingModule();
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockReturnValue(isNetWorthEnabled);
    await TestBed.configureTestingModule({
      imports: [EditTransactionForm],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        provideAnimationsAsync(),
        provideRouter([]),
        ...provideLocale(),
        { provide: StorageService, useValue: mockStorageService },
        { provide: Logger, useValue: mockLogger },
        {
          provide: CurrencyConverterService,
          useValue: {
            convertWithMetadata: vi
              .fn()
              .mockResolvedValue({ convertedAmount: 1200, metadata: null }),
          },
        },
        { provide: TagStore, useValue: createMockTagStore() },
        { provide: PostHogService, useValue: postHog },
        {
          provide: AssetApi,
          useValue: {
            cache: createMockDataCache(),
            getNetWorth$: () => of(netWorthResponse(assets)),
          },
        },
        {
          provide: BudgetDetailsStore,
          useValue: { movementEffectMonth: () => month },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(EditTransactionForm);
    setTestInput(fixture.componentInstance.transaction, transaction);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const emitted: TransactionUpdate[] = [];
    fixture.componentInstance.updateTransaction.subscribe((d) =>
      emitted.push(d),
    );
    return { fixture, component: fixture.componentInstance, emitted };
  };
  const field = (fixture: ComponentFixture<EditTransactionForm>) =>
    fixture.nativeElement.querySelector(
      'pulpe-account-picker-field mat-select',
    );

  it('shows « Compte » on a free movement, on the account it carries', async () => {
    const { fixture, component } = await setup(
      makeTransaction({ accountId: REVOLUT.id }),
    );

    expect(field(fixture)).not.toBeNull();
    expect(component['model']().accountId).toBe(REVOLUT.id);
  });

  it('CA4: shows no « Compte » on a movement under a prévision', async () => {
    const { fixture } = await setup(
      makeTransaction({ budgetLineId: 'line-1' }),
    );

    expect(field(fixture)).toBeNull();
  });

  it('sends the picked account, and null for « Aucun »', async () => {
    const { component, emitted } = await setup(
      makeTransaction({ accountId: REVOLUT.id }),
    );

    await component.onSubmit();
    component['model'].update((m) => ({ ...m, accountId: null }));
    await component.onSubmit();

    expect(emitted.map((d) => d.accountId)).toEqual([REVOLUT.id, null]);
  });

  it('CA26: sends no accountId when the field is not shown (under a prévision, flag off)', async () => {
    const underLine = await setup(
      makeTransaction({ budgetLineId: 'line-1', accountId: null }),
    );
    await underLine.component.onSubmit();
    const flagOff = await setup(makeTransaction({ accountId: REVOLUT.id }), {
      isNetWorthEnabled: false,
    });
    await flagOff.component.onSubmit();

    expect(underLine.emitted[0]).not.toHaveProperty('accountId');
    expect(flagOff.emitted[0]).not.toHaveProperty('accountId');
    expect(field(flagOff.fixture)).toBeNull();
  });

  it('CA27: shows nothing until the account changes, then only that change', async () => {
    const menuisier = makeTransaction({
      id: 'menuisier',
      amount: 5000,
      accountId: CHANTIER_DUPONT.id,
      checkedAt: '2026-11-02T08:00:00.000Z',
    });
    const salaire = makeTransaction({
      id: 'salaire',
      kind: 'income',
      amount: 6000,
      accountId: COMPTE_COURANT.id,
      checkedAt: '2026-11-02T08:00:00.000Z',
    });
    const { fixture, component } = await setup(menuisier, {
      assets: [
        COMPTE_COURANT,
        { ...CHANTIER_DUPONT, latestValue: 15_000, convertedValue: 15_000 },
      ],
      month: {
        ledger: {
          budgetLines: [],
          transactions: [salaire, menuisier],
          rollover: 0,
        },
        sectionAccountIds: [CHANTIER_DUPONT.id],
      },
    });
    const lines = (testId: string) =>
      Array.from<HTMLElement>(
        fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`),
      ).map((node) =>
        (node.textContent ?? '').replace(/[\u202f\u00a0\s]+/g, ' ').trim(),
      );
    expect(lines('movement-effect-verdict')).toEqual([]);

    component['model'].update((m) => ({ ...m, accountId: COMPTE_COURANT.id }));
    fixture.detectChanges();

    expect(lines('movement-effect-verdict')).toEqual([
      'Ton disponible baisse de 5’000',
    ]);
    expect(lines('movement-effect-account')).toEqual([
      'Compte courant −5’000 5’000 → 0',
      'Chantier Dupont +5’000 15’000 → 20’000',
    ]);
  });

  it('shows « Versée sur » for a free saving and persists assetId updates', async () => {
    const { fixture, component, emitted } = await setup(
      makeTransaction({
        kind: 'saving',
        accountId: COMPTE_COURANT.id,
        assetId: null,
      }),
      { assets: [COMPTE_COURANT, CHANTIER_DUPONT] },
    );

    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="counterpart-picker-select"]',
      ),
    ).not.toBeNull();

    component['model'].update((m) => ({ ...m, assetId: CHANTIER_DUPONT.id }));
    await component.onSubmit();

    expect(emitted[0].assetId).toBe(CHANTIER_DUPONT.id);
  });

  it('keeps « Versée sur » and states it when an Épargne becomes a Dépense, so the server does not clear it', async () => {
    const { component, emitted } = await setup(
      makeTransaction({
        kind: 'saving',
        accountId: COMPTE_COURANT.id,
        assetId: CHANTIER_DUPONT.id,
      }),
      { assets: [COMPTE_COURANT, CHANTIER_DUPONT] },
    );

    component['setKind']('expense');
    await component.onSubmit();

    expect(emitted[0]).toMatchObject({
      kind: 'expense',
      assetId: CHANTIER_DUPONT.id,
    });
  });

  it('shows editable « Tiré de » for a free income already linked to a separated account, and hides it when unlinked or withdrawn from a goal', async () => {
    const linkedIncome = await setup(
      makeTransaction({
        kind: 'income',
        accountId: COMPTE_COURANT.id,
        assetId: CHANTIER_DUPONT.id,
      }),
      { assets: [COMPTE_COURANT, CHANTIER_DUPONT] },
    );
    expect(
      linkedIncome.fixture.nativeElement.querySelector(
        '[data-testid="counterpart-picker-select"]',
      ),
    ).not.toBeNull();

    linkedIncome.component['model'].update((m) => ({ ...m, assetId: null }));
    await linkedIncome.component.onSubmit();
    expect(linkedIncome.emitted[0].assetId).toBeNull();

    const unlinkedIncome = await setup(
      makeTransaction({
        kind: 'income',
        accountId: COMPTE_COURANT.id,
        assetId: null,
      }),
      { assets: [COMPTE_COURANT, CHANTIER_DUPONT] },
    );
    expect(
      unlinkedIncome.fixture.nativeElement.querySelector(
        '[data-testid="counterpart-picker-select"]',
      ),
    ).toBeNull();

    const goalWithdrawal = await setup(
      makeTransaction({
        kind: 'income',
        accountId: COMPTE_COURANT.id,
        assetId: null,
        sourceSavingsGoalId: '00000000-0000-4000-8000-0000000000a1',
      }),
      { assets: [COMPTE_COURANT, CHANTIER_DUPONT] },
    );
    expect(
      goalWithdrawal.fixture.nativeElement.querySelector(
        '[data-testid="counterpart-picker-select"]',
      ),
    ).toBeNull();
    await goalWithdrawal.component.onSubmit();
    expect(goalWithdrawal.emitted[0]).not.toHaveProperty('assetId');
  });
});
