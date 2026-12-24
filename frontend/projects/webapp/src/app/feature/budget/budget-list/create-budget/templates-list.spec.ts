import { provideZonelessChangeDetection } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { type BudgetTemplate } from 'pulpe-shared';
import { TemplatesList } from './templates-list';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';

describe('TemplatesList', () => {
  let component: TemplatesList;
  let fixture: ComponentFixture<TemplatesList>;

  const createTestTemplate = (
    overrides: Partial<BudgetTemplate> = {},
  ): BudgetTemplate => ({
    id: 'template-1',
    name: 'Test Template',
    description: 'A test template',
    isDefault: false,
    userId: 'user-123',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    ...overrides,
  });

  const viewModelOf = (overrides: Partial<BudgetTemplate> = {}) => ({
    template: createTestTemplate(overrides),
    income: 0,
    expenses: 0,
    netBalance: 0,
    loading: false,
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TemplatesList);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  describe('Component Initialization', () => {
    it('should create', () => {
      expect(component).toBeTruthy();
    });

    it('should initialize with default inputs', () => {
      expect(component.templates()).toEqual([]);
      expect(component.selectedTemplateId()).toBeNull();
      expect(component.isLoading()).toBe(false);
      expect(component.hasError()).toBe(false);
    });
  });

  describe('Template Filtering', () => {
    it('should keep the templates whose name or description matches, once typing pauses', async () => {
      fixture.componentRef.setInput('templates', [
        viewModelOf({ id: 'a', name: 'Été', description: 'Vacances' }),
        viewModelOf({ id: 'b', name: 'Hiver', description: 'Chauffage' }),
      ]);
      const search: HTMLInputElement = fixture.nativeElement.querySelector(
        'pulpe-search-bar input',
      );
      search.value = ' VACANCES ';
      search.dispatchEvent(new Event('input'));

      expect(component.filteredTemplates()).toHaveLength(2);
      await vi.waitFor(() =>
        expect(
          component.filteredTemplates().map(({ template }) => template.id),
        ).toEqual(['a']),
      );
    });

    it('should handle empty template list', () => {
      // Default state should be empty
      expect(component.filteredTemplates().length).toBe(0);
    });
  });

  describe('Component Logic', () => {
    it('should handle input signals correctly', () => {
      // Test default values
      expect(component.templates()).toEqual([]);
      expect(component.selectedTemplateId()).toBeNull();
      expect(component.isLoading()).toBe(false);
      expect(component.hasError()).toBe(false);
    });

    it('should emit retry event when called', () => {
      const retryRequestedSpy = vi.spyOn(component.retryRequested, 'emit');

      component.retryRequested.emit();

      expect(retryRequestedSpy).toHaveBeenCalled();
    });

    it('should render search field', () => {
      expect(
        fixture.nativeElement.querySelector('pulpe-search-bar input'),
      ).toBeTruthy();
    });
  });

  describe('Event Emissions', () => {
    it('should emit templateSelected when template is selected', () => {
      const templateSelectedSpy = vi.spyOn(component.templateSelected, 'emit');
      const templateId = 'template-123';

      component.onTemplateSelect(templateId);

      expect(templateSelectedSpy).toHaveBeenCalledWith(templateId);
    });

    it('should emit templateDetailsRequested when details are requested', () => {
      const templateDetailsRequestedSpy = vi.spyOn(
        component.templateDetailsRequested,
        'emit',
      );
      const templateViewModel = viewModelOf();

      component.onShowDetails(templateViewModel);

      expect(templateDetailsRequestedSpy).toHaveBeenCalledWith(
        templateViewModel,
      );
    });
  });
});
