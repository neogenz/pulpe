import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideTranslocoForTest } from '@app/testing/transloco-testing';
import { BudgetTemplatesStore } from './budget-templates-store';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import type { BudgetTemplate, BudgetTemplateCreate } from 'pulpe-shared';
import { MoneyCache } from '@core/cache/money-cache';

describe('BudgetTemplatesStore', () => {
  let store: BudgetTemplatesStore;
  let mockApi: Partial<BudgetTemplatesApi>;

  const mockTemplates: BudgetTemplate[] = [
    {
      id: 'template-1',
      name: 'Template 1',
      description: 'First template',
      isDefault: true,
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
    {
      id: 'template-2',
      name: 'Template 2',
      description: 'Second template',
      isDefault: false,
      createdAt: '2024-01-02T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
    },
  ];

  beforeEach(() => {
    mockApi = {
      getAll$: vi
        .fn()
        .mockReturnValue(of({ data: mockTemplates, success: true })),
      create$: vi.fn(),
      update$: vi.fn(),
      delete$: vi.fn(),
      checkUsage$: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        ...provideTranslocoForTest(),
        BudgetTemplatesStore,
        { provide: BudgetTemplatesApi, useValue: mockApi },
      ],
    });

    store = TestBed.inject(BudgetTemplatesStore);
  });

  describe('Initialization', () => {
    it('should initialize with correct MAX_TEMPLATES constant', () => {
      expect(store.MAX_TEMPLATES).toBe(5);
    });

    it('should initialize with null selected template', () => {
      expect(store.selectedTemplate()).toBeNull();
    });
  });

  describe('Template Count and Limit Management', () => {
    it('should compute template count correctly', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.templateCount()).toBe(2);
    });

    it('should compute isTemplateLimitReached correctly when under limit', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.isTemplateLimitReached()).toBe(false);
      expect(store.remainingTemplates()).toBe(3);
    });

    it('should compute isTemplateLimitReached as true when at limit', async () => {
      const fiveTemplates = Array.from({ length: 5 }, (_, i) => ({
        ...mockTemplates[0],
        id: `template-${i + 1}`,
        name: `Template ${i + 1}`,
        isDefault: i === 0,
      }));

      mockApi.getAll$ = vi
        .fn()
        .mockReturnValue(of({ data: fiveTemplates, success: true }));

      store = TestBed.inject(BudgetTemplatesStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.templateCount()).toBe(5);
      expect(store.isTemplateLimitReached()).toBe(true);
      expect(store.remainingTemplates()).toBe(0);
    });
  });

  describe('Default Template Management', () => {
    it('should identify current default template', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const defaultTemplate = store.defaultBudgetTemplate();
      expect(defaultTemplate).toBeTruthy();
      expect(defaultTemplate?.id).toBe('template-1');
      expect(defaultTemplate?.isDefault).toBe(true);
    });

    it('should handle no default template scenario', async () => {
      const noDefaultTemplates = mockTemplates.map((t) => ({
        ...t,
        isDefault: false,
      }));

      mockApi.getAll$ = vi
        .fn()
        .mockReturnValue(of({ data: noDefaultTemplates, success: true }));

      store = TestBed.inject(BudgetTemplatesStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.defaultBudgetTemplate()).toBeNull();
    });
  });

  describe('Template Creation Validation', () => {
    it('should allow creation when under limit', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.isTemplateLimitReached()).toBe(false);
    });

    it('should prevent creation when at limit', async () => {
      const fiveTemplates = Array.from({ length: 5 }, (_, i) => ({
        ...mockTemplates[0],
        id: `template-${i + 1}`,
        name: `Template ${i + 1}`,
      }));

      mockApi.getAll$ = vi
        .fn()
        .mockReturnValue(of({ data: fiveTemplates, success: true }));

      store = TestBed.inject(BudgetTemplatesStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.isTemplateLimitReached()).toBe(true);
    });
  });

  describe('Template Creation with Default Switching', () => {
    it('should create template and switch default when needed', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'New Default Template',
        description: 'This will be default',
        isDefault: true,
        lines: [],
      };

      const createdTemplate: BudgetTemplate = {
        id: 'template-3',
        ...newTemplate,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(
          of({ data: { template: createdTemplate, lines: [] }, success: true }),
        );

      await new Promise((resolve) => setTimeout(resolve, 100));

      await store.addTemplate(newTemplate);

      expect(mockApi.update$).not.toHaveBeenCalled();
      expect(mockApi.create$).toHaveBeenCalledWith(newTemplate);
    });

    it('should create non-default template without switching', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'Regular Template',
        description: 'Non-default template',
        isDefault: false,
        lines: [],
      };

      const createdTemplate: BudgetTemplate = {
        id: 'template-3',
        ...newTemplate,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(
          of({ data: { template: createdTemplate, lines: [] }, success: true }),
        );

      await new Promise((resolve) => setTimeout(resolve, 100));

      await store.addTemplate(newTemplate);

      expect(mockApi.update$).not.toHaveBeenCalled();
      expect(mockApi.create$).toHaveBeenCalledWith(newTemplate);
    });

    it('should throw when creation fails', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'New Default Template',
        description: 'This will fail',
        isDefault: true,
        lines: [],
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Creation failed')));

      await new Promise((resolve) => setTimeout(resolve, 100));

      await expect(store.addTemplate(newTemplate)).rejects.toThrow();
    });

    it('should not modify state when creation fails', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'New Default Template',
        description: 'Creation will fail',
        isDefault: true,
        lines: [],
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Creation failed')));

      await new Promise((resolve) => setTimeout(resolve, 100));

      const initialCount = store.templateCount();

      try {
        await store.addTemplate(newTemplate);
      } catch {
        // Expected — addTemplate now throws on failure
      }

      expect(store.templateCount()).toBe(initialCount);
    });

    it('should throw error when trying to create beyond limit', async () => {
      const fiveTemplates = Array.from({ length: 5 }, (_, i) => ({
        ...mockTemplates[0],
        id: `template-${i + 1}`,
        name: `Template ${i + 1}`,
      }));

      mockApi.getAll$ = vi
        .fn()
        .mockReturnValue(of({ data: fiveTemplates, success: true }));

      store = TestBed.inject(BudgetTemplatesStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      const newTemplate: BudgetTemplateCreate = {
        name: 'Exceeding Template',
        description: 'This should fail',
        isDefault: false,
        lines: [],
      };

      await expect(store.addTemplate(newTemplate)).rejects.toThrow(
        'Template limit reached',
      );
      expect(mockApi.create$).not.toHaveBeenCalled();
    });
  });

  describe('Template Creation', () => {
    it('should add template to state only after successful API response', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'New Template',
        description: 'Testing creation',
        isDefault: false,
        lines: [],
      };

      const createdTemplate: BudgetTemplate = {
        id: 'template-3',
        ...newTemplate,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(
          of({ data: { template: createdTemplate, lines: [] }, success: true }),
        );

      await new Promise((resolve) => setTimeout(resolve, 100));

      const initialCount = store.templateCount();

      await store.addTemplate(newTemplate);

      expect(store.templateCount()).toBe(initialCount + 1);
      expect(
        store.budgetTemplates.value()?.find((t) => t.id === 'template-3'),
      ).toBeTruthy();
    });

    it('should pre-populate detail cache after creation', async () => {
      const createdTemplate: BudgetTemplate = {
        id: 'template-3',
        name: 'New Template',
        description: 'Testing cache',
        isDefault: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const lines = [{ id: 'line-1', name: 'Salary' }];

      mockApi.create$ = vi.fn().mockReturnValue(
        of({
          data: { template: createdTemplate, lines },
          success: true,
        }),
      );

      await new Promise((resolve) => setTimeout(resolve, 100));

      await store.addTemplate({
        name: 'New Template',
        description: 'Testing cache',
        isDefault: false,
        lines: [],
      });

      expect(
        TestBed.inject(MoneyCache).get([
          'templates',
          'details',
          createdTemplate.id,
        ])?.data,
      ).toEqual({ template: createdTemplate, transactions: lines });
    });

    it('should not modify state on creation failure', async () => {
      const newTemplate: BudgetTemplateCreate = {
        name: 'Failing Template',
        description: 'This will fail',
        isDefault: false,
        lines: [],
      };

      mockApi.create$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('Creation failed')));

      await new Promise((resolve) => setTimeout(resolve, 100));

      const initialCount = store.templateCount();

      try {
        await store.addTemplate(newTemplate);
      } catch {
        // Expected — addTemplate now throws on failure
      }

      expect(store.templateCount()).toBe(initialCount);
    });
  });

  describe('Template Selection', () => {
    it('should select template by id', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      store.selectTemplate('template-2');

      const selected = store.selectedTemplate();
      expect(selected).toBeTruthy();
      expect(selected?.id).toBe('template-2');
      expect(selected?.name).toBe('Template 2');
    });

    it('should set null when selecting non-existent template', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      store.selectTemplate('non-existent');
      expect(store.selectedTemplate()).toBeNull();
    });
  });

  describe('Template Deletion', () => {
    it('should leave the list without the template once the server deleted it', async () => {
      mockApi.delete$ = vi.fn().mockReturnValue(of({ success: true }));
      await new Promise((resolve) => setTimeout(resolve, 100));

      await store.deleteTemplate('template-2');

      expect(mockApi.delete$).toHaveBeenCalledWith('template-2');
      const cached = TestBed.inject(MoneyCache).get<BudgetTemplate[]>([
        'templates',
        'list',
      ]);
      expect(cached?.data.map(({ id }) => id)).toEqual(['template-1']);
      expect(cached?.fresh).toBe(false);
    });

    it('should keep the template when the server refuses', async () => {
      mockApi.delete$ = vi
        .fn()
        .mockReturnValue(throwError(() => new Error('refused')));
      await new Promise((resolve) => setTimeout(resolve, 100));

      await expect(store.deleteTemplate('template-2')).rejects.toThrow(
        'refused',
      );

      expect(store.templateCount()).toBe(2);
    });
  });

  it('should ask the server at each usage check: the answer allows a deletion', async () => {
    const unused = { isUsed: false, budgetCount: 0, budgets: [] };
    const used = {
      isUsed: true,
      budgetCount: 1,
      budgets: [{ id: 'budget-1', month: 4, year: 2026, description: 'April' }],
    };
    mockApi.checkUsage$ = vi
      .fn()
      .mockReturnValueOnce(of({ success: true, data: unused }))
      .mockReturnValueOnce(of({ success: true, data: used }));

    expect(await store.checkUsage('template-1')).toEqual(unused);
    expect(await store.checkUsage('template-1')).toEqual(used);
  });

  describe('Data Refresh', () => {
    it('should refresh data', async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const reloadSpy = vi.spyOn(store.budgetTemplates, 'reload');

      store.refreshData();

      expect(reloadSpy).toHaveBeenCalled();
    });
  });

  describe('Error Handling', () => {
    it('should handle API errors during initial load', async () => {
      mockApi.getAll$ = vi
        .fn()
        .mockReturnValue(
          throwError(() => new Error('Failed to load templates')),
        );

      store = TestBed.inject(BudgetTemplatesStore);

      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(store.budgetTemplates.error()).toBeTruthy();
      expect(store.budgetTemplates.status()).toBe('error');
    });
  });
});
