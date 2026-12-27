import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test';
import { periodIndex } from 'pulpe-shared';
import { aBudgetLineRow, aBudgetRow, aTransactionRow } from '@/test/builders';
import { writeKeyEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { SupabaseBudgetRepository } from './supabase-budget.repository';

function setup(
  tables: Parameters<typeof fakeSupabase>[0],
  payDayOfMonth: number | null = null,
) {
  const user = createMockAuthenticatedUser({ id: 'user-1', payDayOfMonth });
  return new SupabaseBudgetRepository(
    fakeSupabase(tables, user).provider,
    writeKeyEncryption(),
  );
}

const goal = (
  id: string,
  startDate: string | null,
  targetDate: string | null,
) => ({
  id,
  created_at: '2026-01-01T00:00:00Z',
  start_date: startDate,
  target_date: targetDate,
});

describe('SupabaseBudgetRepository', () => {
  // The interval of a goal starts at the current period at the earliest.
  beforeAll(() => setSystemTime(new Date('2026-07-15T12:00:00Z')));
  afterAll(() => setSystemTime());

  describe.each(['fetchBudgetById', 'fetchBudgetData'] as const)(
    '%s',
    (read) => {
      it.each([
        // A saturated PostgREST cancels the read: answering 404 would tell the
        // user that a budget which exists is gone.
        ['57014', 500, 'ERR_BUDGET_FETCH_FAILED', pgError('57014'), '57014'],
        ['no row', 404, 'ERR_BUDGET_NOT_FOUND', row(null), undefined],
      ])(
        'when the database answers %s, refuses with %i %s',
        async (_, status, code, answer, cause) => {
          const repo = setup({
            monthly_budget: [query(answer)],
            budget_line: [query()],
            transaction: [query()],
            asset: [query()],
          });

          const error = await repo[read]('budget-1', 'user-1').catch(
            (caught) => caught,
          );

          expect(error).toMatchObject({ status, code });
          expect(error.cause?.code).toBe(cause);
        },
      );
    },
  );

  it('fetchBudgetById reads the budget of the user', async () => {
    const read = query(row(aBudgetRow({ ending_balance: 'enc:250' })));
    const repo = setup({ monthly_budget: [read] });

    expect(await repo.fetchBudgetById('budget-1', 'user-1')).toMatchObject({
      id: 'budget-1',
      endingBalance: 250,
    });
    expect(read.argsOf('eq')).toEqual([
      ['id', 'budget-1'],
      ['user_id', 'user-1'],
    ]);
  });

  describe('generation from a template', () => {
    const BUDGET_ID = '9c8b7a65-4d3e-4210-8f7e-6d5c4b3a2918';
    const OTHER_BUDGET_ID = '3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a';
    const TEMPLATE_ID = '2b7c1e90-5d4a-4f31-9c8b-6e5d4c3b2a19';
    // With a pay day on the 27th, 12.10.2026 belongs to the period 10/2026.
    const OVERDUE = goal('overdue', null, '2026-10-12');
    const FROM_NOVEMBER = goal('from-november', '2026-11-01', null);
    const created = (id: string, month: number) =>
      aBudgetRow({
        id,
        month,
        user_id: 'f1f0c5d6-9b3a-4c2e-8d7f-1a2b3c4d5e6f',
        template_id: TEMPLATE_ID,
      });
    const NOVEMBER = {
      userId: 'user-1',
      templateId: TEMPLATE_ID,
      periods: [{ month: 11, year: 2026, description: 'Budget 11/2026' }],
    };
    const TWO_MONTHS = {
      userId: 'user-1',
      templateId: TEMPLATE_ID,
      startMonth: 10,
      startYear: 2026,
      count: 2,
    };

    it.each([
      ['leaves out a goal whose last period is over', OVERDUE, true],
      // The deadline period still contributes (docs/SAVINGS.md §4.2, formula 5).
      [
        'keeps a goal in the period of its deadline',
        goal('g', null, '2026-11-12'),
        false,
      ],
      ['keeps a goal without a date', goal('g', null, null), false],
      [
        'leaves out a goal that has not started',
        goal('g', '2026-12-01', null),
        true,
      ],
    ])('%s (PUL-311)', async (_, aGoal, isLeftOut) => {
      const create = query(row({ budgets: [created(BUDGET_ID, 11)] }));
      const repo = setup(
        {
          savings_goal: [query(row([aGoal]))],
          'rpc:create_budgets_from_template': [create],
        },
        27,
      );

      await repo.createBudgetsFromTemplate(NOVEMBER);

      expect(create.argsOf('rpc')).toMatchObject([
        [
          {
            p_excluded_savings_goal_ids_by_period: {
              '11/2026': isLeftOut ? [aGoal.id] : [],
            },
          },
        ],
      ]);
    });

    it('creates every period in one RPC, the goals read once for the user', async () => {
      const goals = query(row([OVERDUE, FROM_NOVEMBER]));
      const create = query(
        row({
          budgets: [created(OTHER_BUDGET_ID, 10), created(BUDGET_ID, 11)],
        }),
      );
      const repo = setup(
        {
          savings_goal: [goals],
          'rpc:create_budgets_from_template': [create],
        },
        27,
      );
      const periods = [
        { month: 10, year: 2026, description: 'Budget 10/2026' },
        ...NOVEMBER.periods,
      ];

      const budgets = await repo.createBudgetsFromTemplate({
        ...NOVEMBER,
        periods,
      });

      expect(goals.calls.slice(1)).toEqual([['eq', ['user_id', 'user-1']]]);
      expect(create.argsOf('rpc')).toEqual([
        [
          {
            p_user_id: 'user-1',
            p_template_id: TEMPLATE_ID,
            p_periods: periods,
            p_excluded_savings_goal_ids_by_period: {
              '10/2026': ['from-november'],
              '11/2026': ['overdue'],
            },
          },
        ],
      ]);
      expect(budgets).toMatchObject([
        { id: OTHER_BUDGET_ID, month: 10 },
        { id: BUDGET_ID, month: 11 },
      ]);
    });

    it('refuses a malformed answer of the creation', async () => {
      const repo = setup({
        savings_goal: [query()],
        'rpc:create_budgets_from_template': [
          query(row({ budgets: [{ id: BUDGET_ID }] })),
        ],
      });

      await expect(
        repo.createBudgetsFromTemplate(NOVEMBER),
      ).rejects.toMatchObject({ code: 'ERR_BUDGET_CREATE_FAILED' });
    });

    it('reads and creates nothing for no period', async () => {
      const repo = setup({});

      expect(
        await repo.createBudgetsFromTemplate({ ...NOVEMBER, periods: [] }),
      ).toEqual([]);
    });

    it('generates the missing months in one RPC, the goals read once', async () => {
      const generate = query(
        row({
          budgets: [created(BUDGET_ID, 10)],
          skipped_months: [{ month: 11, year: 2026 }],
        }),
      );
      const repo = setup(
        {
          savings_goal: [query(row([OVERDUE, FROM_NOVEMBER]))],
          'rpc:create_budgets_from_template': [generate],
        },
        27,
      );

      expect(
        await repo.generateBudgetsFromTemplateAtomically(TWO_MONTHS),
      ).toEqual({
        createdBudgetIds: [BUDGET_ID],
        skippedMonths: [{ month: 11, year: 2026 }],
      });
      expect(generate.argsOf('rpc')).toEqual([
        [
          {
            p_user_id: 'user-1',
            p_template_id: TEMPLATE_ID,
            p_periods: [
              { month: 10, year: 2026, description: 'Budget 10/2026' },
              ...NOVEMBER.periods,
            ],
            p_excluded_savings_goal_ids_by_period: {
              '10/2026': ['from-november'],
              '11/2026': ['overdue'],
            },
            p_skip_existing: true,
          },
        ],
      ]);
    });

    // The ids of the months already created are logged: they are what a support
    // request needs to find them.
    it.each([
      ['no list of skipped months', undefined, {}],
      ['an impossible month', [{ month: 13, year: 2026 }], {}],
      ['a key nobody expects', [], { extra: true }],
      ['a budget without its fields', [], { budgets: [{ id: BUDGET_ID }] }],
    ])('refuses a generation answering %s', async (_, skipped, more) => {
      const repo = setup({
        savings_goal: [query()],
        'rpc:create_budgets_from_template': [
          query(
            row({
              budgets: [created(BUDGET_ID, 10)],
              skipped_months: skipped,
              ...more,
            }),
          ),
        ],
      });

      await expect(
        repo.generateBudgetsFromTemplateAtomically(TWO_MONTHS),
      ).rejects.toMatchObject({
        code: 'ERR_BUDGET_GENERATE_FAILED',
        loggingContext: { createdBudgetIds: [BUDGET_ID] },
      });
    });

    it('keeps the database error of a failed generation as its cause', async () => {
      const repo = setup({
        savings_goal: [query()],
        'rpc:create_budgets_from_template': [query(pgError('XX000'))],
      });

      await expect(
        repo.generateBudgetsFromTemplateAtomically(TWO_MONTHS),
      ).rejects.toMatchObject({
        code: 'ERR_BUDGET_GENERATE_FAILED',
        cause: { code: 'XX000' },
        loggingContext: { operation: 'generateBudgetsFromTemplateAtomically' },
      });
    });
  });

  describe('periodsOutsideInterval (PUL-312, PUL-314)', () => {
    const PERIODS = [
      { id: 'october', month: 10, year: 2026 },
      { id: 'november', month: 11, year: 2026 },
      { id: 'january', month: 1, year: 2027 },
    ];

    it('answers for each goal, whatever its status, the budgets out of its interval', async () => {
      const read = query(
        row([
          goal('october-only', '2026-10-01', '2026-10-12'),
          goal('until-november', null, '2026-11-12'),
          goal('from-november', '2026-11-01', null),
        ]),
      );
      const repo = setup({ savings_goal: [read] }, 27);

      const exclusions = await repo.periodsOutsideInterval(
        ['october-only', 'until-november', 'october-only', 'from-november'],
        PERIODS,
      );

      expect(exclusions).toEqual(
        new Map([
          ['october-only', ['november', 'january']],
          ['until-november', ['january']],
          ['from-november', ['october']],
        ]),
      );
      expect(read.calls.slice(1)).toEqual([
        ['eq', ['user_id', 'user-1']],
        ['in', ['id', ['october-only', 'until-november', 'from-november']]],
      ]);
    });

    it.each([
      ['no goal', [], PERIODS],
      ['no budget', ['goal-1'], []],
    ])('reads nothing for %s', async (_, goalIds, periods) => {
      const repo = setup({});

      expect(await repo.periodsOutsideInterval(goalIds, periods)).toEqual(
        new Map(),
      );
    });
  });

  it('fetchBudgetData answers the budget with its lines and movements, decrypted', async () => {
    const lines = query(
      row([
        aBudgetLineRow({
          id: 'announced-withdrawal',
          kind: 'income',
          amount: 'enc:300',
          spread_group_id: 'spread-1',
          // Without its goal, the detail serves the forecast of a withdrawal
          // as an ordinary income (PUL-329).
          source_savings_goal_id: 'goal-1',
          source_savings_goal_name: 'Vacances',
        }),
      ]),
    );
    const movements = query(
      row([
        aTransactionRow({
          id: 'withdrawal',
          kind: 'income',
          amount: 'enc:3000',
          asset_id: 'pilier-3a',
          source_savings_goal_id: 'goal-1',
          source_savings_goal_name: 'Vacances',
        }),
      ]),
    );
    const budget = query(row(aBudgetRow()));
    const repo = setup({
      monthly_budget: [budget],
      budget_line: [lines],
      transaction: [movements],
      asset: [query()],
    });

    const data = await repo.fetchBudgetData('budget-1');

    const goal = {
      sourceSavingsGoalId: 'goal-1',
      sourceSavingsGoalName: 'Vacances',
    };
    expect(data).toMatchObject({
      budget: { id: 'budget-1' },
      budgetLines: [
        {
          id: 'announced-withdrawal',
          amount: 300,
          spreadGroupId: 'spread-1',
          ...goal,
        },
      ],
      transactions: [
        { id: 'withdrawal', amount: 3000, assetId: 'pilier-3a', ...goal },
      ],
      accounts: [],
    });
    expect(budget.argsOf('eq')).toEqual([['id', 'budget-1']]);
    for (const { argsOf } of [lines, movements]) {
      expect(argsOf('in')).toEqual([['budget_id', ['budget-1']]]);
      expect(argsOf('range')).toEqual([[0, 999]]);
    }
    // Every line of a new budget shares its `created_at`: without the second key
    // the list reshuffled each time a line was checked.
    expect(lines.argsOf('order')).toEqual([
      ['created_at', { ascending: false }],
      ['id', { ascending: true }],
    ]);
    expect(movements.argsOf('order')).toEqual([
      ['transaction_date', { ascending: false }],
      ['id', { ascending: true }],
    ]);
  });

  it('persistEndingBalance writes the balance encrypted', async () => {
    const update = query();
    const repo = setup({ monthly_budget: [update] });

    await repo.persistEndingBalance('budget-1', 42);

    expect(update.calls as unknown[]).toEqual([
      ['update', [{ ending_balance: 'enc:42' }]],
      ['eq', ['id', 'budget-1']],
    ]);
  });

  it('getExistingPeriods maps the months that have a budget to its id, asking nothing for no month', async () => {
    const read = query(row([{ id: 'dec', month: 12, year: 2026 }]));
    const repo = setup({ monthly_budget: [read] });

    expect(await repo.getExistingPeriods('user-1', [])).toEqual(new Map());
    expect(
      await repo.getExistingPeriods('user-1', [
        { month: 12, year: 2026 },
        { month: 1, year: 2027 },
      ]),
    ).toEqual(new Map([[periodIndex({ month: 12, year: 2026 }), 'dec']]));
    expect(read.argsOf('or')).toEqual([
      ['and(month.eq.12,year.eq.2026),and(month.eq.1,year.eq.2027)'],
    ]);
  });

  describe('fetchDeletionLinkRows', () => {
    it('reads the links of the lines and movements of this budget', async () => {
      const lines = query(
        row([
          {
            id: 'line-1',
            spreadGroupId: 'spread-1',
            savingsGoalId: null,
            savingsWithdrawalGroupId: null,
            sourceSavingsGoalId: null,
          },
        ]),
      );
      const movements = query(
        row([{ budgetLineId: 'line-1', sourceSavingsGoalId: 'goal-1' }]),
      );
      const repo = setup({ budget_line: [lines], transaction: [movements] });

      expect(await repo.fetchDeletionLinkRows('budget-1')).toEqual({
        lines: [
          {
            id: 'line-1',
            spreadGroupId: 'spread-1',
            savingsGoalId: null,
            savingsWithdrawalGroupId: null,
            sourceSavingsGoalId: null,
          },
        ],
        movements: [{ budgetLineId: 'line-1', sourceSavingsGoalId: 'goal-1' }],
      });
      const paged = [
        ['in', ['budget_id', ['budget-1']]],
        ['order', ['id', { ascending: true }]],
        ['range', [0, 999]],
      ];
      expect(lines.calls as unknown[]).toEqual([
        [
          'select',
          [
            'id, spreadGroupId:spread_group_id, savingsGoalId:savings_goal_id, savingsWithdrawalGroupId:savings_withdrawal_group_id, sourceSavingsGoalId:source_savings_goal_id',
          ],
        ],
        ...paged,
      ]);
      expect(movements.calls as unknown[]).toEqual([
        [
          'select',
          [
            'budgetLineId:budget_line_id, sourceSavingsGoalId:source_savings_goal_id',
          ],
        ],
        ...paged,
      ]);
    });

    it('refuses a failed read with ERR_BUDGET_FETCH_FAILED', async () => {
      const repo = setup({
        budget_line: [query(pgError('57014'))],
        transaction: [query()],
      });

      await expect(
        repo.fetchDeletionLinkRows('budget-1'),
      ).rejects.toMatchObject({
        code: 'ERR_BUDGET_FETCH_FAILED',
        cause: { code: '57014' },
      });
    });
  });
});
