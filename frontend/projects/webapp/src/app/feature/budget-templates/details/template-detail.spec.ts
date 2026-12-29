import { describe, it, expect, vi, beforeEach } from 'vitest';
import { registerLocaleData } from '@angular/common';
import localeDeCH from '@angular/common/locales/de-CH';
import { TestBed } from '@angular/core/testing';
import {
  ANIMATION_MODULE_TYPE,
  signal,
  computed,
  Component,
  input,
  output,
  type WritableSignal,
} from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import type {
  SupportedCurrency,
  TemplateLine,
  TransactionKind,
} from 'pulpe-shared';
import { type BudgetTemplateDetailViewModel } from './services/template-details-store';
import { BudgetTemplatesStore } from '../services/budget-templates-store';
import { TemplateUsageDialog } from '../components/dialogs/template-usage-dialog';
import { TemplateDetailsStore } from './services/template-details-store';
import { Logger } from '@core/logging/logger';
import { PulpeTitleStrategy } from '@core/routing/title-strategy';
import { TransactionLabelPipe } from '@ui/transaction-display';
import { UserSettingsStore } from '@core/user-settings';
import { BaseLoading } from '@ui/loading';
import { ConfirmationDialog } from '@ui/dialogs/confirmation-dialog';
import { FinancialPills } from '@ui/financial-pills/financial-pills';
import { TemplateLinesGrid } from './components/template-lines-grid';
import { EditTemplateLineDialog } from './components/edit-template-line-dialog';
import { TemplatePropagationDialog } from './components/template-propagation-dialog';
import {
  createMockBudgetTemplate,
  createMockTemplateLine,
} from '@app/testing/mock-factories';

registerLocaleData(localeDeCH, 'de-CH');

@Component({
  selector: 'pulpe-template-lines-grid',
  template: '',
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
  createLine: vi.fn<TemplateDetailsStore['createLine']>(),
  updateLine: vi.fn<TemplateDetailsStore['updateLine']>(),
  deleteLine: vi.fn<TemplateDetailsStore['deleteLine']>(),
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
};
const mockSnackBar = { open: vi.fn() };
const mockTitleStrategy = { setTitle: vi.fn() };
const mockLogger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};
describe('TemplateDetail', () => {
  async function createFixture(currency: SupportedCurrency = 'CHF') {
    const TemplateDetail = (await import('./template-detail')).default;

    TestBed.configureTestingModule({
      imports: [TemplateDetail],
      providers: [
        { provide: ANIMATION_MODULE_TYPE, useValue: 'NoopAnimations' },
        provideRouter([]),
        TransactionLabelPipe,
        { provide: TemplateDetailsStore, useValue: mockStore },
        { provide: MatDialog, useValue: mockDialog },
        { provide: BudgetTemplatesStore, useValue: mockBudgetTemplatesStore },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: PulpeTitleStrategy, useValue: mockTitleStrategy },
        { provide: Logger, useValue: mockLogger },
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
          providers: [{ provide: TemplateDetailsStore, useValue: mockStore }],
        },
      });

    const fixture = TestBed.createComponent(TemplateDetail);
    fixture.componentRef.setInput('templateId', 'template-123');
    fixture.detectChanges();
    return fixture;
  }

  /** Answers of the dialogs, in the order the page opens them. */
  function answer(...results: unknown[]) {
    for (const result of results) {
      mockDialog.open.mockReturnValueOnce({ afterClosed: () => of(result) });
    }
  }

  function templateIsUsed() {
    const budgets = [{ id: 'b-1', month: 4, year: 2026, description: 'April' }];
    mockBudgetTemplatesStore.checkUsage.mockResolvedValue({
      isUsed: true,
      budgetCount: 1,
      budgets,
    });
    return budgets;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockDialog.open.mockReset();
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
    mockStore.createLine.mockResolvedValue(null);
    mockStore.updateLine.mockResolvedValue(null);
    mockStore.deleteLine.mockResolvedValue(null);
    mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });
  });

  it('should load the template of the route', async () => {
    await createFixture();

    expect(mockStore.initializeTemplateId).toHaveBeenCalledWith('template-123');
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
    it('should do nothing when template is null', async () => {
      storeTemplateDetails.set(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleAddLine();

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockStore.createLine).not.toHaveBeenCalled();
    });

    it('should open EditTemplateLineDialog without a line (create mode)', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleAddLine();

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(EditTemplateLineDialog);
      expect(config.data.line).toBeUndefined();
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

      expect(mockStore.createLine).toHaveBeenCalledWith(dialogResult, false);
    });

    it('should not call createLine when dialog is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleAddLine();

      expect(mockStore.createLine).not.toHaveBeenCalled();
    });
  });

  describe('handleEditLine', () => {
    it('should do nothing when template is null', async () => {
      storeTemplateDetails.set(null);
      const fixture = await createFixture();

      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockStore.updateLine).not.toHaveBeenCalled();
    });

    it('should open EditTemplateLineDialog with the existing line (edit mode)', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(EditTemplateLineDialog);
      expect(config.data.line).toEqual(mockLines[0]);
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

      expect(mockStore.updateLine).toHaveBeenCalledWith(
        'line-1',
        dialogResult,
        false,
      );
    });

    it('should not call updateLine when dialog is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(null) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleEditLine(mockLines[0]);

      expect(mockStore.updateLine).not.toHaveBeenCalled();
    });
  });

  describe('handleDeleteLine', () => {
    it('should do nothing when the line is not found', async () => {
      const fixture = await createFixture();

      await fixture.componentInstance.handleDeleteLine('unknown-id');

      expect(mockDialog.open).not.toHaveBeenCalled();
      expect(mockStore.deleteLine).not.toHaveBeenCalled();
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

      expect(mockStore.deleteLine).toHaveBeenCalledWith('line-1', false);
    });

    it.each([
      [null, 'Prévision supprimée'],
      [
        { mode: 'template-only', affectedBudgetsCount: 3 },
        'Prévision supprimée',
      ],
      [{ mode: 'propagate', affectedBudgetsCount: 0 }, 'Prévision supprimée'],
      [
        { mode: 'propagate', affectedBudgetsCount: 1 },
        'Modèle et budgets futurs mis à jour (1 budget ajusté)',
      ],
      [
        { mode: 'propagate', affectedBudgetsCount: 4 },
        'Modèle et budgets futurs mis à jour (4 budgets ajustés)',
      ],
    ] as const)(
      'should say how far an accepted write reached: %j',
      async (propagation, message) => {
        answer(true);
        mockStore.deleteLine.mockResolvedValue(
          propagation && { ...propagation, affectedBudgetIds: [] },
        );

        const fixture = await createFixture();
        await fixture.componentInstance.handleDeleteLine('line-1');

        expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
          message,
          undefined,
          { duration: 4000 },
        );
      },
    );

    it.each([
      ['propagate', true],
      ['template-only', false],
    ])(
      'should write to the budgets as chosen when the template is used: %s',
      async (choice, propagate) => {
        templateIsUsed();
        answer(true, choice);

        const fixture = await createFixture();
        await fixture.componentInstance.handleDeleteLine('line-1');

        const [dialogComponent, config] = mockDialog.open.mock.calls[1];
        expect(dialogComponent).toBe(TemplatePropagationDialog);
        expect(config.data).toEqual({ templateName: 'Mon Modèle' });
        expect(mockStore.deleteLine).toHaveBeenCalledWith('line-1', propagate);
      },
    );

    it.each([null, undefined])(
      'should write nothing when the propagation choice is dismissed with %s',
      async (dismissed) => {
        templateIsUsed();
        answer(true, dismissed);

        const fixture = await createFixture();
        await fixture.componentInstance.handleDeleteLine('line-1');

        expect(mockStore.deleteLine).not.toHaveBeenCalled();
        expect(mockSnackBar.open).not.toHaveBeenCalled();
      },
    );

    it('should write nothing when the usage cannot be checked', async () => {
      answer(true);
      mockBudgetTemplatesStore.checkUsage.mockRejectedValue(new Error('down'));

      const fixture = await createFixture();
      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockStore.deleteLine).not.toHaveBeenCalled();
      expect(mockSnackBar.open).toHaveBeenCalledOnce();
    });

    it('should say a refused write failed, and announce no success', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(true) });
      mockStore.deleteLine.mockRejectedValue(new Error('refused'));

      const fixture = await createFixture();
      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
        'Une erreur est survenue lors de la sauvegarde',
        'Fermer',
        {},
      );
    });

    it('should not call deleteLine when confirmation is cancelled', async () => {
      mockDialog.open.mockReturnValue({ afterClosed: () => of(false) });

      const fixture = await createFixture();
      await fixture.componentInstance.handleDeleteLine('line-1');

      expect(mockStore.deleteLine).not.toHaveBeenCalled();
    });
  });

  describe('when another template takes the page during a usage check', () => {
    async function leaveDuring(
      action: 'deleteTemplate' | 'handleAddLine',
      close = false,
    ) {
      const fixture = await createFixture();
      let answerUsage!: () => void;
      mockBudgetTemplatesStore.checkUsage.mockReturnValueOnce(
        new Promise((resolve) => {
          answerUsage = () =>
            resolve({ isUsed: false, budgetCount: 0, budgets: [] });
        }),
      );
      const work = fixture.componentInstance[action]();
      await vi.waitFor(() =>
        expect(mockBudgetTemplatesStore.checkUsage).toHaveBeenCalled(),
      );
      if (close) fixture.destroy();
      else fixture.componentRef.setInput('templateId', 'template-456');
      answerUsage();
      await work;
    }

    it('should delete neither template', async () => {
      answer(true);
      await leaveDuring('deleteTemplate');
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
    });

    it('should ask nothing once the page is closed', async () => {
      await leaveDuring('deleteTemplate', true);
      expect(mockDialog.open).not.toHaveBeenCalled();
    });

    it('should leave the new template unchanged', async () => {
      answer({ name: 'Loyer' });
      await leaveDuring('handleAddLine');
      expect(mockStore.createLine).not.toHaveBeenCalled();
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
      const budgets = templateIsUsed();

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockDialog.open).toHaveBeenCalledOnce();
      const [dialogComponent, config] = mockDialog.open.mock.calls[0];
      expect(dialogComponent).toBe(TemplateUsageDialog);
      expect(config.data).toEqual({ templateName: 'Mon Modèle', budgets });
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it.each(['template-123', 'TEMPLATE-123'])(
      'should confirm, delete %s and return to the list',
      async (id) => {
        answer(true);

        const fixture = await createFixture();
        fixture.componentRef.setInput('templateId', id);
        const router = TestBed.inject(Router);
        const navigateSpy = vi
          .spyOn(router, 'navigate')
          .mockResolvedValue(true);

        await fixture.componentInstance.deleteTemplate();

        expect(mockBudgetTemplatesStore.deleteTemplate).toHaveBeenCalledWith(
          'template-123',
        );
        const [dialogComponent, config] = mockDialog.open.mock.calls[0];
        expect(dialogComponent).toBe(ConfirmationDialog);
        expect(config.data.title).toBe('Supprimer le modèle');
        expect(config.data.message).toContain('Mon Modèle');
        expect(config.data.confirmColor).toBe('warn');
        expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
          'Modèle supprimé',
          undefined,
          { duration: 3000 },
        );
        expect(navigateSpy).toHaveBeenCalledWith(['/', 'budget-templates']);
      },
    );

    it('should not delete nor navigate when the user cancels the confirmation dialog', async () => {
      answer(false);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('should show the error snackbar and log when the delete mutation fails', async () => {
      answer(true);
      const deleteError = new Error('boom');
      mockBudgetTemplatesStore.deleteTemplate.mockRejectedValue(deleteError);

      const fixture = await createFixture();
      const router = TestBed.inject(Router);
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      await fixture.componentInstance.deleteTemplate();

      expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
        'Une erreur est survenue lors de la suppression',
        'Fermer',
        {},
      );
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

      expect(mockSnackBar.open).toHaveBeenCalledExactlyOnceWith(
        'Une erreur est survenue lors de la vérification',
        'Fermer',
        {},
      );
      expect(mockLogger.error).toHaveBeenCalledWith(
        'Failed to check template usage',
        usageError,
      );
      expect(mockBudgetTemplatesStore.deleteTemplate).not.toHaveBeenCalled();
      expect(navigateSpy).not.toHaveBeenCalled();
    });
  });
});
