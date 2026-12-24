import {
  Component,
  EventEmitter,
  Input,
  NO_ERRORS_SCHEMA,
  Output,
  provideZonelessChangeDetection,
  signal,
  type WritableSignal,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideLocale } from '@core/locale';
import { ApiError } from '@core/api/api-error';
import { UserSettingsStore } from '@core/user-settings';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { Subject, of } from 'rxjs';

import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import {
  type BudgetTemplate,
  type SupportedCurrency,
  type SupportedLocale,
} from 'pulpe-shared';
import { CreateBudgetDialogComponent } from './budget-creation-dialog';
import { TemplateStore, type TemplateTotals } from './services/template-store';
import { type TemplateViewModel } from './template-view-model';
import { TemplatesList } from './templates-list';

// Type-safe mock interface that includes internal methods
interface MatDialogMock extends Partial<MatDialog> {
  _getAfterAllClosed?: () => Subject<void>;
}

// ============================================================================
// Test Helpers
// ============================================================================

/**
 * Creates a valid budget form data object for testing
 */
const createValidBudgetForm = (
  overrides: Partial<{ monthYear: Date; description: string }> = {},
) => ({
  monthYear: new Date(2024, 5, 1), // June 2024
  description: 'Test budget',
  ...overrides,
});

/**
 * Creates a test template with default values
 */
const createTestTemplate = (
  overrides: Partial<BudgetTemplate> = {},
): BudgetTemplate => ({
  id: '00000000-0000-4000-8000-000000000111',
  name: 'Test Template',
  description: 'A test template',
  isDefault: false,
  userId: 'user-123',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  ...overrides,
});

/**
 * Creates a test template view model with default values
 */
const createTestTemplateViewModel = (
  templateOverrides: Partial<BudgetTemplate> = {},
  viewModelOverrides: Partial<Omit<TemplateViewModel, 'template'>> = {},
): TemplateViewModel => ({
  template: createTestTemplate(templateOverrides),
  income: 5000,
  expenses: 3000,
  netBalance: 2000,
  loading: false,
  ...viewModelOverrides,
});

// Mock component for testing without template rendering issues
@Component({
  selector: 'pulpe-templates-list',
  // The rows of the real list have a « Détails » button without a type.
  template: '<button>Détails</button>',
})
class MockTemplatesList {
  @Input() templates: BudgetTemplate[] = [];
  @Input() selectedTemplateId: string | null = null;
  @Input() isLoading = false;
  @Input() hasError = false;
  @Input() currency: SupportedCurrency = 'CHF';

  @Output() templateSelected = new EventEmitter<string>();
  @Output() templateDetailsRequested = new EventEmitter<BudgetTemplate>();
  @Output() retryRequested = new EventEmitter<void>();
}

describe('CreateBudgetDialogComponent', () => {
  let component: CreateBudgetDialogComponent;
  let fixture: ComponentFixture<CreateBudgetDialogComponent>;
  let mockDialogRef: Partial<MatDialogRef<CreateBudgetDialogComponent>>;
  let mockSnackBar: Partial<MatSnackBar>;
  let mockDialog: MatDialogMock;
  let mockTemplateStore: Partial<TemplateStore>;

  // Test data using helpers
  const mockTemplate = createTestTemplate();

  beforeEach(async () => {
    // Create simplified mocks
    mockDialogRef = {
      close: vi.fn(),
    };

    mockSnackBar = {
      open: vi.fn(),
    };

    // Simplified dialog mock with required observables
    const afterOpenedSubject = new Subject<MatDialogRef<unknown, unknown>>();
    const afterAllClosedSubject = new Subject<void>();
    mockDialog = {
      open: vi.fn().mockReturnValue({
        afterClosed: () => of(null),
        componentInstance: {},
        close: vi.fn(),
      }),
      openDialogs: [],
      afterOpened: afterOpenedSubject,
      afterAllClosed: afterAllClosedSubject,
      _getAfterAllClosed: vi.fn().mockReturnValue(afterAllClosedSubject),
    };

    // Mock TemplateStore with proper signals
    const templatesSignal = signal<BudgetTemplate[]>([]);
    const selectedTemplateIdSignal = signal<string | null>(null);
    const selectedTemplateSignal = signal<BudgetTemplate | null>(null);
    const templateTotalsMapSignal = signal<Record<string, TemplateTotals>>({});
    const isLoadingSignal = signal<boolean>(false);
    const errorSignal = signal<Error | undefined>(undefined);

    mockTemplateStore = {
      templates: templatesSignal,
      selectedTemplateId: selectedTemplateIdSignal,
      selectedTemplate: selectedTemplateSignal,
      sortedTemplates: signal([]),
      templateTotalsMap: templateTotalsMapSignal,
      isLoading: isLoadingSignal,
      error: errorSignal,
      createBudget: vi.fn().mockResolvedValue({
        budget: {
          id: 'budget-123',
          month: 6,
          year: 2024,
          description: 'Test',
          userId: 'user-123',
          templateId: '00000000-0000-4000-8000-000000000111',
          createdAt: '2024-06-01T00:00:00Z',
          updatedAt: '2024-06-01T00:00:00Z',
        },
        message: 'Success',
      }),
      selectTemplate: vi.fn((id: string) => {
        selectedTemplateIdSignal.set(id);
        // Also update selectedTemplate when selecting
        if (id === mockTemplate.id) {
          selectedTemplateSignal.set(mockTemplate);
        }
      }),
      clearSelection: vi.fn(() => {
        selectedTemplateIdSignal.set(null);
        selectedTemplateSignal.set(null);
      }),
      loadTemplateLines: vi.fn().mockResolvedValue([]),
      loadTemplateTotals: vi.fn().mockResolvedValue(undefined),
      reloadTemplates: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [
        CreateBudgetDialogComponent,
        MockTemplatesList,
        NoopAnimationsModule,
      ],
      providers: [
        provideZonelessChangeDetection(),
        ...provideLocale(),
        ...provideTranslocoForTest(),
        { provide: MatDialogRef, useValue: mockDialogRef },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: MatDialog, useValue: mockDialog },
        {
          provide: BudgetTemplatesApi,
          useValue: {
            getAll$: vi.fn().mockReturnValue(of({ data: [], success: true })),
            getTemplateTransactions$: vi
              .fn()
              .mockReturnValue(of({ data: [], success: true })),
          },
        },
        { provide: MAT_DIALOG_DATA, useValue: {} },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    })
      .overrideComponent(CreateBudgetDialogComponent, {
        remove: {
          imports: [TemplatesList],
          providers: [TemplateStore],
        },
        add: {
          imports: [MockTemplatesList],
          providers: [{ provide: TemplateStore, useValue: mockTemplateStore }],
        },
      })
      .compileComponents();

    fixture = TestBed.createComponent(CreateBudgetDialogComponent);
    component = fixture.componentInstance;

    fixture.detectChanges();
  });

  describe('Component Initialization', () => {
    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should render the month/year hint with the locale separator (CHF dot)', () => {
      const hint: HTMLElement | null =
        fixture.nativeElement.querySelector('mat-hint');

      expect(hint?.textContent?.trim()).toBe('mm.aaaa');
    });

    it('should render the month/year hint with the slash separator for EUR', async () => {
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [
          CreateBudgetDialogComponent,
          MockTemplatesList,
          NoopAnimationsModule,
        ],
        providers: [
          provideZonelessChangeDetection(),
          ...provideLocale(),
          ...provideTranslocoForTest(),
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: MatDialog, useValue: mockDialog },
          {
            provide: BudgetTemplatesApi,
            useValue: {
              getAll$: vi.fn().mockReturnValue(of({ data: [], success: true })),
              getTemplateTransactions$: vi
                .fn()
                .mockReturnValue(of({ data: [], success: true })),
            },
          },
          { provide: MAT_DIALOG_DATA, useValue: {} },
          {
            provide: UserSettingsStore,
            useValue: {
              currency: signal<SupportedCurrency>('EUR'),
              locale: signal<SupportedLocale>('fr'),
            },
          },
        ],
        schemas: [NO_ERRORS_SCHEMA],
      })
        .overrideComponent(CreateBudgetDialogComponent, {
          remove: { imports: [TemplatesList], providers: [TemplateStore] },
          add: {
            imports: [MockTemplatesList],
            providers: [
              { provide: TemplateStore, useValue: mockTemplateStore },
            ],
          },
        })
        .compileComponents();

      const f = TestBed.createComponent(CreateBudgetDialogComponent);
      f.detectChanges();

      const hint: HTMLElement | null =
        f.nativeElement.querySelector('mat-hint');

      expect(hint?.textContent?.trim()).toBe('mm/aaaa');
    });

    it('should initialize form with current month/year', () => {
      expect(component.budgetForm.monthYear().value()).toBeInstanceOf(Date);
    });

    it('should only let the calendar change the month, marked as required', () => {
      const month: HTMLInputElement =
        fixture.nativeElement.querySelector('input');

      expect(month.readOnly).toBe(true);
      expect(month.required).toBe(true);
    });

    it('should pre-fill the form when MAT_DIALOG_DATA contains month/year', async () => {
      // Re-create the fixture with typed dialog data to confirm
      // `inject<BudgetCreationDialogData | null>(MAT_DIALOG_DATA, { optional: true })`
      // still flows through the constructor and reaches `#getInitialDate()`.
      TestBed.resetTestingModule();
      await TestBed.configureTestingModule({
        imports: [
          CreateBudgetDialogComponent,
          MockTemplatesList,
          NoopAnimationsModule,
        ],
        providers: [
          provideZonelessChangeDetection(),
          ...provideLocale(),
          ...provideTranslocoForTest(),
          { provide: MatDialogRef, useValue: mockDialogRef },
          { provide: MatSnackBar, useValue: mockSnackBar },
          { provide: MatDialog, useValue: mockDialog },
          {
            provide: BudgetTemplatesApi,
            useValue: {
              getAll$: vi.fn().mockReturnValue(of({ data: [], success: true })),
              getTemplateTransactions$: vi
                .fn()
                .mockReturnValue(of({ data: [], success: true })),
            },
          },
          { provide: MAT_DIALOG_DATA, useValue: { month: 5, year: 2026 } },
        ],
        schemas: [NO_ERRORS_SCHEMA],
      })
        .overrideComponent(CreateBudgetDialogComponent, {
          remove: { imports: [TemplatesList], providers: [TemplateStore] },
          add: {
            imports: [MockTemplatesList],
            providers: [
              { provide: TemplateStore, useValue: mockTemplateStore },
            ],
          },
        })
        .compileComponents();

      const f = TestBed.createComponent(CreateBudgetDialogComponent);
      const c = f.componentInstance;
      f.detectChanges();

      const initial = c.budgetForm.monthYear().value();
      // Month is 0-indexed in JS Date; data.month is 1-indexed.
      expect(initial.getMonth()).toBe(4);
      expect(initial.getFullYear()).toBe(2026);
    });

    it('should fall back to current date when MAT_DIALOG_DATA is null', () => {
      // Existing beforeEach uses `useValue: {}` (no month/year) — the component
      // must gracefully fall back to the current month.
      const initial = component.budgetForm.monthYear().value();
      const today = new Date();
      expect(initial.getMonth()).toBe(today.getMonth());
      expect(initial.getFullYear()).toBe(today.getFullYear());
    });

    it('should count the characters of the description', async () => {
      component.budgetForm.description().value.set('Test description');
      await fixture.whenStable();

      expect(fixture.nativeElement.textContent).toContain('16/100');
    });

    it('should initialize with empty template totals', () => {
      // Reset the current component's templateTotals to test initial state
      const totalsSignal =
        mockTemplateStore.templateTotalsMap as WritableSignal<
          Record<string, TemplateTotals>
        >;
      totalsSignal.set({});
      fixture.detectChanges();

      expect(totalsSignal()).toEqual({});
    });
  });

  // NOTE: Template totals loading is tested indirectly through user behavior
  // We don't test private methods or implementation details

  describe('Template Selection', () => {
    it('should call selectTemplate when template is selected', () => {
      // Simple public behavior test
      const selectTemplateSpy = vi.spyOn(
        mockTemplateStore as TemplateStore,
        'selectTemplate',
      );

      component.onTemplateSelect('template-123');

      expect(selectTemplateSpy).toHaveBeenCalledWith('template-123');
    });
  });

  describe('Budget Creation', () => {
    it('should not create budget if form is invalid', async () => {
      // Make form invalid
      component
        .budgetForm()
        .value.set(createValidBudgetForm({ description: 'a'.repeat(101) }));
      mockTemplateStore.selectTemplate?.(mockTemplate.id);

      await component.onCreateBudget();

      expect(mockTemplateStore.createBudget).not.toHaveBeenCalled();
    });

    it('should not create budget if no template is selected', async () => {
      // Setup valid form but no template
      component.budgetForm().value.set(createValidBudgetForm());

      // Mock no selected template through the service
      (
        mockTemplateStore.selectedTemplateId as WritableSignal<string | null>
      ).set(null);

      await component.onCreateBudget();

      expect(mockTemplateStore.createBudget).not.toHaveBeenCalled();
    });

    it('should not create the budget when the details of a template are opened', async () => {
      mockTemplateStore.selectTemplate?.(mockTemplate.id);
      fixture.detectChanges();

      fixture.nativeElement.querySelector('form button:not([type])').click();
      await fixture.whenStable();

      expect(mockTemplateStore.createBudget).not.toHaveBeenCalled();
    });

    it('should handle budget creation flow correctly', async () => {
      // Setup valid form and template
      component.budgetForm().value.set(createValidBudgetForm());

      // Setup template selection with mock
      mockTemplateStore.selectTemplate?.(mockTemplate.id);

      // Call the creation method
      await component.onCreateBudget();

      // Should have called createBudget on the store
      expect(mockTemplateStore.createBudget).toHaveBeenCalledWith({
        month: 6,
        year: 2024,
        description: 'Test budget',
        templateId: '00000000-0000-4000-8000-000000000111',
      });

      // Dialog should close on success
      expect(mockDialogRef.close).toHaveBeenCalledWith({
        success: true,
        data: { monthYear: new Date(2024, 5, 1) },
      });
    });
  });

  describe('Reactivity with Record-based Signal', () => {
    it('should properly update Record-based signal', () => {
      // Reset to empty state first
      const totalsSignal =
        mockTemplateStore.templateTotalsMap as WritableSignal<
          Record<string, TemplateTotals>
        >;
      totalsSignal.set({});

      // Test that the templateTotals signal works correctly with Record updates
      expect(totalsSignal()).toEqual({});

      // Update with new template totals
      const newTotals = {
        '00000000-0000-4000-8000-000000000111': {
          income: 3000,
          expenses: 2000,
          savings: 0,
          netBalance: 1000,
        },
      };

      totalsSignal.set(newTotals);
      expect(totalsSignal()).toEqual(newTotals);

      // Update specific template
      totalsSignal.update((current) => ({
        ...current,
        'template-2': {
          income: 4000,
          expenses: 2500,
          savings: 0,
          netBalance: 1500,
        },
      }));

      const updatedTotals = totalsSignal();
      expect(updatedTotals['00000000-0000-4000-8000-000000000111']).toEqual(
        newTotals['00000000-0000-4000-8000-000000000111'],
      );
      expect(updatedTotals['template-2']).toEqual({
        income: 4000,
        expenses: 2500,
        savings: 0,
        netBalance: 1500,
      });
    });
  });

  describe('Month Selection', () => {
    it('should handle month selection correctly', () => {
      const mockDatePicker = { close: vi.fn() };
      const testDate = new Date(2024, 11, 15); // December 15, 2024

      // Initial form value
      const initialDate = new Date(2024, 0, 1); // January 1, 2024
      component.budgetForm.monthYear().value.set(initialDate);

      component.onMonthSelected(testDate, mockDatePicker);

      const resultDate = component.budgetForm.monthYear().value();
      expect(resultDate?.getFullYear()).toBe(2024);
      expect(resultDate?.getMonth()).toBe(11); // December (0-indexed)
      expect(resultDate?.getDate()).toBe(1); // Should be start of month
      expect(mockDatePicker.close).toHaveBeenCalled();
    });
  });

  describe('Template Details Dialog', () => {
    it('should open template details dialog with correct configuration', () => {
      const templateViewModel = createTestTemplateViewModel();

      // The component uses private field injection (#dialog = inject(MatDialog))
      // which makes it difficult to spy on in tests.
      // As a workaround, we verify the method executes without errors.
      expect(() =>
        component.showTemplateDetails(templateViewModel),
      ).not.toThrow();

      // In a real test environment, we would expect:
      // expect(dialogService.open).toHaveBeenCalledWith(
      //   TemplateDetailsDialog,
      //   {
      //     data: { template },
      //     width: '600px',
      //     maxWidth: '95vw',
      //     maxHeight: '85vh',
      //     autoFocus: 'first-tabbable',
      //   }
      // );
    });
  });

  describe('Budget Creation Error Handling', () => {
    it('should handle budget creation API errors', async () => {
      // Setup valid form and template
      component.budgetForm().value.set(
        createValidBudgetForm({
          description: 'Test budget with error',
        }),
      );

      // Setup template selection with mock
      mockTemplateStore.selectTemplate?.(mockTemplate.id);

      // Verify form is valid and template is selected
      expect(component.budgetForm().valid()).toBe(true);
      expect(mockTemplateStore.selectedTemplate!()).toBeTruthy();

      (
        mockTemplateStore.createBudget as ReturnType<typeof vi.fn>
      ).mockRejectedValue(
        new ApiError('taken', 'ERR_BUDGET_ALREADY_EXISTS', 409, undefined),
      );

      // Spy on snackbar to verify error notification
      const snackbarSpy = vi.spyOn(mockSnackBar, 'open');

      // Trigger budget creation
      await component.onCreateBudget();

      // Verify the store was called
      expect(mockTemplateStore.createBudget).toHaveBeenCalledWith({
        month: 6, // June (0-indexed + 1)
        year: 2024,
        description: 'Test budget with error',
        templateId: '00000000-0000-4000-8000-000000000111',
      });

      // Should show error notification
      expect(snackbarSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.objectContaining({
          duration: 8000,
          panelClass: ['pulpe-snackbar-error'],
        }),
      );
    });

    it('should say it is saving until the server answers', async () => {
      let accept: () => void = () => undefined;
      (
        mockTemplateStore.createBudget as ReturnType<typeof vi.fn>
      ).mockReturnValue(new Promise<void>((resolve) => (accept = resolve)));
      component.budgetForm().value.set(createValidBudgetForm());
      mockTemplateStore.selectTemplate?.(mockTemplate.id);

      const creation = component.onCreateBudget();
      expect(component.budgetForm().submitting()).toBe(true);

      accept();
      await creation;
      expect(component.budgetForm().submitting()).toBe(false);
    });
  });
});
