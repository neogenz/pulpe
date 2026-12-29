import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';
import type {
  SeparatedTemplateLines,
  TemplateLine,
  TemplateLinesBulkOperationsResponse,
} from 'pulpe-shared';
import {
  createMockSavingsGoal,
  createMockTemplateLine,
} from '@app/testing/mock-factories';
import {
  TemplateDetailsStore,
  type BudgetTemplateDetailViewModel,
  type TemplateLineDraft,
} from './template-details-store';
import { BudgetTemplatesApi } from '@core/budget-template/budget-templates-api';
import { SavingsGoalApi } from '@core/savings-goal/savings-goal-api';
import { MoneyCache } from '@core/cache/money-cache';
import { settled } from '@app/testing/settled';

describe('TemplateDetailsStore', () => {
  let store: TemplateDetailsStore;
  let mockApi: Partial<BudgetTemplatesApi>;
  let mockSavingsGoalApi: Partial<SavingsGoalApi>;

  const mockTemplate = {
    id: 'template-1',
    name: 'Template 1',
    description: 'Test template',
    isDefault: true,
    createdAt: '2024-01-01T00:00:00.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  };

  const mockTransactions = [
    createMockTemplateLine({
      id: 'line-1',
      name: 'Salary',
      amount: 3000,
      kind: 'income',
      description: '',
    }),
  ];

  const mockDetailViewModel: BudgetTemplateDetailViewModel = {
    template: mockTemplate,
    transactions: mockTransactions,
    separatedAccounts: [],
  };

  const mockGoals = [createMockSavingsGoal({ name: 'Vacances' })];

  beforeEach(() => {
    mockApi = {
      getById$: vi
        .fn()
        .mockReturnValue(of({ data: mockTemplate, success: true })),
      getTemplateTransactions$: vi.fn().mockReturnValue(
        of({
          data: mockTransactions,
          separatedAccounts: [],
          success: true,
        }),
      ),
    };
    mockSavingsGoalApi = {
      getAll$: vi.fn().mockReturnValue(
        of({
          data: mockGoals,
          success: true,
        }),
      ),
    };

    TestBed.configureTestingModule({
      providers: [
        TemplateDetailsStore,
        { provide: BudgetTemplatesApi, useValue: mockApi },
        { provide: SavingsGoalApi, useValue: mockSavingsGoalApi },
      ],
    });

    store = TestBed.inject(TemplateDetailsStore);
  });

  it('has nothing to show before a template is chosen', () => {
    expect(store.isLoading()).toBe(false);
    expect(store.templateDetails()).toBeNull();
    expect(store.template()).toBeNull();
    expect(store.templateLines()).toEqual([]);
  });

  it('loads the chosen template and its lines', async () => {
    store.initializeTemplateId('template-1');
    await settled();

    expect(mockApi.getById$).toHaveBeenCalledWith('template-1');
    expect(mockApi.getTemplateTransactions$).toHaveBeenCalledWith('template-1');
    expect(store.templateDetails()).toEqual(mockDetailViewModel);
    expect(store.template()).toEqual(mockTemplate);
    expect(store.templateLines()).toEqual(mockTransactions);
  });

  it('asks the server for the template again on reload', async () => {
    store.initializeTemplateId('template-1');
    await settled();

    store.reloadTemplateDetails();
    await settled();

    expect(mockApi.getById$).toHaveBeenCalledTimes(2);
  });

  describe('separatedAccounts', () => {
    it('keeps the sections out of the budget totals', async () => {
      const section = {
        accountId: 'chantier',
        accountName: 'Chantier Dupont',
        lines: [
          {
            ...mockTransactions[0],
            id: 'sep-1',
            amount: 9000,
            accountId: 'chantier',
          },
        ],
      };
      (
        mockApi.getTemplateTransactions$ as ReturnType<typeof vi.fn>
      ).mockReturnValue(
        of({
          data: mockTransactions,
          separatedAccounts: [section],
          success: true,
        }),
      );
      store.initializeTemplateId('template-1');
      await settled();

      expect(store.separatedAccounts()).toEqual([section]);
      expect(store.totals().income).toBe(3000);
    });
  });

  describe('savingsGoalNameById', () => {
    it('loads the shared list once on a cold cache and maps names by id', async () => {
      await settled();

      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();
      expect(store.savingsGoalNameById()).toEqual(
        new Map([['goal-1', 'Vacances']]),
      );
    });

    it('does not request goals again when the shared cache is warm', async () => {
      await settled();
      (mockSavingsGoalApi.getAll$ as ReturnType<typeof vi.fn>).mockClear();

      const warmStore = TestBed.runInInjectionContext(
        () => new TemplateDetailsStore(),
      );
      await settled();

      expect(mockSavingsGoalApi.getAll$).not.toHaveBeenCalled();
      expect(warmStore.savingsGoalNameById().get('goal-1')).toBe('Vacances');
    });

    it('reacts to a cached rename without an extra request', async () => {
      await settled();
      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();

      TestBed.inject(MoneyCache).set(
        ['savings-goals', 'list'],
        [{ ...mockGoals[0], name: 'Voyage au Japon' }],
      );

      expect(store.savingsGoalNameById().get('goal-1')).toBe('Voyage au Japon');
      expect(mockSavingsGoalApi.getAll$).toHaveBeenCalledOnce();
    });
  });
});

describe('TemplateDetailsStore line writes', () => {
  const TEMPLATE_ID = 'template-1';
  const SEPARATED_ID = 'chantier';
  const input: TemplateLineDraft = {
    name: 'Groceries',
    amount: 400,
    kind: 'expense',
  };

  let store: TemplateDetailsStore;
  let getLines$: ReturnType<typeof vi.fn>;
  let bulk$: ReturnType<typeof vi.fn>;

  const createLine = (overrides: Partial<TemplateLine> = {}) =>
    createMockTemplateLine({
      id: 'line-1',
      templateId: TEMPLATE_ID,
      name: 'Salary',
      amount: 3000,
      kind: 'income',
      ...overrides,
    });

  const answer = (
    data: Partial<TemplateLinesBulkOperationsResponse['data']>,
  ): Observable<TemplateLinesBulkOperationsResponse> =>
    of({
      success: true,
      data: {
        created: [],
        updated: [],
        deleted: [],
        propagation: null,
        ...data,
      },
    });

  const lineIds = () => store.templateLines().map((line) => line.id);
  const sent = (call: number) => bulk$.mock.calls[call][1];

  async function open(
    lines: TemplateLine[] = [createLine()],
    separatedAccounts: SeparatedTemplateLines[] = [],
  ): Promise<void> {
    getLines$ = vi.fn(() =>
      of({ data: lines, separatedAccounts, success: true }),
    );
    bulk$ = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        TemplateDetailsStore,
        {
          provide: BudgetTemplatesApi,
          useValue: {
            getById$: (id: string) => of({ data: { id, name: 'Mois type' } }),
            getTemplateTransactions$: getLines$,
            bulkOperationsTemplateLines$: bulk$,
          },
        },
        {
          provide: SavingsGoalApi,
          useValue: { getAll$: () => of({ data: [] }) },
        },
      ],
    });
    store = TestBed.inject(TemplateDetailsStore);
    store.initializeTemplateId(TEMPLATE_ID);
    await settled();
  }

  it('should keep a late response out of the next template', async () => {
    await open();
    const response = new Subject<TemplateLinesBulkOperationsResponse>();
    bulk$.mockReturnValue(response);
    const write = store.createLine(input, false);
    store.initializeTemplateId('other');
    await settled();
    answer({ created: [createLine({ id: 'late' })] }).subscribe(response);
    await write;
    expect(lineIds()).toEqual(['line-1']);
  });

  it('shows a new line at once, then under the id the server gave it', async () => {
    await open();
    const response = new Subject<TemplateLinesBulkOperationsResponse>();
    bulk$.mockReturnValue(response);

    const write = store.createLine(input, false);

    expect(store.templateLines()).toHaveLength(2);
    expect(store.templateLines()[1]).toMatchObject({
      templateId: TEMPLATE_ID,
      name: 'Groceries',
      amount: 400,
      recurrence: 'fixed',
    });

    answer({ created: [createLine({ id: 'line-new' })] }).subscribe(response);
    await write;

    expect(lineIds()).toEqual(['line-1', 'line-new']);
  });

  it('settles each of two lines added one after the other', async () => {
    await open();
    const first = new Subject<TemplateLinesBulkOperationsResponse>();
    const second = new Subject<TemplateLinesBulkOperationsResponse>();
    bulk$.mockReturnValueOnce(first).mockReturnValueOnce(second);

    const writes = [
      store.createLine(input, false),
      store.createLine(input, false),
    ];
    answer({ created: [createLine({ id: 'line-a' })] }).subscribe(first);
    answer({ created: [createLine({ id: 'line-b' })] }).subscribe(second);
    await Promise.all(writes);

    expect(lineIds()).toEqual(['line-1', 'line-a', 'line-b']);
  });

  it('sends the propagation choice, gives its result back and ages the months it reached', async () => {
    await open();
    const cache = TestBed.inject(MoneyCache);
    cache.set(['budget', 'list'], []);
    const propagation = {
      mode: 'propagate' as const,
      affectedBudgetIds: ['budget-1', 'budget-2'],
      affectedBudgetsCount: 2,
    };
    bulk$.mockReturnValue(answer({ propagation }));

    expect(await store.createLine(input, true)).toEqual(propagation);

    expect(sent(0).propagateToBudgets).toBe(true);
    expect(cache.get(['budget', 'list'])?.fresh).toBe(false);
  });

  it('sends a target or an account only when the form carries one, null included', async () => {
    await open();
    bulk$.mockReturnValue(answer({}));

    await store.createLine(input, false);
    await store.createLine(
      { ...input, kind: 'saving', assetId: 'asset-1' },
      false,
    );
    await store.updateLine('line-1', input, false);
    await store.updateLine('line-1', { ...input, assetId: null }, false);
    await store.updateLine('line-1', { ...input, accountId: 'livret' }, true);

    expect(sent(0).create[0]).not.toHaveProperty('assetId');
    expect(sent(1).create[0].assetId).toBe('asset-1');
    expect(sent(2).update[0]).not.toHaveProperty('assetId');
    expect(sent(2).update[0]).not.toHaveProperty('accountId');
    expect(sent(3).update[0].assetId).toBeNull();
    expect(sent(4).update[0].accountId).toBe('livret');
    expect(sent(4).propagateToBudgets).toBe(true);
  });

  it('replaces an edited line where it stands, with what the server saved', async () => {
    await open([createLine({ id: 'line-a' }), createLine({ id: 'line-b' })]);
    const saved = createLine({ id: 'line-a', name: 'Renamed', amount: 150 });
    bulk$.mockReturnValue(answer({ updated: [saved] }));

    await store.updateLine('line-a', { ...input, amount: 150 }, false);

    expect(lineIds()).toEqual(['line-a', 'line-b']);
    expect(store.templateLines()[0]).toEqual(saved);
  });

  it('puts a created separated line in its section, outside the budget lines', async () => {
    await open([createLine()], [separatedSection()]);
    bulk$.mockReturnValue(
      answer({
        created: [createLine({ id: 'line-new', accountId: SEPARATED_ID })],
      }),
    );

    await store.createLine({ ...input, accountId: SEPARATED_ID }, false);

    expect(lineIds()).toEqual(['line-1']);
    expect(store.separatedAccounts()[0].lines.map((line) => line.id)).toEqual([
      'sep-1',
      'line-new',
    ]);
  });

  it('moves a line out of its section when its account becomes a budget one', async () => {
    await open([createLine()], [separatedSection()]);
    bulk$.mockReturnValue(
      answer({ updated: [createLine({ id: 'sep-1', accountId: null })] }),
    );

    await store.updateLine('sep-1', { ...input, accountId: null }, false);

    expect(lineIds()).toEqual(['line-1', 'sep-1']);
    expect(store.separatedAccounts()).toEqual([]);
  });

  it('removes a line at once', async () => {
    await open([createLine({ id: 'line-a' }), createLine({ id: 'line-b' })]);
    const response = new Subject<TemplateLinesBulkOperationsResponse>();
    bulk$.mockReturnValue(response);

    const write = store.deleteLine('line-b', false);
    expect(lineIds()).toEqual(['line-a']);

    answer({ deleted: ['line-b'] }).subscribe(response);
    await write;
    expect(lineIds()).toEqual(['line-a']);
  });

  it.each([
    ['create', () => store.createLine(input, false)],
    ['update', () => store.updateLine('line-1', input, false)],
    ['delete', () => store.deleteLine('line-1', false)],
  ])(
    'shows the lines of the server again after a refused %s',
    async (_, write) => {
      await open();
      bulk$.mockReturnValue(throwError(() => new Error('boom')));

      await expect(write()).rejects.toThrow('boom');
      await settled();

      expect(getLines$).toHaveBeenCalledTimes(2);
      expect(store.templateLines()).toEqual([createLine()]);
    },
  );

  function separatedSection(): SeparatedTemplateLines {
    return {
      accountId: SEPARATED_ID,
      accountName: 'Chantier Dupont',
      lines: [createLine({ id: 'sep-1', accountId: SEPARATED_ID })],
    };
  }
});
