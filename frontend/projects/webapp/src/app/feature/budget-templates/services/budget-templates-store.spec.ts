import { TestBed } from '@angular/core/testing';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { MoneyCache } from '@core/cache/money-cache';
import { createMockBudgetTemplate } from '@app/testing/mock-factories';
import type { BudgetTemplate, BudgetTemplateCreate } from 'pulpe-shared';
import { of, throwError, type Observable } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BudgetTemplatesStore } from './budget-templates-store';
import { settled } from '@app/testing/settled';

describe('BudgetTemplatesStore', () => {
  const TEMPLATES = [
    createMockBudgetTemplate({ id: 'template-1', isDefault: true }),
    createMockBudgetTemplate({ id: 'template-2' }),
  ];
  const FULL_LIST = [1, 2, 3, 4, 5].map((n) =>
    createMockBudgetTemplate({ id: `template-${n}`, isDefault: n === 1 }),
  );
  const NEW_TEMPLATE: BudgetTemplateCreate = {
    name: 'New Template',
    description: 'Testing creation',
    isDefault: false,
    lines: [],
  };
  const CREATED = createMockBudgetTemplate({ id: 'template-3' });
  const LINES = [{ id: 'line-1', name: 'Salary' }];

  let store: BudgetTemplatesStore;
  const api = {
    getAll$: vi.fn(),
    create$: vi.fn(),
    delete$: vi.fn(),
    checkUsage$: vi.fn(),
  };

  async function open(
    answer: Observable<unknown> = of({ data: TEMPLATES, success: true }),
  ): Promise<void> {
    api.getAll$.mockReturnValue(answer);
    TestBed.configureTestingModule({
      providers: [
        BudgetTemplatesStore,
        { provide: BudgetTemplatesApi, useValue: api },
      ],
    });
    store = TestBed.inject(BudgetTemplatesStore);
    await settled();
  }

  beforeEach(() => {
    vi.resetAllMocks();
    api.create$.mockReturnValue(
      of({ data: { template: CREATED, lines: LINES }, success: true }),
    );
  });

  it('should count the templates and stay open under the limit', async () => {
    await open();

    expect(store.templateCount()).toBe(2);
    expect(store.isTemplateLimitReached()).toBe(false);
  });

  it('should reach the limit at five templates', async () => {
    await open(of({ data: FULL_LIST, success: true }));

    expect(store.templateCount()).toBe(5);
    expect(store.isTemplateLimitReached()).toBe(true);
  });

  it('should identify the default template', async () => {
    await open();

    expect(store.defaultBudgetTemplate()?.id).toBe('template-1');
  });

  it('should have no default template when none is marked', async () => {
    await open(of({ data: [TEMPLATES[1]], success: true }));

    expect(store.templateCount()).toBe(1);
    expect(store.defaultBudgetTemplate()).toBeNull();
  });

  it.each([true, false])(
    'should send the new template as it was written, default: %s',
    async (isDefault) => {
      await open();

      await store.addTemplate({ ...NEW_TEMPLATE, isDefault });

      expect(api.create$).toHaveBeenCalledWith({ ...NEW_TEMPLATE, isDefault });
    },
  );

  it('should add the created template to the list and keep its lines for its page', async () => {
    await open();

    await store.addTemplate(NEW_TEMPLATE);

    expect(store.budgetTemplates.value()?.map(({ id }) => id)).toEqual([
      'template-1',
      'template-2',
      'template-3',
    ]);
    expect(
      TestBed.inject(MoneyCache).get(['templates', 'details', CREATED.id])
        ?.data,
    ).toEqual({ template: CREATED, transactions: LINES });
  });

  it('should throw and keep the list when the server refuses a creation', async () => {
    await open();
    api.create$.mockReturnValue(throwError(() => new Error('Creation failed')));

    await expect(store.addTemplate(NEW_TEMPLATE)).rejects.toThrow(
      'Creation failed',
    );

    expect(store.templateCount()).toBe(2);
  });

  it('should refuse a creation beyond the limit without asking the server', async () => {
    await open(of({ data: FULL_LIST, success: true }));

    await expect(store.addTemplate(NEW_TEMPLATE)).rejects.toThrow(
      'Template limit reached',
    );

    expect(api.create$).not.toHaveBeenCalled();
  });

  it('should leave the list without the template once the server deleted it', async () => {
    await open();
    api.delete$.mockReturnValue(of({ success: true }));

    await store.deleteTemplate('template-2');

    expect(api.delete$).toHaveBeenCalledWith('template-2');
    const cached = TestBed.inject(MoneyCache).get<BudgetTemplate[]>([
      'templates',
      'list',
    ]);
    expect(cached?.data.map(({ id }) => id)).toEqual(['template-1']);
    expect(cached?.fresh).toBe(false);
  });

  it('should keep the template when the server refuses the deletion', async () => {
    await open();
    api.delete$.mockReturnValue(throwError(() => new Error('refused')));

    await expect(store.deleteTemplate('template-2')).rejects.toThrow('refused');

    expect(store.templateCount()).toBe(2);
  });

  it('should ask the server at each usage check: the answer allows a deletion', async () => {
    await open();
    const unused = { isUsed: false, budgetCount: 0, budgets: [] };
    const used = {
      isUsed: true,
      budgetCount: 1,
      budgets: [{ id: 'budget-1', month: 4, year: 2026, description: 'April' }],
    };
    api.checkUsage$
      .mockReturnValueOnce(of({ success: true, data: unused }))
      .mockReturnValueOnce(of({ success: true, data: used }));

    expect(await store.checkUsage('template-1')).toEqual(unused);
    expect(await store.checkUsage('template-1')).toEqual(used);
  });

  it('should ask the server again on refresh', async () => {
    await open();

    store.refreshData();
    await settled();

    expect(api.getAll$).toHaveBeenCalledTimes(2);
  });

  it('should report a list that could not be read', async () => {
    await open(throwError(() => new Error('Failed to load templates')));

    expect(store.budgetTemplates.status()).toBe('error');
    expect(store.budgetTemplates.error()).toBeTruthy();
  });
});
