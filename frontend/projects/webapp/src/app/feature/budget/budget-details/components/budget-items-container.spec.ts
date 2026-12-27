import {
  createBudgetLineTableItem,
  type LinkedAssets,
} from '../view-models/budget-item-data-builder';
import { registerLocaleData } from '@angular/common';
import localeDE from '@angular/common/locales/de-CH';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ANIMATION_MODULE_TYPE, computed, signal } from '@angular/core';
import { SIGNAL } from '@angular/core/primitives/signals';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import {
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import {
  createMockTagStore,
  type MockTagStore,
} from '@app/testing/tag-store.mock';
import { createMockPostHogService } from '@app/testing/mock-posthog';
import { PostHogService } from '@core/analytics/posthog';
import { STORAGE_KEYS, StorageService } from '@core/storage';
import { TagStore } from '@core/tag';
import { UserSettingsStore } from '@core/user-settings';
import { ApplicationConfiguration } from '@core/config/application-configuration';
import { TransactionApi } from '@core/transaction/transaction-api';
import { firstValueFrom, of, Subject } from 'rxjs';
import { ApiError } from '@core/api/api-error';
import {
  API_ERROR_CODES,
  FEATURE_FLAGS,
  transactionUpdateSchema,
  type BudgetLine,
  type Transaction,
  type TransactionUpdate,
} from 'pulpe-shared';
import { BudgetItemsContainer } from './budget-items-container';
import { BudgetTable } from './budget-table/budget-table';
import { BudgetTagFilter } from './budget-table/budget-tag-filter';
import { BudgetDetailsDialogService } from '../budget-details-dialog.service';
import { BudgetDetailsStore } from '../store/budget-details-store';

registerLocaleData(localeDE);

const REFUSAL = new ApiError(
  'refused',
  API_ERROR_CODES.SAVINGS_GOAL_WITHDRAWAL_INSUFFICIENT_BALANCE,
  422,
  undefined,
);
const MOTIVE =
  "Cet objectif n'a pas assez d'argent pour ce montant — vérifie le disponible affiché";

const LOST_TO_ANOTHER_WRITE = new ApiError(
  'conflict',
  API_ERROR_CODES.CONCURRENT_MODIFICATION,
  409,
  undefined,
);
const NOT_ADDED = "L'ajout de la prévision a échoué — réessaie";

const mockStorageService = {
  get: (key: string) =>
    key === STORAGE_KEYS.BUDGET_DESKTOP_VIEW ? 'table' : null,
  set: () => undefined,
  remove: () => undefined,
};

const privacyTestTag = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Médicaments Lisa',
};

interface MockStore {
  budgetDetails: ReturnType<typeof signal<unknown>>;
  filteredBudgetLines: ReturnType<typeof signal<BudgetLine[]>>;
  filteredTransactions: ReturnType<typeof signal<Transaction[]>>;
  separatedSections: ReturnType<typeof signal<unknown[]>>;
  ledger: ReturnType<typeof computed<unknown>>;
  isShowingOnlyUnchecked: ReturnType<typeof signal<boolean>>;
  searchText: ReturnType<typeof signal<string>>;
  checkedItemsCount: ReturnType<typeof signal<number>>;
  totalItemsCount: ReturnType<typeof signal<number>>;
  totalBudgetLinesCount: ReturnType<typeof signal<number>>;
  realizedBalance: ReturnType<typeof signal<number>>;
  previousMonthRollover: ReturnType<typeof signal<number>>;
  hasNextMonthBudget: ReturnType<typeof signal<boolean>>;
  nextMonthLabel: ReturnType<typeof signal<string>>;
  savingsWithdrawalOriginLabel: ReturnType<typeof signal<string>>;
  linkedAssets: ReturnType<typeof signal<LinkedAssets>>;
  savingsWithdrawalDeficit: ReturnType<typeof signal<number>>;
  savingsGoalNameById: ReturnType<typeof signal<ReadonlyMap<string, string>>>;
  collapsedSections: ReturnType<typeof signal<ReadonlySet<string>>>;
  setSectionExpanded: ReturnType<typeof vi.fn>;
  setSearchText: ReturnType<typeof vi.fn>;
  setIsShowingOnlyUnchecked: ReturnType<typeof vi.fn>;
  createBudgetLine: ReturnType<typeof vi.fn>;
  createBudgetLineSpread: ReturnType<typeof vi.fn>;
  updateBudgetLine: ReturnType<typeof vi.fn>;
  deleteBudgetLine: ReturnType<typeof vi.fn>;
  deleteTransaction: ReturnType<typeof vi.fn>;
  resetBudgetLineFromTemplate: ReturnType<typeof vi.fn>;
  spreadExistingBudgetLine: ReturnType<typeof vi.fn>;
  postponeBudgetLine: ReturnType<typeof vi.fn>;
  postponeTransaction: ReturnType<typeof vi.fn>;
  toggleCheck: ReturnType<typeof vi.fn>;
  toggleTransactionCheck: ReturnType<typeof vi.fn>;
  checkAllAllocatedTransactions: ReturnType<typeof vi.fn>;
  createAllocatedTransaction: ReturnType<typeof vi.fn>;
  updateTransaction: ReturnType<typeof vi.fn>;
  createSavingsWithdrawal: ReturnType<typeof vi.fn>;
  deleteSavingsWithdrawal: ReturnType<typeof vi.fn>;
}

function createMockStore(): MockStore {
  const budgetDetails = signal<unknown>(null);
  return {
    budgetDetails,
    filteredBudgetLines: signal<BudgetLine[]>([]),
    filteredTransactions: signal<Transaction[]>([]),
    separatedSections: signal<unknown[]>([]),
    ledger: computed(() => budgetDetails()),
    isShowingOnlyUnchecked: signal(false),
    searchText: signal(''),
    checkedItemsCount: signal(0),
    totalItemsCount: signal(0),
    totalBudgetLinesCount: signal(0),
    realizedBalance: signal(0),
    previousMonthRollover: signal(0),
    hasNextMonthBudget: signal(false),
    nextMonthLabel: signal(''),
    savingsWithdrawalOriginLabel: signal(''),
    linkedAssets: signal<LinkedAssets>(new Map()),
    savingsWithdrawalDeficit: signal(0),
    savingsGoalNameById: signal<ReadonlyMap<string, string>>(new Map()),
    collapsedSections: signal<ReadonlySet<string>>(new Set()),
    setSectionExpanded: vi.fn(),
    setSearchText: vi.fn(),
    setIsShowingOnlyUnchecked: vi.fn(),
    createBudgetLine: vi.fn(),
    createBudgetLineSpread: vi.fn(),
    updateBudgetLine: vi.fn(),
    deleteBudgetLine: vi.fn(),
    deleteTransaction: vi.fn(),
    resetBudgetLineFromTemplate: vi.fn(),
    spreadExistingBudgetLine: vi.fn(),
    postponeBudgetLine: vi.fn(),
    postponeTransaction: vi.fn(),
    toggleCheck: vi.fn().mockResolvedValue({ status: 'applied' }),
    toggleTransactionCheck: vi.fn().mockResolvedValue({ status: 'applied' }),
    checkAllAllocatedTransactions: vi
      .fn()
      .mockResolvedValue({ status: 'applied' }),
    createAllocatedTransaction: vi.fn().mockResolvedValue(undefined),
    updateTransaction: vi.fn().mockResolvedValue(undefined),
    createSavingsWithdrawal: vi.fn(),
    deleteSavingsWithdrawal: vi.fn(),
  };
}

interface MockDialogService {
  openTagHistory: ReturnType<typeof vi.fn>;
  openAddBudgetLineDialog: ReturnType<typeof vi.fn>;
  openEditBudgetLineDialog: ReturnType<typeof vi.fn>;
  openAllocatedTransactionsDialog: ReturnType<typeof vi.fn>;
  openCreateAllocatedTransactionDialog: ReturnType<typeof vi.fn>;
  openEditAllocatedTransactionDialog: ReturnType<typeof vi.fn>;
  openSavingsWithdrawalDialog: ReturnType<typeof vi.fn>;
  openSpreadExisting: ReturnType<typeof vi.fn>;
  runSpreadProcessing: ReturnType<typeof vi.fn>;
  confirmDelete: ReturnType<typeof vi.fn>;
  confirmCheckAllocatedTransactions: ReturnType<typeof vi.fn>;
  confirmPostpone: ReturnType<typeof vi.fn>;
  confirmUnrealizeWithdrawal: ReturnType<typeof vi.fn>;
}

function createMockDialogService(): MockDialogService {
  return {
    openTagHistory: vi.fn(),
    openAddBudgetLineDialog: vi.fn().mockResolvedValue(undefined),
    openEditBudgetLineDialog: vi.fn().mockResolvedValue(undefined),
    openAllocatedTransactionsDialog: vi.fn().mockResolvedValue(undefined),
    openCreateAllocatedTransactionDialog: vi.fn().mockResolvedValue(undefined),
    openEditAllocatedTransactionDialog: vi.fn().mockResolvedValue(undefined),
    openSavingsWithdrawalDialog: vi.fn().mockResolvedValue(undefined),
    openSpreadExisting: vi.fn().mockResolvedValue(undefined),
    // Pass-through: keeps the wrapped store spread mutation exercised in tests.
    runSpreadProcessing: vi.fn((run: () => Promise<unknown>) => run()),
    confirmDelete: vi.fn().mockResolvedValue(false),
    confirmCheckAllocatedTransactions: vi.fn().mockResolvedValue(false),
    confirmPostpone: vi.fn().mockResolvedValue(false),
    confirmUnrealizeWithdrawal: vi.fn().mockResolvedValue(false),
  };
}

function setupComponent(
  mockStore: MockStore,
  mockDialogService: MockDialogService,
  mockSnackBar: { open: ReturnType<typeof vi.fn> },
  mockTagStore: MockTagStore = createMockTagStore(),
  mockPostHog = createMockPostHogService(),
): ComponentFixture<BudgetItemsContainer> {
  TestBed.configureTestingModule({
    imports: [BudgetItemsContainer],
    providers: [
      { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
      { provide: StorageService, useValue: mockStorageService },
      { provide: BudgetDetailsDialogService, useValue: mockDialogService },
      { provide: BudgetDetailsStore, useValue: mockStore },
      { provide: MatSnackBar, useValue: mockSnackBar },
      {
        provide: UserSettingsStore,
        useValue: {
          currency: signal('CHF'),
          payDayOfMonth: signal(1),
        },
      },
      { provide: TagStore, useValue: mockTagStore },
      { provide: PostHogService, useValue: mockPostHog },
    ],
  });

  return TestBed.createComponent(BudgetItemsContainer);
}

describe('BudgetItemsContainer — separated account sections', () => {
  it('renders each section with its movements', () => {
    const mockStore = createMockStore();
    mockStore.separatedSections.set([
      {
        accountId: 'acc-1',
        accountName: 'Chantier Dupont',
        income: 0,
        expenses: 5000,
        budgetLines: [],
        transactions: [
          createMockTransaction({
            id: 'sep-tx-1',
            name: 'Menuisier',
            amount: 5000,
          }),
        ],
      },
    ]);
    const fixture = setupComponent(mockStore, createMockDialogService(), {
      open: vi.fn(),
    });

    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Chantier Dupont');
    expect(text).toContain('Menuisier');
  });

  it("names the debt a separated account's prévision repays, as the budget's own cards do", () => {
    const creditId = '22222222-2222-4222-8222-222222222222';
    const mockStore = createMockStore();
    mockStore.linkedAssets.set(
      new Map([[creditId, { name: 'Crédit auto', direction: 'owe' }]]),
    );
    mockStore.separatedSections.set([
      {
        accountId: 'acc-1',
        accountName: 'Compte joint',
        income: 0,
        expenses: 400,
        budgetLines: [
          createMockBudgetLine({
            id: 'sep-line-1',
            name: 'Leasing',
            amount: 400,
            kind: 'expense',
            assetId: creditId,
          }),
        ],
        transactions: [],
      },
    ]);
    const fixture = setupComponent(mockStore, createMockDialogService(), {
      open: vi.fn(),
    });

    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Leasing');
    expect(text).toContain('Crédit auto');
  });

  const chantier = (tagIds: string[]) => ({
    accountId: 'acc-1',
    accountName: 'Chantier Dupont',
    income: 0,
    expenses: 5000,
    budgetLines: [],
    transactions: [
      createMockTransaction({ id: 'sep-tx-1', name: 'Menuisier', tagIds }),
    ],
  });

  it('does not say « Aucune prévision trouvée » when the search only matches a section', () => {
    const mockStore = createMockStore();
    mockStore.searchText.set('Menuisier');
    mockStore.separatedSections.set([chantier([])]);
    const fixture = setupComponent(mockStore, createMockDialogService(), {
      open: vi.fn(),
    });

    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Menuisier');
    expect(text).not.toContain('Aucune prévision trouvée');
    expect(text).not.toContain('Pas encore de prévision');
  });

  it('does not offer a tag id that no longer has a name', () => {
    const mockStore = createMockStore();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      budgetLines: [],
      transactions: [],
      separatedAccounts: [chantier(['deleted-tag'])],
    });
    mockStore.ledger = computed(() => chantier(['deleted-tag']));
    const fixture = setupComponent(
      mockStore,
      createMockDialogService(),
      { open: vi.fn() },
      createMockTagStore([]),
    );

    expect(fixture.componentInstance.availableTags()).toEqual([]);
  });

  it('offers a tag used only on a separated movement, and hides the section a tag filter empties', () => {
    const tagId = privacyTestTag.id;
    const mockStore = createMockStore();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      budgetLines: [],
      transactions: [],
      separatedAccounts: [chantier([tagId])],
    });
    mockStore.ledger = computed(() => chantier([tagId]));
    mockStore.separatedSections.set([chantier([tagId])]);
    const fixture = setupComponent(
      mockStore,
      createMockDialogService(),
      { open: vi.fn() },
      createMockTagStore([
        {
          ...privacyTestTag,
          userId: 'user-1',
          createdAt: '2026-07-01T00:00:00.000Z',
          updatedAt: '2026-07-01T00:00:00.000Z',
        },
      ]),
    );
    fixture.detectChanges();

    expect(
      fixture.componentInstance.availableTags().map(({ id }) => id),
    ).toEqual([tagId]);

    fixture.componentInstance.selectedTagIds.set([tagId]);
    fixture.detectChanges();

    const matching: string = fixture.nativeElement.textContent;
    expect(matching).toContain('Menuisier');
    expect(matching).not.toContain('Pas encore de prévision');
    expect(matching).not.toContain('Aucune prévision trouvée');

    fixture.componentInstance.selectedTagIds.set(['other-tag']);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Chantier Dupont');
  });
});

describe('BudgetItemsContainer — deleting and postponing in a separated section', () => {
  const MENUISIER = '77777777-7777-4777-8777-777777777777';
  const CARRELEUR = '88888888-8888-4888-8888-888888888888';

  function setup() {
    const mockStore = createMockStore();
    // The ledger holds both sides; the budget side alone does not know the ids.
    mockStore.ledger = computed(() => ({
      budgetLines: [createMockBudgetLine({ id: CARRELEUR })],
      transactions: [createMockTransaction({ id: MENUISIER })],
    }));
    mockStore.budgetDetails.set({ budgetLines: [], transactions: [] });
    const dialog = createMockDialogService();
    dialog.confirmDelete.mockResolvedValue(true);
    dialog.confirmPostpone.mockResolvedValue(true);
    const fixture = setupComponent(mockStore, dialog, { open: vi.fn() });
    fixture.detectChanges();
    return { mockStore, component: fixture.componentInstance };
  }

  it('CA11: deletes a movement of a section like any other', async () => {
    const { mockStore, component } = setup();

    await component['handleDeleteItem'](MENUISIER);
    expect(mockStore.deleteTransaction).toHaveBeenCalledWith(MENUISIER);

    await component['handleDeleteItem'](CARRELEUR);
    expect(mockStore.deleteBudgetLine).toHaveBeenCalledWith(CARRELEUR);
  });

  it('CA11: postpones a movement of a section like any other', async () => {
    const { mockStore, component } = setup();

    await component['handlePostponeItem'](MENUISIER);
    expect(mockStore.postponeTransaction).toHaveBeenCalledWith(MENUISIER);

    await component['handlePostponeItem'](CARRELEUR);
    expect(mockStore.postponeBudgetLine).toHaveBeenCalledWith(CARRELEUR);
  });
});

describe('BudgetItemsContainer — contextual empty states', () => {
  let mockStore: MockStore;
  let fixture: ComponentFixture<BudgetItemsContainer>;

  beforeEach(() => {
    mockStore = createMockStore();
    fixture = setupComponent(mockStore, createMockDialogService(), {
      open: vi.fn(),
    });
  });

  it('shows contextual empty state when filter active and all items are checked', () => {
    mockStore.isShowingOnlyUnchecked.set(true);
    mockStore.totalItemsCount.set(3);
    mockStore.totalBudgetLinesCount.set(3);

    fixture.detectChanges();

    const nativeEl: HTMLElement = fixture.nativeElement;
    expect(nativeEl.textContent).toContain('Tout est pointé');
    expect(nativeEl.querySelector('[data-testid="add-first-line"]')).toBeNull();
  });

  it('does not say everything is checked while a separated section still lists a movement', () => {
    mockStore.isShowingOnlyUnchecked.set(true);
    mockStore.totalItemsCount.set(4);
    mockStore.totalBudgetLinesCount.set(3);
    mockStore.separatedSections.set([
      {
        accountId: 'acc-1',
        accountName: 'Chantier Dupont',
        income: 0,
        expenses: 5000,
        budgetLines: [],
        transactions: [
          createMockTransaction({ id: 'sep-tx-1', name: 'Menuisier' }),
        ],
      },
    ]);

    fixture.detectChanges();

    const text: string = fixture.nativeElement.textContent;
    expect(text).toContain('Menuisier');
    expect(text).not.toContain('Tout est pointé');
    expect(text).not.toContain('Pas encore de prévision');
  });

  it('does not show contextual filter empty state when budget has no envelopes', () => {
    mockStore.searchText.set('xyz');
    mockStore.isShowingOnlyUnchecked.set(true);

    fixture.detectChanges();

    const nativeEl: HTMLElement = fixture.nativeElement;
    expect(nativeEl.textContent).not.toContain('Tout est pointé');
  });

  it('counter uses totalBudgetLinesCount not filtered count', () => {
    mockStore.searchText.set('xyz');
    mockStore.totalBudgetLinesCount.set(5);
    mockStore.totalItemsCount.set(2);

    fixture.detectChanges();

    const nativeEl: HTMLElement = fixture.nativeElement;
    expect(nativeEl.textContent).toContain('5 prévisions ce mois');
  });

  it('does not show contextual filter empty state when only transactions exist (no budget lines)', () => {
    mockStore.searchText.set('xyz');
    mockStore.isShowingOnlyUnchecked.set(true);
    mockStore.totalItemsCount.set(3);
    mockStore.totalBudgetLinesCount.set(0);

    fixture.detectChanges();

    const nativeEl: HTMLElement = fixture.nativeElement;
    expect(nativeEl.textContent).not.toContain('Tout est pointé');
  });

  it('search empty state takes priority over filter empty state', () => {
    mockStore.searchText.set('xyz');
    mockStore.isShowingOnlyUnchecked.set(true);
    mockStore.totalItemsCount.set(3);
    mockStore.totalBudgetLinesCount.set(3);

    fixture.detectChanges();

    const nativeEl: HTMLElement = fixture.nativeElement;
    expect(nativeEl.textContent).toContain('Aucune prévision trouvée');
    expect(nativeEl.textContent).not.toContain('Tout est pointé');
  });
});

describe('BudgetItemsContainer — bank statement import flag (PUL-25)', () => {
  const importButton = (fixture: ComponentFixture<BudgetItemsContainer>) =>
    (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="import-statement-button"]',
    );

  it('hides the import while the flag is off', () => {
    const fixture = setupComponent(
      createMockStore(),
      createMockDialogService(),
      {
        open: vi.fn(),
      },
    );
    fixture.detectChanges();

    expect(importButton(fixture)).toBeNull();
  });

  it('offers the import once PostHog resolves the flag for the user', () => {
    const isResolved = signal(false);
    const postHog = createMockPostHogService();
    postHog.isFeatureEnabled.mockImplementation(
      (key: string) => key === FEATURE_FLAGS.TRANSACTION_IMPORT && isResolved(),
    );
    const fixture = setupComponent(
      createMockStore(),
      createMockDialogService(),
      { open: vi.fn() },
      createMockTagStore(),
      postHog,
    );
    fixture.detectChanges();
    expect(importButton(fixture)).toBeNull();

    isResolved.set(true);
    fixture.detectChanges();

    expect(importButton(fixture)).not.toBeNull();
  });
});

describe('BudgetItemsContainer — tag filter', () => {
  it('masks user-provided tag names from session replay', () => {
    TestBed.configureTestingModule({
      imports: [BudgetTagFilter],
    });
    const fixture = TestBed.createComponent(BudgetTagFilter);
    const inputNode = fixture.componentInstance.tags[SIGNAL];
    inputNode.applyValueToInputSignal(inputNode, [privacyTestTag]);

    fixture.detectChanges();

    const tagName: HTMLElement | null = fixture.nativeElement.querySelector(
      `[data-testid="tag-filter-${privacyTestTag.id}"] .ph-no-capture`,
    );
    expect(tagName?.textContent).toContain(privacyTestTag.name);
  });

  it('uses the dialog on mobile or with many tags and applies its selection', () => {
    const selectedTagId = '55555555-5555-4555-8555-555555555555';
    const dialog = {
      open: vi.fn().mockReturnValue({ afterClosed: () => of([selectedTagId]) }),
    };
    TestBed.configureTestingModule({
      imports: [BudgetTagFilter],
      providers: [{ provide: MatDialog, useValue: dialog }],
    });
    const fixture = TestBed.createComponent(BudgetTagFilter);
    fixture.componentRef.setInput('tags', [
      privacyTestTag,
      { id: selectedTagId, name: 'Alimentation' },
    ]);
    fixture.componentRef.setInput('isMobile', true);
    fixture.detectChanges();

    const trigger: HTMLButtonElement = fixture.nativeElement.querySelector(
      '[data-testid="tag-filter-dialog-trigger"]',
    );
    trigger.click();

    expect(dialog.open).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.selectedTagIds()).toEqual([selectedTagId]);
    expect(fixture.nativeElement.querySelector('mat-chip-listbox')).toBeNull();

    fixture.componentRef.setInput('isMobile', false);
    fixture.componentRef.setInput(
      'tags',
      Array.from({ length: 6 }, (_, index) => ({
        id: String(index),
        name: `Tag ${index + 1}`,
      })),
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector(
        '[data-testid="tag-filter-dialog-trigger"]',
      ),
    ).not.toBeNull();
  });

  it('keeps an envelope when its allocated transaction carries the selected tag', () => {
    const customTagId = '44444444-4444-4444-8444-444444444444';
    const budgetLine = createMockBudgetLine({
      id: 'rent-line',
      tagIds: [],
    });
    const allocatedTransaction = createMockTransaction({
      id: 'rent-payment',
      budgetLineId: budgetLine.id,
      tagIds: [customTagId],
    });
    const mockStore = createMockStore();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      budgetLines: [budgetLine],
      transactions: [allocatedTransaction],
    });
    mockStore.filteredBudgetLines.set([budgetLine]);
    mockStore.filteredTransactions.set([allocatedTransaction]);
    const fixture = setupComponent(mockStore, createMockDialogService(), {
      open: vi.fn(),
    });

    fixture.componentInstance.selectedTagIds.set([customTagId]);

    expect(
      fixture.componentInstance.budgetLineItems().map((item) => item.data.id),
    ).toEqual([budgetLine.id]);
  });
});

describe('BudgetItemsContainer — orchestration', () => {
  let mockStore: MockStore;
  let mockDialogService: MockDialogService;
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let fixture: ComponentFixture<BudgetItemsContainer>;
  let component: BudgetItemsContainer;

  beforeEach(() => {
    mockStore = createMockStore();
    mockDialogService = createMockDialogService();
    mockSnackBar = { open: vi.fn() };
    fixture = setupComponent(mockStore, mockDialogService, mockSnackBar);
    component = fixture.componentInstance;
  });

  it('does nothing when openAddBudgetLineDialog runs without a loaded budget', async () => {
    mockStore.budgetDetails.set(null);

    await component.openAddBudgetLineDialog();

    expect(mockDialogService.openAddBudgetLineDialog).not.toHaveBeenCalled();
    expect(mockStore.createBudgetLine).not.toHaveBeenCalled();
  });

  it('creates a budget line when add dialog returns a single value', async () => {
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    const newLine = { name: 'Loyer', amount: 100 };
    mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
      mode: 'single',
      value: newLine,
    });

    await component.openAddBudgetLineDialog();

    expect(mockDialogService.openAddBudgetLineDialog).toHaveBeenCalledWith({
      id: 'budget-1',
      month: 1,
      year: 2026,
    });
    expect(mockStore.createBudgetLine).toHaveBeenCalledWith(newLine);
  });

  it('says a new forecast was not added when it loses to another write', async () => {
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
      mode: 'single',
      value: { name: 'Loyer' },
    });
    mockStore.createBudgetLine.mockRejectedValue(LOST_TO_ANOTHER_WRITE);

    await component.openAddBudgetLineDialog();

    expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
      NOT_ADDED,
      'Fermer',
      { panelClass: ['pulpe-snackbar-error'] },
    );
  });

  it('fans out a spread when add dialog returns a spread value', async () => {
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    const spread = {
      name: 'Prime',
      kind: 'expense' as const,
      perMonthAmount: 100,
      months: [
        { year: 2026, month: 1 },
        { year: 2026, month: 2 },
      ],
    };
    mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
      mode: 'spread',
      value: spread,
    });
    mockStore.createBudgetLineSpread.mockResolvedValue({
      lines: [],
      createdBudgets: [],
      skippedMonths: [],
    });

    await component.openAddBudgetLineDialog();

    expect(mockStore.createBudgetLineSpread).toHaveBeenCalledWith(spread);
    expect(mockStore.createBudgetLine).not.toHaveBeenCalled();
    expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^Dépense lissée sur 0 mois/),
      'Fermer',
      {},
    );
  });

  it('opens the withdrawal on what was typed in the add dialog', async () => {
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    mockStore.savingsWithdrawalDeficit.set(80);
    const prefill = { amount: 50, source: 'Livret', inputCurrency: 'EUR' };
    mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
      mode: 'savingsWithdrawal',
      prefill,
    });

    await component.openAddBudgetLineDialog();

    expect(mockDialogService.openSavingsWithdrawalDialog).toHaveBeenCalledWith({
      budgetId: 'budget-1',
      budgetMonth: 1,
      budgetYear: 2026,
      deficitAmount: 80,
      prefill,
    });
    expect(mockStore.createSavingsWithdrawal).not.toHaveBeenCalled();
  });

  describe.each(['spread', 'savings withdrawal'] as const)(
    'a %s that fails',
    (kind) => {
      const request = { groupId: '11111111-1111-4111-8111-111111111111' };
      const act = vi.fn<() => void>();
      const send = async (failure: unknown) => {
        mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
        mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
          mode: 'spread',
          value: { ...request, mode: 'total', totalAmount: 600, months: [] },
        });
        mockDialogService.openSavingsWithdrawalDialog.mockResolvedValue(
          request,
        );
        const create =
          kind === 'spread'
            ? mockStore.createBudgetLineSpread
            : mockStore.createSavingsWithdrawal;
        create.mockRejectedValue(failure);
        const action$ = new Subject<void>();
        act.mockImplementation(() => action$.next());
        mockSnackBar.open.mockReturnValue({ onAction: () => action$ });
        await (kind === 'spread'
          ? component.openAddBudgetLineDialog()
          : component.openSavingsWithdrawal());
        return create;
      };

      it('sends the very same request again on « Réessayer »', async () => {
        const create = await send(new Error('offline'));

        expect(mockSnackBar.open).toHaveBeenLastCalledWith(
          expect.any(String),
          'Réessayer',
          { duration: 8000 },
        );
        act();

        expect(create).toHaveBeenCalledTimes(2);
        expect(create.mock.calls[1][0]).toBe(create.mock.calls[0][0]);
      });

      it('only closes when the server has already decided', async () => {
        const create = await send(REFUSAL);

        expect(mockSnackBar.open).toHaveBeenLastCalledWith(MOTIVE, 'Fermer', {
          duration: 8000,
        });
        act();

        expect(create).toHaveBeenCalledTimes(1);
      });
    },
  );

  it('can send a spread again after it lost to another write, which saved nothing', async () => {
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    mockDialogService.openAddBudgetLineDialog.mockResolvedValue({
      mode: 'spread',
      value: { mode: 'total', totalAmount: 600, months: [] },
    });
    mockStore.createBudgetLineSpread.mockRejectedValue(LOST_TO_ANOTHER_WRITE);
    const retry$ = new Subject<void>();
    mockSnackBar.open.mockReturnValue({ onAction: () => retry$ });

    await component.openAddBudgetLineDialog();
    expect(mockSnackBar.open).toHaveBeenLastCalledWith(NOT_ADDED, 'Réessayer', {
      duration: 8000,
    });
    retry$.next();

    expect(mockStore.createBudgetLineSpread).toHaveBeenCalledTimes(2);
  });

  it('shows the server motive when a postpone is refused', async () => {
    mockDialogService.confirmPostpone.mockResolvedValue(true);
    mockStore.nextMonthLabel.set('septembre 2026');
    mockStore.budgetDetails.set({
      budgetLines: [createMockBudgetLine({ id: 'line-1' })],
      transactions: [],
    });
    mockStore.postponeBudgetLine.mockRejectedValue(REFUSAL);

    await component['handlePostponeItem']('line-1');

    expect(mockSnackBar.open).toHaveBeenCalledWith(
      MOTIVE,
      expect.anything(),
      expect.objectContaining({ panelClass: expect.anything() }),
    );
  });

  it('confirms the move when a postpone goes through', async () => {
    mockDialogService.confirmPostpone.mockResolvedValue(true);
    mockStore.nextMonthLabel.set('septembre 2026');
    mockStore.budgetDetails.set({
      budgetLines: [createMockBudgetLine({ id: 'line-1' })],
      transactions: [],
    });

    await component['handlePostponeItem']('line-1');

    expect(mockSnackBar.open).toHaveBeenCalledWith(
      expect.stringContaining('septembre 2026'),
      expect.anything(),
      {},
    );
  });
});

describe('BudgetItemsContainer — what the table asks for', () => {
  const line = createMockBudgetLine({ id: 'line-1', templateLineId: 'model' });

  const setupTable = (answer: boolean) => {
    const mockStore = createMockStore();
    const mockDialogService = createMockDialogService();
    mockStore.budgetDetails.set({
      month: 1,
      year: 2026,
      budgetLines: [line],
      transactions: [],
    });
    mockStore.filteredBudgetLines.set([line]);
    const fixture = setupComponent(mockStore, mockDialogService, {
      open: vi.fn(),
    });
    const ask = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => of(answer) } as never);
    fixture.detectChanges();
    const table = fixture.debugElement.query(By.directive(BudgetTable));
    const [item] = fixture.componentInstance.budgetLineItems();
    return { mockStore, mockDialogService, ask, table, item };
  };

  it.each([true, false])(
    'resets a forecast only after « Réinitialiser » (answer: %s)',
    async (answer) => {
      const { mockStore, ask, table, item } = setupTable(answer);

      table.triggerEventHandler('resetFromTemplate', item);
      await vi.waitFor(() => expect(ask).toHaveBeenCalledOnce());
      await new Promise((resolve) => setTimeout(resolve));

      expect(mockStore.resetBudgetLineFromTemplate.mock.calls).toEqual(
        answer ? [['line-1']] : [],
      );
    },
  );

  it('edits a forecast in the same dialog as the cards', () => {
    const { mockDialogService, table, item } = setupTable(true);

    table.triggerEventHandler('edit', item);

    expect(
      mockDialogService.openEditBudgetLineDialog,
    ).toHaveBeenCalledExactlyOnceWith(line, { month: 1, year: 2026 });
  });

  it('lists a free movement, which has no envelope and so nothing left to spend', () => {
    const { mockStore, table } = setupTable(true);

    mockStore.filteredTransactions.set([
      createMockTransaction({ id: 'free', name: 'Boulangerie', amount: 12 }),
    ]);
    TestBed.tick();

    const row: HTMLElement = table.nativeElement.querySelector(
      '[data-testid="budget-line-Boulangerie"]',
    );
    expect(row.textContent).toContain('12 CHF');
    expect(row.querySelector('pulpe-remaining-cell')).toBeNull();
  });
});

describe('BudgetItemsContainer — a refused gesture speaks for itself', () => {
  const LINE_ID = '55555555-5555-4555-8555-555555555555';
  const TX_ID = '66666666-6666-4666-8666-666666666666';

  const CHECKED_AT = '2026-01-10T10:00:00.000Z';
  let mockStore: MockStore;
  let mockDialogService: MockDialogService;
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let component: BudgetItemsContainer;

  // Every gesture reworked in this phase: the mutation it drives, how the user
  // reaches it, and the confirmation it opens once the mutation goes through.
  const gestures: {
    name: string;
    mutation: () => ReturnType<typeof vi.fn>;
    arrange: () => void;
    act: () => Promise<void>;
    confirmation?: string;
    // The 3 checks answer with a CheckOutcome: a refusal is not an exception.
    isCheckOutcome?: boolean;
    /** Text shown whatever the server said. */
    fixedMotive?: string;
  }[] = [
    {
      name: 'deleting a transaction',
      mutation: () => mockStore.deleteTransaction,
      arrange: () => mockDialogService.confirmDelete.mockResolvedValue(true),
      act: () =>
        component['handleDeleteTransaction'](
          createMockTransaction({ id: TX_ID }),
        ),
      confirmation: 'Supprimé',
    },
    {
      name: 'resetting a forecast from the template',
      mutation: () => mockStore.resetBudgetLineFromTemplate,
      arrange: () => undefined,
      act: () =>
        component['resetFromTemplate'](
          createBudgetLineTableItem({
            budgetLine: createMockBudgetLine({ id: LINE_ID }),
            transactions: [],
          }),
        ),
      confirmation: 'Prévision réinitialisée depuis le modèle',
    },
    {
      name: 'deleting a forecast from the table',
      mutation: () => mockStore.deleteBudgetLine,
      arrange: () => {
        mockStore.budgetDetails.set({
          budgetLines: [createMockBudgetLine({ id: LINE_ID })],
          transactions: [],
        });
        mockDialogService.confirmDelete.mockResolvedValue(true);
      },
      act: () => component['handleDeleteItem'](LINE_ID),
      fixedMotive: 'Erreur lors de la suppression de la prévision',
    },
    {
      name: 'checking a transaction',
      mutation: () => mockStore.toggleTransactionCheck,
      arrange: () => undefined,
      act: () => component['handleToggleTransactionCheck'](TX_ID),
      isCheckOutcome: true,
    },
    {
      name: 'cascading the check to allocated transactions',
      mutation: () => mockStore.checkAllAllocatedTransactions,
      isCheckOutcome: true,
      arrange: () => {
        mockStore.budgetDetails.set({
          budgetLines: [createMockBudgetLine({ id: LINE_ID, checkedAt: null })],
          transactions: [
            createMockTransaction({
              id: TX_ID,
              budgetLineId: LINE_ID,
              checkedAt: null,
            }),
          ],
        });
        mockDialogService.confirmCheckAllocatedTransactions.mockResolvedValue(
          true,
        );
      },
      act: () => component['handleToggleCheck'](LINE_ID),
    },
  ];

  beforeEach(() => {
    mockStore = createMockStore();
    mockDialogService = createMockDialogService();
    mockSnackBar = { open: vi.fn() };
    component = setupComponent(
      mockStore,
      mockDialogService,
      mockSnackBar,
    ).componentInstance;
  });

  it.each([
    {
      left: 'one movement still to check',
      line: null,
      movement: null,
      asks: true,
    },
    {
      left: 'every movement checked',
      line: null,
      movement: CHECKED_AT,
      asks: false,
    },
    {
      left: 'the forecast being unchecked',
      line: CHECKED_AT,
      movement: null,
      asks: false,
    },
  ])(
    'asks about the movements: $asks, with $left',
    async ({ line, movement, asks }) => {
      mockStore.budgetDetails.set({
        budgetLines: [createMockBudgetLine({ id: LINE_ID, checkedAt: line })],
        transactions: [
          createMockTransaction({ budgetLineId: LINE_ID, checkedAt: movement }),
          createMockTransaction({ budgetLineId: 'other', checkedAt: null }),
        ],
      });

      await component['handleToggleCheck'](LINE_ID);

      expect(
        mockDialogService.confirmCheckAllocatedTransactions,
      ).toHaveBeenCalledTimes(asks ? 1 : 0);
      expect(mockStore.toggleCheck).toHaveBeenCalledWith(LINE_ID);
    },
  );

  it.each(gestures)(
    'reports the server motive and nothing else when $name is refused',
    async ({ mutation, arrange, act, isCheckOutcome, fixedMotive }) => {
      arrange();
      if (isCheckOutcome)
        mutation().mockResolvedValue({ status: 'failed', reason: MOTIVE });
      else mutation().mockRejectedValue(REFUSAL);

      await act();

      expect(mockSnackBar.open).toHaveBeenCalledTimes(1);
      expect(mockSnackBar.open).toHaveBeenCalledWith(
        fixedMotive ?? MOTIVE,
        'Fermer',
        expect.objectContaining({
          panelClass: ['pulpe-snackbar-error'],
        }),
      );
    },
  );

  it.each([
    ['a refusal', REFUSAL, MOTIVE],
    ['a lost race', LOST_TO_ANOTHER_WRITE, NOT_ADDED],
  ])(
    'announces %s when spreading an existing forecast',
    async (_, failure, reason) => {
      const line = createMockBudgetLine({ id: LINE_ID, amount: 600 });
      mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
      mockStore.filteredBudgetLines.set([line]);
      mockDialogService.openSpreadExisting.mockResolvedValue({
        periods: [{ year: 2026, month: 2 }],
      });
      mockStore.spreadExistingBudgetLine.mockRejectedValue(failure);

      await component['handleSpreadBudgetLine'](component.budgetLineItems()[0]);

      expect(mockSnackBar.open).toHaveBeenCalledWith(
        reason,
        'Fermer',
        expect.objectContaining({
          panelClass: ['pulpe-snackbar-error'],
        }),
      );
    },
  );

  it.each(gestures.filter((gesture) => gesture.confirmation))(
    'keeps the confirmation of $name when it goes through',
    async ({ arrange, act, confirmation }) => {
      arrange();

      await act();

      expect(mockSnackBar.open.mock.calls.at(-1)?.slice(0, 2)).toEqual([
        confirmation,
        'Fermer',
      ]);
    },
  );
});

// PUL-329 QA fix — editing a transaction no longer drives a toast off a
// direct store call: the dialog itself owns submission (see
// edit-transaction-dialog.spec.ts for the "stays open on refusal" proof).
// The container's own contract is narrower: hand the dialog a submit closure
// that reaches the right transaction, and toast success only once the dialog
// service call actually resolves with a value (i.e. the dialog closed).
describe('BudgetItemsContainer — editing a transaction (PUL-329)', () => {
  const TX_ID = '88888888-8888-4888-8888-888888888888';

  let mockStore: MockStore;
  let mockDialogService: MockDialogService;
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let component: BudgetItemsContainer;

  beforeEach(() => {
    mockStore = createMockStore();
    mockDialogService = createMockDialogService();
    mockSnackBar = { open: vi.fn() };
    mockStore.budgetDetails.set({ id: 'budget-1', month: 1, year: 2026 });
    component = setupComponent(
      mockStore,
      mockDialogService,
      mockSnackBar,
    ).componentInstance;
  });

  it('supplies a submit closure that routes straight to this transaction’s mutation', async () => {
    const transaction = createMockTransaction({ id: TX_ID });
    const update = { amount: 42 } as TransactionUpdate;
    mockDialogService.openEditAllocatedTransactionDialog.mockImplementation(
      async (
        _tx: unknown,
        _period: unknown,
        submit: (u: TransactionUpdate) => Promise<void>,
      ) => submit(update).then(() => update),
    );

    await component['handleEditAllocatedTransaction'](transaction);

    expect(mockStore.updateTransaction).toHaveBeenCalledWith(TX_ID, update);
  });

  it('toasts success only once the dialog actually closes', async () => {
    const transaction = createMockTransaction({ id: TX_ID });
    mockDialogService.openEditAllocatedTransactionDialog.mockResolvedValue({
      amount: 42,
    });

    await component['handleEditAllocatedTransaction'](transaction);

    expect(mockSnackBar.open).toHaveBeenCalledWith(
      'Modification enregistrée',
      'Fermer',
      {},
    );
  });

  it('shows no toast when the dialog stays open (a 422 refusal never resolves as a close)', async () => {
    const transaction = createMockTransaction({ id: TX_ID });
    const update = { amount: 42 } as TransactionUpdate;
    mockStore.updateTransaction.mockRejectedValue(REFUSAL);
    mockDialogService.openEditAllocatedTransactionDialog.mockImplementation(
      async (
        _tx: unknown,
        _period: unknown,
        submit: (u: TransactionUpdate) => Promise<void>,
      ) => {
        await expect(submit(update)).rejects.toBe(REFUSAL);
        // A refused mutation keeps the dialog open — it never resolves as a close.
        return undefined;
      },
    );

    await component['handleEditAllocatedTransaction'](transaction);

    expect(mockStore.updateTransaction).toHaveBeenCalledWith(TX_ID, update);
    expect(mockSnackBar.open).not.toHaveBeenCalled();
  });
});

// PUL-329 v2 — a forecast income carrying `sourceSavingsGoalId` is an ANNOUNCED
// withdrawal: nothing leaves the pot until a real income is allocated to it.
// Its « Pointé » toggle realizes it (ON creates the real income of the rest)
// and cancels it (OFF deletes that income after confirmation), never touching
// the line's own `checkedAt`.
describe('BudgetItemsContainer — pointing an announced withdrawal (PUL-329 v2)', () => {
  const LINE_ID = '99999999-9999-4999-8999-999999999999';
  const GOAL_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  let mockStore: MockStore;
  let mockDialogService: MockDialogService;
  let mockSnackBar: { open: ReturnType<typeof vi.fn> };
  let component: BudgetItemsContainer;

  const sourceLine = (overrides = {}) =>
    createMockBudgetLine({
      id: LINE_ID,
      budgetId: '11111111-1111-4111-8111-111111111111',
      name: 'Retrait vacances',
      kind: 'income',
      amount: 500,
      sourceSavingsGoalId: GOAL_ID,
      sourceSavingsGoalName: "Fonds d'urgence",
      ...overrides,
    });

  const setDetails = (
    transactions: Transaction[] = [],
    line: BudgetLine = sourceLine(),
  ) =>
    mockStore.budgetDetails.set({
      id: 'budget-1',
      month: 1,
      year: 2026,
      budgetLines: [line],
      transactions,
    });

  beforeEach(() => {
    mockStore = createMockStore();
    mockDialogService = createMockDialogService();
    mockSnackBar = { open: vi.fn() };
    setDetails();
    component = setupComponent(
      mockStore,
      mockDialogService,
      mockSnackBar,
    ).componentInstance;
  });

  it('should create a pointed real income for the rest when switched on', async () => {
    setDetails([createMockTransaction({ budgetLineId: LINE_ID, amount: 300 })]);

    await component['handleToggleCheck'](LINE_ID);

    expect(mockStore.toggleCheck).not.toHaveBeenCalled();
    expect(mockStore.createAllocatedTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        budgetLineId: LINE_ID,
        name: 'Retrait vacances',
        kind: 'income',
        amount: 200,
        checkedAt: expect.any(String),
      }),
    );
    expect(
      mockDialogService.openCreateAllocatedTransactionDialog,
    ).not.toHaveBeenCalled();
  });

  it('should fall back to the prefilled entry when the realization is refused', async () => {
    mockStore.createAllocatedTransaction.mockRejectedValue(REFUSAL);

    await component['handleToggleCheck'](LINE_ID);

    expect(mockSnackBar.open).toHaveBeenCalled();
    expect(
      mockDialogService.openCreateAllocatedTransactionDialog.mock.calls[0][3],
    ).toEqual({
      goalId: GOAL_ID,
      goalName: "Fonds d'urgence",
      remainingAmount: 500,
    });
  });

  it('should delete the single real income after confirmation when switched off', async () => {
    const realization = createMockTransaction({
      id: 'tx-realization',
      budgetLineId: LINE_ID,
      amount: 500,
    });
    setDetails([realization]);
    mockDialogService.confirmUnrealizeWithdrawal.mockResolvedValue(true);

    await component['handleToggleCheck'](LINE_ID);

    expect(mockDialogService.confirmUnrealizeWithdrawal).toHaveBeenCalledWith(
      expect.stringContaining('500'),
      "Fonds d'urgence",
    );
    expect(mockStore.deleteTransaction).toHaveBeenCalledWith('tx-realization');
    expect(mockStore.toggleCheck).not.toHaveBeenCalled();
  });

  it('should keep the real income when the cancellation is declined', async () => {
    setDetails([createMockTransaction({ budgetLineId: LINE_ID, amount: 500 })]);
    mockDialogService.confirmUnrealizeWithdrawal.mockResolvedValue(false);

    await component['handleToggleCheck'](LINE_ID);

    expect(mockStore.deleteTransaction).not.toHaveBeenCalled();
  });

  it('should let the user pick which income to cancel when several realize it', async () => {
    setDetails([
      createMockTransaction({ budgetLineId: LINE_ID, amount: 300 }),
      createMockTransaction({ budgetLineId: LINE_ID, amount: 200 }),
    ]);

    await component['handleToggleCheck'](LINE_ID);

    expect(
      mockDialogService.openAllocatedTransactionsDialog,
    ).toHaveBeenCalled();
    expect(mockDialogService.confirmUnrealizeWithdrawal).not.toHaveBeenCalled();
    expect(mockStore.deleteTransaction).not.toHaveBeenCalled();
  });

  it('should leave an orphan source on the ordinary toggle, like the backend does', async () => {
    setDetails([], sourceLine({ sourceSavingsGoalId: null, checkedAt: null }));
    mockStore.toggleCheck.mockResolvedValue({ status: 'succeeded' });

    await component['handleToggleCheck'](LINE_ID);

    expect(mockStore.toggleCheck).toHaveBeenCalledWith(LINE_ID);
    expect(mockStore.createAllocatedTransaction).not.toHaveBeenCalled();
  });

  it('should offer no realization context on an orphan source, only the ordinary form', async () => {
    const orphan = sourceLine({ sourceSavingsGoalId: null });
    setDetails([], orphan);

    await component['openCreateAllocatedTransactionDialog'](orphan);

    expect(
      mockDialogService.openCreateAllocatedTransactionDialog.mock.calls[0][3],
    ).toBeNull();
  });

  it('should supply a submit closure that routes straight to the create mutation', async () => {
    const created = { name: 'Apport cuisine', amount: 500 };
    mockDialogService.openCreateAllocatedTransactionDialog.mockImplementation(
      async (
        _line: unknown,
        _period: unknown,
        submit: (tx: unknown) => Promise<void>,
      ) => submit(created).then(() => created),
    );

    await component['openCreateAllocatedTransactionDialog'](sourceLine());

    expect(mockStore.createAllocatedTransaction).toHaveBeenCalledWith(created);
    expect(mockSnackBar.open).toHaveBeenCalledWith(
      'Enregistré',
      'Fermer',
      expect.objectContaining({ duration: 3000 }),
    );
  });

  it('should show no toast when a refusal keeps the dialog open', async () => {
    mockStore.createAllocatedTransaction.mockRejectedValue(REFUSAL);
    mockDialogService.openCreateAllocatedTransactionDialog.mockImplementation(
      async (
        _line: unknown,
        _period: unknown,
        submit: (tx: unknown) => Promise<void>,
      ) => {
        await expect(
          submit({ name: 'Apport cuisine', amount: 500 }),
        ).rejects.toBe(REFUSAL);
        // A refused mutation keeps the dialog open — it never resolves as a close.
        return undefined;
      },
    );

    await component['openCreateAllocatedTransactionDialog'](sourceLine());

    expect(mockStore.createAllocatedTransaction).toHaveBeenCalled();
    expect(mockSnackBar.open).not.toHaveBeenCalled();
  });
});

describe('BudgetItemsContainer — a skipped check stays silent', () => {
  it('opens no toast when the store reports the toggle as skipped', async () => {
    const lineId = '77777777-7777-4777-8777-777777777777';
    const mockStore = createMockStore();
    // checkedAt is set so the confirmation snackbar WOULD have a message to show
    // if the container mistakenly fell through past the `skipped` outcome.
    mockStore.budgetDetails.set({
      budgetLines: [
        createMockBudgetLine({
          id: lineId,
          checkedAt: '2024-01-01T00:00:00Z',
        }),
      ],
      transactions: [],
    });
    mockStore.toggleCheck.mockResolvedValue({ status: 'skipped' });
    const mockSnackBar = { open: vi.fn() };
    const component = setupComponent(
      mockStore,
      createMockDialogService(),
      mockSnackBar,
    ).componentInstance;

    await component['handleToggleCheck'](lineId);

    expect(mockSnackBar.open).not.toHaveBeenCalled();
  });
});

describe('BudgetItemsContainer — tag history', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const tags = [
    {
      id: '22222222-2222-4222-8222-222222222222',
      userId,
      name: 'Courses',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      userId,
      name: 'Maison',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    },
  ];

  it('keeps the action available without tagged items and passes the budget anchor', () => {
    const mockStore = createMockStore();
    const mockDialogService = createMockDialogService();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      month: 7,
      year: 2026,
      budgetLines: [],
      transactions: [],
    });
    mockStore.searchText.set('not-found');
    const fixture = setupComponent(
      mockStore,
      mockDialogService,
      { open: vi.fn() },
      createMockTagStore(tags),
    );
    fixture.detectChanges();

    const action: HTMLButtonElement | null =
      fixture.nativeElement.querySelector('[data-testid="tag-history-open"]');
    expect(action).not.toBeNull();
    action?.click();

    expect(mockDialogService.openTagHistory).toHaveBeenCalledWith({
      tags,
      selectedTagId: undefined,
      endMonth: 7,
      endYear: 2026,
      currency: 'CHF',
    });
  });

  it('preserves the single active tag filter as the dialog selection', () => {
    const mockStore = createMockStore();
    const mockDialogService = createMockDialogService();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      month: 6,
      year: 2026,
      budgetLines: [],
      transactions: [],
    });
    mockStore.searchText.set('not-found');
    const fixture = setupComponent(
      mockStore,
      mockDialogService,
      { open: vi.fn() },
      createMockTagStore(tags),
    );
    fixture.componentInstance.selectedTagIds.set([tags[1].id]);
    fixture.detectChanges();

    fixture.componentInstance['openTagHistoryDialog']();

    expect(mockDialogService.openTagHistory).toHaveBeenCalledWith(
      expect.objectContaining({ selectedTagId: tags[1].id }),
    );
  });

  it('preserves tag filters when reloading the same budget and clears them when navigating to another budget', () => {
    const mockStore = createMockStore();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      budgetLines: [],
      transactions: [],
    });
    mockStore.searchText.set('not-found');
    const fixture = setupComponent(
      mockStore,
      createMockDialogService(),
      { open: vi.fn() },
      createMockTagStore(tags),
    );
    TestBed.flushEffects();
    fixture.componentInstance.selectedTagIds.set([tags[0].id]);

    mockStore.budgetDetails.set(null);
    TestBed.flushEffects();
    mockStore.budgetDetails.set({
      id: 'budget-1',
      budgetLines: [],
      transactions: [],
    });
    TestBed.flushEffects();
    expect(fixture.componentInstance.selectedTagIds()).toEqual([tags[0].id]);

    mockStore.budgetDetails.set({
      id: 'budget-2',
      budgetLines: [],
      transactions: [],
    });
    TestBed.flushEffects();
    expect(fixture.componentInstance.selectedTagIds()).toEqual([]);
  });
});

describe('BudgetItemsContainer — PATCH transaction body contract', () => {
  const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
  const TRANSACTION_ID = '22222222-2222-4222-8222-222222222222';
  const BUDGET_LINE_ID = '33333333-3333-4333-8333-333333333333';

  let mockStore: MockStore;
  let mockDialogService: MockDialogService;
  let httpTesting: HttpTestingController;
  let fixture: ComponentFixture<BudgetItemsContainer>;
  let component: BudgetItemsContainer;

  beforeEach(() => {
    // Mock the store but route updateTransaction through the REAL
    // TransactionApi -> ApiClient chain to assert on the actual
    // PATCH body. Keeps the TestBed free of BudgetDetailsStore's transitive
    // deps (PostHog, AmountsVisibility, UserSettings).
    mockStore = createMockStore();
    mockDialogService = createMockDialogService();

    const envelopesStorageMock = {
      get: (key: string) =>
        key === STORAGE_KEYS.BUDGET_DESKTOP_VIEW ? 'envelopes' : null,
      set: () => undefined,
      remove: () => undefined,
    };

    TestBed.configureTestingModule({
      imports: [BudgetItemsContainer],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: StorageService, useValue: envelopesStorageMock },
        { provide: BudgetDetailsStore, useValue: mockStore },
        { provide: BudgetDetailsDialogService, useValue: mockDialogService },
        { provide: MatSnackBar, useValue: { open: vi.fn() } },
        {
          provide: UserSettingsStore,
          useValue: {
            currency: signal('CHF'),
            payDayOfMonth: signal(1),
          },
        },
        { provide: PostHogService, useValue: createMockPostHogService() },
        {
          provide: ApplicationConfiguration,
          useValue: { backendApiUrl: () => 'http://localhost:3000/api/v1' },
        },
        { provide: TagStore, useValue: createMockTagStore() },
      ],
    });

    httpTesting = TestBed.inject(HttpTestingController);

    const transactionApi = TestBed.inject(TransactionApi);
    mockStore.updateTransaction.mockImplementation(
      async (id: string, payload: TransactionUpdate): Promise<void> => {
        await firstValueFrom(transactionApi.update$(id, payload));
      },
    );

    fixture = TestBed.createComponent(BudgetItemsContainer);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpTesting.verify();
  });

  it('should send PATCH /transactions/:id without an id key in body and match transactionUpdateSchema', async () => {
    mockStore.budgetDetails.set({
      id: BUDGET_ID,
      month: 5,
      year: 2026,
    });
    const transaction = createMockTransaction({
      id: TRANSACTION_ID,
      budgetId: BUDGET_ID,
      budgetLineId: BUDGET_LINE_ID,
      name: 'Original',
      amount: 5,
      kind: 'expense',
      transactionDate: '2026-05-01T00:00:00.000Z',
    });
    const update: TransactionUpdate = {
      name: 'Updated name',
      amount: 42,
      kind: 'expense',
      transactionDate: '2026-05-06T00:00:00.000Z',
      tagIds: [],
    };
    // Simulates the real dialog: it calls the submit closure the container
    // handed it (3rd arg) and only "closes" (resolves) once that succeeds.
    mockDialogService.openEditAllocatedTransactionDialog.mockImplementation(
      async (
        _tx: unknown,
        _period: unknown,
        submit: (u: TransactionUpdate) => Promise<void>,
      ) => {
        await submit(update);
        return update;
      },
    );

    const editPromise =
      component['handleEditAllocatedTransaction'](transaction);

    for (let i = 0; i < 5; i++) {
      await Promise.resolve();
    }

    const req = httpTesting.expectOne(
      (request) =>
        request.method === 'PATCH' &&
        request.url.endsWith(`/transactions/${TRANSACTION_ID}`),
    );

    expect(req.request.body).not.toHaveProperty('id');
    expect(transactionUpdateSchema.safeParse(req.request.body).success).toBe(
      true,
    );
    expect(req.request.body).toEqual(update);

    req.flush({
      success: true,
      data: createMockTransaction({
        ...transaction,
        ...update,
        updatedAt: '2026-05-06T00:00:00.000Z',
      }),
    });

    await editPromise;
  });
});
