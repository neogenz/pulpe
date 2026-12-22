import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerLocaleData } from '@angular/common';
import localeDeCH from '@angular/common/locales/de-CH';
import { TestBed } from '@angular/core/testing';
import {
  provideZonelessChangeDetection,
  signal,
  computed,
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  type WritableSignal,
} from '@angular/core';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import type {
  SupportedCurrency,
  TemplateLine,
  TransactionKind,
} from 'pulpe-shared';
import { type BudgetTemplateDetailViewModel } from './services/template-details-store';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { BudgetTemplatesDialogService } from '../budget-templates-dialog.service';
import { TemplateDetailsStore } from './services/template-details-store';
import { TemplateLineStore } from './services/template-line-store';
import { Logger } from '@core/logging/logger';
import { PulpeTitleStrategy } from '@core/routing/title-strategy';
import { BudgetApi } from '@core/budget/budget-api';
import { TransactionLabelPipe } from '@ui/transaction-display';
import { UserSettingsStore } from '@core/user-settings';
import { BaseLoading } from '@ui/loading';
import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import { FinancialPills } from '@ui/financial-pills/financial-pills';
import { TemplateLinesGrid } from './components/template-lines-grid';
import { EditTemplateLineDialog } from './components/edit-template-line-dialog';
import {
  createMockBudgetTemplate,
  createMockTemplateLine,
} from '@app/testing/mock-factories';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

registerLocaleData(localeDeCH, 'de-CH');

@Component({
  selector: 'pulpe-template-lines-grid',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubTemplateLinesGrid {
  readonly lines = input.required<readonly TemplateLine[]>();
  readonly separatedAccounts = input<unknown[]>([]);
  readonly currency = input<SupportedCurrency>('CHF');
  readonly savingsGoalNameById = input<ReadonlyMap<string, string>>(new Map());
  readonly edit = output<TemplateLine>();
  readonly delete = output<string>();
  readonly add = output<void>();
}

@Component({
  selector: 'pulpe-base-loading',
  template: '<div [attr.data-testid]="testId()"></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubBaseLoading {
  readonly message = input.required<string>();
  readonly size = input<string>('medium');
  readonly fullHeight = input(false);
  readonly testId = input<string>('loading-container');
}

@Component({
  selector: 'pulpe-financial-pills',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubFinancialPills {
  readonly totals = input.required<{
    income: number;
    expenses: number;
    savings: number;
  }>();
  readonly currency = input<string>('CHF');
  readonly locale = input<string>('de-CH');
}

// --- Shared mock data ---

const mockTemplate = createMockBudgetTemplate({
  id: 'template-123',
  name: 'Mon Modèle',
});

const mockLines: TemplateLine[] = [
  createMockTemplateLine({
    id: 'line-1',
    name: 'Salaire',
    amount: 5000,
    kind: 'income',
    createdAt: '2024-01-01T00:00:00Z',
  }),
  createMockTemplateLine({
    id: 'line-2',
    name: 'Loyer',
    amount: 1200,
    kind: 'expense',
    createdAt: '2024-01-02T00:00:00Z',
  }),
  createMockTemplateLine({
    id: 'line-3',
    name: 'Épargne',
    amount: 800,
    kind: 'saving',
    createdAt: '2024-01-03T00:00:00Z',
  }),
];

const mockTemplateDetails: BudgetTemplateDetailViewModel = {
  template: mockTemplate,
  transactions: mockLines,
};

// --- Shared mutable mock TemplateDetailsStore ---

const storeTemplateDetails: WritableSignal<BudgetTemplateDetailViewModel | null> =
  signal(mockTemplateDetails);
const storeIsLoading = signal(false);
const storeError: WritableSignal<unknown> = signal(null);
const storeSavingsGoalNameById = signal<ReadonlyMap<string, string>>(new Map());

const storeTemplateLines = computed(
  () => storeTemplateDetails()?.transactions ?? [],
);
const storeSeparatedLines = signal<TemplateLine[]>([]);

const storeTotals = computed(() =>
  storeTemplateLines().reduce(
    (acc, line: TemplateLine) => {
      if (line.kind === 'income') acc.income += line.amount;
      else if (line.kind === 'expense') acc.expense += line.amount;
      else if (line.kind === 'saving') acc.savings += line.amount;
      return acc;
    },
    { income: 0, expense: 0, savings: 0 },
  ),
);

const storeNetBalance = computed(() => {
  const t = storeTotals();
  return t.income - t.expense - t.savings;
});

const mockStore = {
  templateDetails: storeTemplateDetails,
  isLoading: storeIsLoading,
  error: storeError,
  hasValue: computed(() => !!storeTemplateDetails()),
  template: computed(() => storeTemplateDetails()?.template ?? null),
  templateLines: storeTemplateLines,
  separatedAccounts: signal([]),
  allLines: computed(() => [...storeTemplateLines(), ...storeSeparatedLines()]),
  savingsGoalNameById: storeSavingsGoalNameById,
  totals: storeTotals,
  netBalance: storeNetBalance,
  initializeTemplateId: vi.fn(),
  reloadTemplateDetails: vi.fn(),
  checkUsage: vi.fn(),
  rawDetails: computed(() => storeTemplateDetails()),
  setDetails: vi.fn(),
};

const mockTemplateLineStore = {
  createLine: vi
    .fn<
      (
        templateId: string,
        input: unknown,
        propagate: boolean,
      ) => Promise<unknown>
    >()
    .mockResolvedValue({ data: { propagation: null } }),
  updateLine: vi
    .fn<
      (
        templateId: string,
        lineId: string,
        input: unknown,
        propagate: boolean,
      ) => Promise<unknown>
    >()
    .mockResolvedValue({ data: { propagation: null } }),
  deleteLine: vi
    .fn<
      (
        templateId: string,
        lineId: string,
        propagate: boolean,
      ) => Promise<unknown>
    >()
    .mockResolvedValue({ data: { propagation: null } }),
  isLoading: signal(false),
};

const mockDialog = { open: vi.fn() };
const mockBudgetTemplatesStore = {
  checkUsage: vi
    .fn<
      (templateId: string) => Promise<{
        isUsed: boolean;
        budgetCount: number;
        budgets: {
          id: string;
          month: number;
          year: number;
          description: string;
        }[];
      }>
    >()
    .mockResolvedValue({ isUsed: false, budgetCount: 0, budgets: [] }),
  deleteTemplate: vi
    .fn<(templateId: string) => Promise<void>>()
    .mockResolvedValue(undefined),
  deleteTemplateError: vi.fn().mockReturnValue(null),
};
const mockDialogService = {
  openDeleteConfirmation: vi.fn<(name: string) => Promise<boolean>>(),
  openUsageDialog:
    vi.fn<(id: string, name: string, b: unknown) => Promise<void>>(),
  openPropagationDialog: vi
    .fn<(name: string) => Promise<'propagate' | 'template-only' | null>>()
    .mockResolvedValue('template-only'),
  notifyTemplateDeleted: vi.fn(),
  notifyTemplateDeleteError: vi.fn(),
  notifyVerificationError: vi.fn(),
  notifyMutationError: vi.fn(),
  notifyMutationSuccess: vi.fn(),
};
const mockTitleStrategy = { setTitle: vi.fn() };
const mockLogger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};
const mockBudgetApi = { cache: { invalidate: vi.fn() } };
const mockRoute = {
  snapshot: {
    paramMap: {
      get: vi.fn((key: string) =>
        key === 'templateId' ? 'template-123' : null,
      ),
    },
  },
};

describe('TemplateDetail', () => {
  async function createFixture(currency: SupportedCurrency = 'CHF') {
    const TemplateDetail = (await import('./template-detail')).default;

    TestBed.configureTestingModule({
      imports: [TemplateDetail, NoopAnimationsModule],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        provideRouter([]),
        TransactionLabelPipe,
        { provide: ActivatedRoute, useValue: mockRoute },
        { provide: TemplateDetailsStore, useValue: mockStore },
        { provide: TemplateLineStore, useValue: mockTemplateLineStore },
        { provide: MatDialog, useValue: mockDialog },
        { provide: BudgetTemplatesStore, useValue: mockBudgetTemplatesStore },
        {
          provide: BudgetTemplatesDialogService,
          useValue: mockDialogService,
        },
        { provide: PulpeTitleStrategy, useValue: mockTitleStrategy },
        { provide: Logger, useValue: mockLogger },
        { provide: BudgetApi, useValue: mockBudgetApi },
        {
          provide: UserSettingsStore,
          useValue: { currency: signal(currency) },
        },
      ],
    })
      .overrideComponent(TemplateDetail, {
        remove: { imports: [TemplateLinesGrid, BaseLoading, FinancialPills] },
      })
      .overrideComponent(TemplateDetail, {
        add: {
          imports: [StubTemplateLinesGrid, StubBaseLoading, StubFinancialPills],
          providers: [
            { provide: TemplateDetailsStore, useValue: mockStore },
            { provide: TemplateLineStore, useValue: mockTemplateLineStore },
            {
              provide: BudgetTemplatesDialogService,
              useValue: mockDialogService,
            },
          ],
        },
      });

    const fixture = TestBed.createComponent(TemplateDetail);
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    storeTemplateDetails.set(mockTemplateDetails);
    storeSeparatedLines.set([]);
    storeIsLoading.set(false);
    storeError.set(null);
    storeSavingsGoalNameById.set(new Map());
    mockBudgetTemplatesStore.checkUsage.mockResolvedValue({
      isUsed: false,
      budgetCount: 0,
      budgets: [],
    });
    mockBudgetTemplatesStore.deleteTemplate.mockResolvedValue(undefined);
    mockBudgetTemplatesStore.deleteTemplateError.mockReturnValue(null);
    mockDialogService.openDeleteConfirmation.mockResolvedValue(false);
    mockDialogService.openUsageDialog.mockResolvedValue(undefined);
    mockDialogService.openPropagationDialog.mockResolvedValue('template-only');
    mockTemplateLineStore.createLine.mockResolvedValue({
      data: { propagation: null },
    });
    mockTemplateLineStore.updateLine.mockResolvedValue({
      data: { propagation: null },
    });
    mockTemplateLineStore.deleteLine.mockResolvedValue({
      data: { propagation: null },
    });
    mockRoute.snapshot.paramMap.get.mockImplementation((key: string) =>
      key === 'templateId' ? 'template-123' : null,
    );
    mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });
  });

  describe('Initialization', () => {
    it('should call initializeTemplateId with route param on ngOnInit', async () => {
      const fixture = await createFixture();
      mockStore.initializeTemplateId.mockClear();

      fixture.componentInstance.ngOnInit();

      expect(mockStore.initializeTemplateId).toHaveBeenCalledWith(
        'template-123',
      );
    });

    it('should not call initializeTemplateId when templateId is null', async () => {
      mockRoute.snapshot.paramMap.get.mockReturnValue(null);
      const fixture = await createFixture();
      mockStore.initializeTemplateId.mockClear();

      fixture.componentInstance.ngOnInit();

      expect(mockStore.initializeTemplateId).not.toHaveBeenCalled();
    });
  });

  describe('Store computed state', () => {
    it('should compute totals from template lines grouped by kind', async () => {
      await createFixture();

      expect(mockStore.totals()).toEqual({
        income: 5000,
        expense: 1200,
        savings: 800,
      });
    });

    it('should compute net balance as income minus expense minus savings', async () => {
      await createFixture();

      expect(mockStore.netBalance()).toBe(3000);
    });

    it('should return zero totals when template lines are empty', async () => {
      storeTemplateDetails.set({ template: mockTemplate, transactions: [] });
      await createFixture();

      expect(mockStore.totals()).toEqual({
        income: 0,
        expense: 0,
        savings: 0,
      });
      expect(mockStore.netBalance()).toBe(0);
    });
  });

  describe('Rendering', () => {
    it('should display template name in page title', async () => {
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      expect(
        el.querySelector('[data-testid="page-title"]')?.textContent?.trim(),
      ).toContain('Mon Modèle');
    });

    it('should show loading state when store is loading', async () => {
      storeIsLoading.set(true);
      storeTemplateDetails.set(null);
      const fixture = await createFixture();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelector('pulpe-base-loading')).toBeTruthy();
      expect(el.querySelector('[data-testid="page-title"]')).toBeFalsy();
    });

    it('should show error state when store has error', async () => {
      storeError.set(new Error('fail'));
      storeTemplateDetails.set(null);
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      expect(el.querySelector('[role="alert"]')).toBeTruthy();
      expect(
        el.querySelector('[data-testid="template-details-error"]'),
      ).toBeTruthy();
    });

    it('should keep delete in the actions menu when data is loaded', async () => {
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      expect(
        el.querySelector('[data-testid="template-detail-actions-button"]'),
      ).toBeTruthy();
      expect(
        el.querySelector('[data-testid="delete-template-detail-button"]'),
      ).toBeNull();
    });

    it('should render the template-lines-grid', async () => {
      const fixture = await createFixture();
      const gridDebugEl = fixture.debugElement.query(
        By.directive(StubTemplateLinesGrid),
      );

      expect(gridDebugEl).toBeTruthy();
    });

    // Le libellé visible est aussi le nom accessible depuis que le bouton est
    // étendu : le perdre rendrait le bouton muet sans rien casser d'autre.
    it('should render the FAB button naming what it adds', async () => {
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      const fab = el.querySelector('[data-testid="add-template-line-fab"]');
      expect(fab?.textContent).toContain('Ajouter une prévision');
    });

    it('should hide the FAB when the template has no line', async () => {
      storeTemplateDetails.set({ template: mockTemplate, transactions: [] });
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      expect(
        el.querySelector('[data-testid="add-template-line-fab"]'),
      ).toBeNull();
    });

    it('should keep the FAB when every line sits on a separated account', async () => {
      storeTemplateDetails.set({ template: mockTemplate, transactions: [] });
      storeSeparatedLines.set([mockLines[0]]);
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      expect(
        el.querySelector('[data-testid="add-template-line-fab"]'),
      ).not.toBeNull();
    });
  });

  describe('Hero hybride', () => {
    it('should apply primary-container background when net balance is positive', async () => {
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: mockLines,
      });
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      const hero = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      )?.parentElement;
      expect(hero?.classList.contains('bg-primary-container')).toBe(true);
      expect(hero?.classList.contains('bg-error-container')).toBe(false);
    });

    it('should render comfortable subtitle when net balance is positive', async () => {
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: mockLines,
      });
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      const subtitle = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      );
      expect(subtitle?.textContent).toContain('marge');
    });

    it('should display the EUR symbol in the comfortable subtitle, never the raw ISO code', async () => {
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: mockLines,
      });
      const fixture = await createFixture('EUR');
      const el = fixture.nativeElement as HTMLElement;

      const subtitle = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      );
      expect(subtitle?.textContent).toContain('€');
      expect(subtitle?.textContent).not.toContain('EUR');
    });

    it('should apply error-container background when net balance is negative', async () => {
      const deficitLines: TemplateLine[] = [
        createMockTemplateLine({
          id: 'd1',
          name: 'Revenu',
          amount: 100,
          kind: 'income',
        }),
        createMockTemplateLine({
          id: 'd2',
          name: 'Grosse dépense',
          amount: 500,
          kind: 'expense',
        }),
      ];
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: deficitLines,
      });
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      const hero = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      )?.parentElement;
      expect(hero?.classList.contains('bg-error-container')).toBe(true);
      expect(hero?.classList.contains('bg-primary-container')).toBe(false);
    });

    it('should render deficit subtitle when net balance is negative', async () => {
      const deficitLines: TemplateLine[] = [
        createMockTemplateLine({
          id: 'd1',
          name: 'Revenu',
          amount: 100,
          kind: 'income',
        }),
        createMockTemplateLine({
          id: 'd2',
          name: 'Grosse dépense',
          amount: 500,
          kind: 'expense',
        }),
      ];
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: deficitLines,
      });
      const fixture = await createFixture();
      const el = fixture.nativeElement as HTMLElement;

      const subtitle = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      );
      expect(subtitle?.textContent).toContain('serré');
    });

    it('should display the EUR symbol in the deficit subtitle, never the raw ISO code', async () => {
      const deficitLines: TemplateLine[] = [
        createMockTemplateLine({
          id: 'd1',
          name: 'Revenu',
          amount: 100,
          kind: 'income',
        }),
        createMockTemplateLine({
          id: 'd2',
          name: 'Grosse dépense',
          amount: 500,
          kind: 'expense',
        }),
      ];
      storeTemplateDetails.set({
        template: mockTemplate,
        transactions: deficitLines,
      });
      const fixture = await createFixture('EUR');
      const el = fixture.nativeElement as HTMLElement;

      const subtitle = el.querySelector(
        '[data-testid="template-hero-subtitle"]',
      );
      expect(subtitle?.textContent).toContain('€');
      expect(subtitle?.textContent).not.toContain('EUR');
    });
  });

  describe('Navigation', () => {
    it('should navigate to budget templates list on navigateBack', async () => {
      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      vi.spyOn(router, 'navigate').mockResolvedValue(true);

      fixture.componentInstance.navigateBack();

      expect(router.navigate).toHaveBeenCalledWith(['/', 'budget-templates']);
    });
  });

  describe('handleAddLine', () => {
    it('should do nothing when templateId is null', async () => {
      mockRoute.snapshot.paramMap.get.mockReturnValue(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleAddLine();

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.createLine).not.toHaveBeenCalled();
    });

    it('should do nothing when template is null', async () => {
      storeTemplateDetails.set(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleAddLine();

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.createLine).not.toHaveBeenCalled();
    });

    it('should open EditTemplateLineDialog without a line (create mode)', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleAddLine();

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(EditTemplateLineDialog);
      expect(config.data.line).toBeUndefined();
      expect(config.data.templateName).toBe('Mon Modèle');
    });

    it('should call createLine when dialog returns a result', async () => {
      const dialogResult = {
        name: 'New line',
        amount: 100,
        kind: 'expense' as TransactionKind,
      };
      mockDialog.open.mockReturnValue({ afterClosed: () => of(dialogResult) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleAddLine();

      expect(mockTemplateLineStore.createLine).toHaveBeenCalledWith(
        'template-123',
        dialogResult,
        false,
      );
    });

    it('should not call createLine when dialog is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleAddLine();

      expect(mockTemplateLineStore.createLine).not.toHaveBeenCalled();
    });
  });

  describe('handleEditLine', () => {
    it('should do nothing when templateId is null', async () => {
      mockRoute.snapshot.paramMap.get.mockReturnValue(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.updateLine).not.toHaveBeenCalled();
    });

    it('should do nothing when template is null', async () => {
      storeTemplateDetails.set(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.updateLine).not.toHaveBeenCalled();
    });

    it('should open EditTemplateLineDialog with the existing line (edit mode)', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(EditTemplateLineDialog);
      expect(config.data.line).toEqual(mockLines[0]);
      expect(config.data.templateName).toBe('Mon Modèle');
    });

    it('should call updateLine with the line id when dialog returns a result', async () => {
      const dialogResult = {
        name: 'Updated',
        amount: 999,
        kind: 'income' as TransactionKind,
      };
      mockDialog.open.mockReturnValue({ afterClosed: () => of(dialogResult) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockTemplateLineStore.updateLine).toHaveBeenCalledWith(
        'template-123',
        'line-1',
        dialogResult,
        false,
      );
    });

    it('should not call updateLine when dialog is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockTemplateLineStore.updateLine).not.toHaveBeenCalled();
    });
  });

  describe('handleDeleteLine', () => {
    it('should do nothing when templateId is null', async () => {
      mockRoute.snapshot.paramMap.get.mockReturnValue(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.deleteLine).not.toHaveBeenCalled();
    });

    it('should do nothing when the line is not found', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleDeleteLine('unknown-id');

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockTemplateLineStore.deleteLine).not.toHaveBeenCalled();
    });

    it('should open ConfirmationDialog with warn color', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(ConfirmationDialog);
      expect(config.data.title).toBe('Supprimer cette prévision ?');
      expect(config.data.message).toBe(
        'Cette prévision sera retirée du modèle — continuer ?',
      );
      expect(config.data.confirmColor).toBe('warn');
    });

    it('should call deleteLine when confirmation is accepted', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockTemplateLineStore.deleteLine).toHaveBeenCalledWith(
        'template-123',
        'line-1',
        false,
      );
    });

    it('should not call deleteLine when confirmation is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(false) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockTemplateLineStore.deleteLine).not.toHaveBeenCalled();
    });
  });

  describe('deleteTemplate', () => {
    it('should do nothing when template is null', async () => {
      storeTemplateDetails.set(null);
      const fixture = await createFixture();

      await fixture.componentInstance.deleteTemplate();

      expect(mockBudgetTemplatesStore.checkUsage).not.toHaveBeenCalled();
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
    });

    it('should open the usage dialog and abort when the template is used', async () => {
      const budgets = [
        { id: 'b-1', month: 4, year: 2026, description: 'April' },
      ];
      mockBudgetTemplatesStore.checkUsage.mockResolvedValue({
        isUsed: true,
        budgetCount: 1,
        budgets,
      });

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockDialogService.openUsageDialog).toHaveBeenCalledWith(
        'template-123',
        'Mon Modèle',
        budgets,
      );
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should delete the template, show success snackbar and navigate back when confirmed', async () => {
      mockDialogService.openDeleteConfirmation.mockResolvedValue(true);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockBudgetTemplatesStore.deleteTemplate).toHaveBeenCalledWith(
        'template-123',
      );
      expect(mockDialogService.notifyTemplateDeleted).toHaveBeenCalledOnce();
      expect(navigateSpy).toHaveBeenCalledWith(['/', 'budget-templates']);
    });

    it('should not delete nor navigate when the user cancels the confirmation dialog', async () => {
      mockDialogService.openDeleteConfirmation.mockResolvedValue(false);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should show the error snackbar and log when the delete mutation fails', async () => {
      mockDialogService.openDeleteConfirmation.mockResolvedValue(true);
      const deleteError = new Error('boom');
      mockBudgetTemplatesStore.deleteTemplateError.mockReturnValue(deleteError);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(
        mockDialogService.notifyTemplateDeleteError,
      ).toHaveBeenCalledOnce();
      expect(mockDialogService.notifyVerificationError).not.toHaveBeenCalled();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to delete template',
        deleteError,
      );
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should show the verification error snackbar and log when checkUsage throws', async () => {
      const usageError = new Error('network');
      mockBudgetTemplatesStore.checkUsage.mockRejectedValue(usageError);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockDialogService.notifyVerificationError).toHaveBeenCalledOnce();
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to check template usage',
        usageError,
      );
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });
});
