import { describe, expect, it, mock } from 'bun:test';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { aSavingsGoalRow, aTransactionRow } from '@/test/builders';
import { writeKeyEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { SupabaseSavingsGoalRepository } from './supabase-savings-goal.repository';

const user = createMockAuthenticatedUser({ id: 'user-1' });

function setup(
  tables: Parameters<typeof fakeSupabase>[0],
  overrides: Partial<EncryptionPort> = {},
) {
  const encryption = writeKeyEncryption(overrides);
  const repo = new SupabaseSavingsGoalRepository(
    fakeSupabase(tables, user).provider,
    encryption,
  );
  return { repo, encryption };
}

const GOAL_ID = '123e4567-e89b-42d3-a456-426614174001';
const LINE_ID = '123e4567-e89b-42d3-a456-426614174003';
const BUDGET_ID = '123e4567-e89b-42d3-a456-426614174002';
const GOAL_ROW = aSavingsGoalRow({
  name: 'Maison',
  target_amount: 'enc:5000',
  target_date: '2099-01-01',
});

const LEDGER_ROW = {
  ...GOAL_ROW,
  balance_revision: 7,
  lines: [
    {
      id: 'line-1',
      amount: 'enc:500',
      kind: 'saving',
      checked_at: '2026-06-01T00:00:00Z',
      is_manually_adjusted: false,
      monthly_budget: { month: 6, year: 2026 },
      transactions: [
        {
          amount: 'enc:120',
          kind: 'saving',
          checked_at: '2026-06-10T00:00:00Z',
        },
      ],
    },
  ],
  withdrawals: [
    {
      id: 'tx-1',
      budget_id: 'budget-1',
      budget_line_id: 'line-9',
      name: 'Retrait acompte',
      amount: 'enc:800',
      transaction_date: '2026-06-15',
      checked_at: '2026-06-15T10:00:00Z',
      monthly_budget: { month: 6, year: 2026 },
    },
  ],
  planned_withdrawals: [
    {
      id: 'line-7',
      budget_id: 'budget-1',
      name: 'Retrait planifié',
      amount: 'enc:1200',
      is_savings_goal_plan_adjustment: false,
      monthly_budget: { month: 9, year: 2026 },
    },
    {
      id: 'line-8',
      budget_id: 'budget-1',
      name: 'Retrait du plan',
      amount: 'enc:300',
      is_savings_goal_plan_adjustment: true,
      monthly_budget: { month: 10, year: 2026 },
    },
  ],
  plan_withdrawals: [
    { id: 'withdrawal-1', amount: 'enc:4500', month: 11, year: 2026 },
  ],
};

describe('SupabaseSavingsGoalRepository', () => {
  it.each([
    ['findById', 'no row', 404, 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    // A failed read is a server fault, never a lying 404.
    ['findById', '57014', 500, 'ERR_SAVINGS_GOAL_FETCH_FAILED'],
    ['update', 'no row', 404, 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    ['update', '23514', 500, 'ERR_SAVINGS_GOAL_UPDATE_FAILED'],
    ['findLedger', 'no row', 404, 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    ['findLedger', '57014', 500, 'ERR_SAVINGS_GOAL_FETCH_FAILED'],
    ['findLedgers', '42501', 500, 'ERR_SAVINGS_GOAL_FETCH_FAILED'],
    ['findContributions', 'no row', 404, 'ERR_SAVINGS_GOAL_NOT_FOUND'],
    ['findContributions', '57014', 500, 'ERR_SAVINGS_GOAL_FETCH_FAILED'],
    ['findMaterializedPeriods', '57014', 500, 'ERR_SAVINGS_GOAL_FETCH_FAILED'],
  ] as const)(
    '%s, when the database answers %s, refuses with %i %s',
    async (method, answer, status, code) => {
      const sqlState = answer === 'no row' ? undefined : answer;
      const refused = [query(sqlState ? pgError(sqlState) : row(null))];
      const { repo } = setup({
        savings_goal: refused,
        monthly_budget: refused,
      });
      const calls: Record<typeof method, [string, () => Promise<unknown>]> = {
        findById: ['getSavingsGoal', () => repo.findById('goal-1')],
        update: ['updateSavingsGoal', () => repo.update('goal-1', {})],
        findLedger: ['getSavingsGoalLedger', () => repo.findLedger('goal-1')],
        findLedgers: ['listSavingsGoalLedgers', () => repo.findLedgers()],
        findContributions: [
          'findSavingsGoalContributions',
          () => repo.findContributions('goal-1'),
        ],
        findMaterializedPeriods: [
          'findSavingsGoalMaterializedPeriods',
          () => repo.findMaterializedPeriods(),
        ],
      };
      const [operation, call] = calls[method];

      const error = (await call().catch((caught) => caught)) as {
        cause: unknown;
      };

      expect(error).toMatchObject({
        status,
        code,
        loggingContext: { operation },
      });
      expect(error.cause).toEqual(
        sqlState && { code: sqlState, message: sqlState },
      );
    },
  );

  it('findAll reads the goals of the user', async () => {
    const read = query(row([GOAL_ROW]));
    const { repo } = setup({ savings_goal: [read] });

    expect(await repo.findAll()).toMatchObject([{ id: 'goal-1' }]);
    expect(read.argsOf('eq')).toEqual([['user_id', 'user-1']]);
    expect(read.argsOf('order')).toEqual([
      ['created_at', { ascending: false }],
    ]);
  });

  describe('findById', () => {
    it('decrypts the goal of the user', async () => {
      const read = query(row({ ...GOAL_ROW, initial_amount: 'enc:2000' }));
      const { repo } = setup({ savings_goal: [read] });

      expect(await repo.findById('goal-1')).toMatchObject({
        targetAmount: 5000,
        status: 'ACTIVE',
        initialAmount: 2000,
        // Without a conversion the four FX keys are absent from the answer.
        originalTargetAmount: undefined,
        originalCurrency: undefined,
        targetCurrency: undefined,
        exchangeRate: undefined,
      });
      expect(read.argsOf('eq')).toEqual([
        ['id', 'goal-1'],
        ['user_id', 'user-1'],
      ]);
    });

    it('reads the converted target from its own column', async () => {
      const { repo } = setup({
        savings_goal: [
          query(
            row({
              ...GOAL_ROW,
              original_target_amount: 'enc:4800',
              original_currency: 'EUR',
              target_currency: 'CHF',
              exchange_rate: 0.96,
            }),
          ),
        ],
      });

      expect(await repo.findById('goal-1')).toMatchObject({
        originalTargetAmount: 4800,
        originalCurrency: 'EUR',
        targetCurrency: 'CHF',
        exchangeRate: 0.96,
      });
    });

    it('answers an absent target or initial amount as null, never as zero', async () => {
      const { repo } = setup({
        savings_goal: [
          query(
            row({
              ...GOAL_ROW,
              start_date: '2026-08-01',
              target_amount: null,
              target_date: null,
            }),
          ),
        ],
      });

      expect(await repo.findById('goal-1')).toMatchObject({
        startDate: '2026-08-01',
        targetAmount: null,
        targetDate: null,
        initialAmount: null,
      });
    });
  });

  describe('insert', () => {
    it('writes the amounts encrypted, for the user', async () => {
      const insert = query(row(GOAL_ROW));
      const { repo } = setup({ savings_goal: [insert] });

      await repo.insert({
        name: 'Maison',
        targetAmount: 5000,
        targetDate: '2099-01-01',
        status: 'ACTIVE',
        initialAmount: 2000,
      });

      expect(insert.argsOf('insert')).toEqual([
        [
          {
            user_id: 'user-1',
            name: 'Maison',
            start_date: null,
            target_date: '2099-01-01',
            status: 'ACTIVE',
            target_amount: 'enc:5000',
            original_target_amount: null,
            initial_amount: 'enc:2000',
          },
        ],
      ]);
    });

    it('keeps an omitted target as null without encrypting a zero', async () => {
      const insert = query(row({ ...GOAL_ROW, target_amount: null }));
      const { repo, encryption } = setup({ savings_goal: [insert] });

      await repo.insert({ name: 'Matelas', status: 'ACTIVE' });

      expect(insert.argsOf('insert')).toMatchObject([
        [
          {
            start_date: null,
            target_amount: null,
            target_date: null,
            initial_amount: null,
          },
        ],
      ]);
      expect(encryption.encryptAmount).not.toHaveBeenCalled();
    });
  });

  it.each([
    // PATCH 0 erases the starting stock.
    [
      'an initial amount of zero',
      { initialAmount: 0 },
      { initial_amount: 'enc:0' },
    ],
    ['the name alone', { name: 'Maison 2' }, { name: 'Maison 2' }],
    ['a new target', { targetAmount: 6000 }, { target_amount: 'enc:6000' }],
    [
      'no target, nor the currency it was typed in',
      { targetAmount: null },
      {
        target_amount: null,
        original_target_amount: null,
        original_currency: null,
        target_currency: null,
        exchange_rate: null,
      },
    ],
  ])('update writes %s and nothing else', async (_, patch, written) => {
    const update = query(row(GOAL_ROW));
    const { repo, encryption } = setup({ savings_goal: [update] });

    await repo.update('goal-1', patch);

    expect(update.argsOf('update')).toEqual([[written]]);
    expect(update.argsOf('eq')).toEqual([['id', 'goal-1']]);
    expect(encryption.ensureDekFor).toHaveBeenCalledWith(user);
  });

  describe('findLedger', () => {
    it('decrypts every part of the ledger and places it on its period', async () => {
      const read = query(row(LEDGER_ROW));
      const { repo } = setup({ savings_goal: [read] });

      const ledger = await repo.findLedger('goal-1');

      expect(read.argsOf('eq')).toEqual([
        ['user_id', 'user-1'],
        ['lines.kind', 'saving'],
        ['planned_withdrawals.kind', 'income'],
        ['id', 'goal-1'],
      ]);
      expect(ledger.goal).toMatchObject({ id: 'goal-1', targetAmount: 5000 });
      expect(ledger).toMatchObject({
        balanceRevision: 7,
        lines: [
          {
            id: 'line-1',
            amount: 500,
            kind: 'saving',
            checkedAt: '2026-06-01T00:00:00Z',
            isManuallyAdjusted: false,
            month: 6,
            year: 2026,
          },
        ],
        transactions: [
          {
            budgetLineId: 'line-1',
            amount: 120,
            kind: 'saving',
            checkedAt: '2026-06-10T00:00:00Z',
          },
        ],
        withdrawals: [
          {
            transactionId: 'tx-1',
            budgetId: 'budget-1',
            budgetLineId: 'line-9',
            name: 'Retrait acompte',
            transactionDate: '2026-06-15',
            amount: 800,
            checkedAt: '2026-06-15T10:00:00Z',
            month: 6,
            year: 2026,
          },
        ],
        plannedWithdrawals: [
          {
            id: 'line-7',
            budgetId: 'budget-1',
            name: 'Retrait planifié',
            amount: 1200,
            month: 9,
            year: 2026,
            origin: undefined,
          },
          { id: 'line-8', amount: 300, month: 10, origin: 'plan_linked' },
        ],
        planWithdrawals: [
          {
            id: 'withdrawal-1',
            amount: 4500,
            month: 11,
            year: 2026,
            origin: 'plan',
          },
        ],
      });
    });

    it('reads an amount it cannot decrypt as zero', async () => {
      const withdrawals = [
        { ...LEDGER_ROW.withdrawals[0], amount: 'unreadable' },
      ];
      const { repo } = setup({
        savings_goal: [query(row({ ...LEDGER_ROW, withdrawals }))],
      });

      const ledger = await repo.findLedger('goal-1');

      expect(ledger.withdrawals[0].amount).toBe(0);
    });

    it.each([
      ['cut lines', { lines: Array(1000).fill(LEDGER_ROW.lines[0]) }],
      [
        'the cut movements of one line',
        {
          lines: [
            {
              ...LEDGER_ROW.lines[0],
              transactions: Array(1000).fill(
                LEDGER_ROW.lines[0].transactions[0],
              ),
            },
          ],
        },
      ],
      [
        'cut withdrawals',
        { withdrawals: Array(1000).fill(LEDGER_ROW.withdrawals[0]) },
      ],
      [
        'a line without an amount',
        { lines: [{ ...LEDGER_ROW.lines[0], amount: null }] },
      ],
      [
        'a movement without an amount',
        {
          lines: [
            {
              ...LEDGER_ROW.lines[0],
              transactions: [
                { ...LEDGER_ROW.lines[0].transactions[0], amount: null },
              ],
            },
          ],
        },
      ],
      [
        'a withdrawal without an amount',
        { withdrawals: [{ ...LEDGER_ROW.withdrawals[0], amount: null }] },
      ],
    ])('refuses to compute a balance on %s', async (_label, broken) => {
      const { repo } = setup({
        savings_goal: [
          query(row({ ...LEDGER_ROW, ...broken })),
          query(pgError('57014')),
        ],
      });

      await expect(repo.findLedger('goal-1')).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_FETCH_FAILED',
      });
    });
  });

  it('findLedgers reads every goal of the user, newest first', async () => {
    const read = query(
      row([LEDGER_ROW, { ...LEDGER_ROW, id: 'goal-2', lines: [] }]),
    );
    const { repo } = setup({ savings_goal: [read] });

    const ledgers = await repo.findLedgers();

    expect(read.calls.slice(1)).toEqual([
      ['eq', ['user_id', 'user-1']],
      ['eq', ['lines.kind', 'saving']],
      ['eq', ['planned_withdrawals.kind', 'income']],
      ['order', ['id', { referencedTable: 'lines' }]],
      ['order', ['id', { referencedTable: 'lines.transactions' }]],
      ['order', ['id', { referencedTable: 'withdrawals' }]],
      ['order', ['id', { referencedTable: 'planned_withdrawals' }]],
      ['order', ['id', { referencedTable: 'plan_withdrawals' }]],
      ['order', ['created_at', { ascending: false }]],
    ]);
    expect(ledgers.map(({ goal }) => goal.id)).toEqual(['goal-1', 'goal-2']);
    expect(ledgers[1]).toMatchObject({ lines: [], transactions: [] });
  });

  it('findContributions answers each prévision with its movements, oldest month first and newest réels first', async () => {
    const movement = (id: string, amount: string) => ({
      ...aTransactionRow({ id, amount, budget_line_id: 'line-2' }),
      transaction_tag: [{ tag_id: 'tag-1' }],
    });
    const read = query(
      row({
        lines: [
          {
            id: 'line-1',
            name: 'Épargne juin',
            amount: 'enc:500',
            checked_at: '2026-06-01T00:00:00Z',
            monthly_budget: { month: 6, year: 2026 },
            transactions: [],
          },
          {
            id: 'line-2',
            name: 'Épargne mars',
            amount: 'enc:300',
            checked_at: null,
            monthly_budget: { month: 3, year: 2026 },
            transactions: [
              movement('tx-late', 'enc:200'),
              movement('tx-early', 'enc:100'),
            ],
          },
        ],
      }),
    );
    const { repo } = setup({ savings_goal: [read] });

    const [march, june] = await repo.findContributions('goal-1');

    expect(read.calls.slice(1)).toEqual([
      ['eq', ['id', 'goal-1']],
      ['eq', ['user_id', 'user-1']],
      ['eq', ['lines.kind', 'saving']],
      [
        'order',
        [
          'transaction_date',
          { ascending: false, referencedTable: 'lines.transactions' },
        ],
      ],
      ['maybeSingle', []],
    ]);
    expect(march).toMatchObject({
      lineId: 'line-2',
      name: 'Épargne mars',
      amount: 300,
      checkedAt: null,
      budgetMonth: 3,
      budgetYear: 2026,
      transactions: [
        { id: 'tx-late', amount: 200, tagIds: ['tag-1'] },
        { id: 'tx-early', amount: 100, tagIds: ['tag-1'] },
      ],
    });
    // A checked prévision with no réel is still a contribution.
    expect(june).toEqual({
      lineId: 'line-1',
      name: 'Épargne juin',
      amount: 500,
      checkedAt: '2026-06-01T00:00:00Z',
      budgetMonth: 6,
      budgetYear: 2026,
      transactions: [],
    });
  });

  it('findMaterializedPeriods returns the periods of the budgets of the user', async () => {
    const periods = [
      { month: 7, year: 2026 },
      { month: 8, year: 2026 },
    ];
    const read = query(row(periods));
    const { repo } = setup({ monthly_budget: [read] });

    expect(await repo.findMaterializedPeriods()).toEqual(periods);
    expect(read.calls).toEqual([
      ['select', ['month, year']],
      ['eq', ['user_id', 'user-1']],
    ]);
  });

  it('applyPlan encrypts the lines and the withdrawals, a zero withdrawal being removed', async () => {
    const apply = query(
      row({
        updated_lines: [],
        touched_budget_ids: [BUDGET_ID, BUDGET_ID],
      }),
    );
    const { repo, encryption } = setup({
      'rpc:apply_savings_goal_plan_with_destinations': [apply],
    });

    const applied = await repo.applyPlan(
      GOAL_ID,
      [{ budgetLineId: LINE_ID, amount: 123 }],
      24_319,
      [
        { month: 9, year: 2026, amount: -4_500 },
        { month: 10, year: 2026, amount: 0 },
        {
          month: 11,
          year: 2026,
          amount: -300,
          destination: 'linked_income',
        },
      ],
      11,
    );

    expect(applied).toEqual({
      updatedLines: [],
      touchedBudgetIds: [BUDGET_ID],
    });
    expect(encryption.ensureDekFor).toHaveBeenCalledWith(user);
    const goalOnly = { year: 2026, destination: 'goal_only' };
    expect(apply.argsOf('rpc')).toEqual([
      [
        {
          p_goal_id: GOAL_ID,
          p_min_period_index: 24_319,
          p_line_updates: [{ budget_line_id: LINE_ID, amount: 'enc:123' }],
          p_plan_withdrawals: [
            { ...goalOnly, month: 9, amount: 'enc:4500' },
            { ...goalOnly, month: 10, amount: null },
            {
              month: 11,
              year: 2026,
              amount: 'enc:300',
              destination: 'linked_income',
            },
          ],
          p_expected_revision: 11,
        },
      ],
    ]);
  });

  it('reconcileTargetDate encrypts the patch and sends one atomic RPC', async () => {
    const reconcile = query(
      row({
        goal: {
          ...GOAL_ROW,
          id: GOAL_ID,
          name: 'Maison proche',
          target_amount: 'enc:4000',
          target_date: '2030-03-15',
          initial_amount: 'enc:250',
        },
        affected_line_ids: [LINE_ID],
        touched_budget_ids: [BUDGET_ID],
      }),
    );
    const { repo } = setup({
      'rpc:release_savings_goal_lines': [reconcile],
    });
    const patch = {
      name: 'Maison proche',
      targetAmount: 4000,
      targetDate: '2030-03-15',
      initialAmount: 250,
    };

    const result = await repo.reconcileTargetDate(GOAL_ID, {
      patch,
      reconciliation: { mode: 'freeze', budgetLineIds: [LINE_ID] },
      expectedTargetDate: '2030-05-15',
      minPeriodIndex: 24_364,
    });

    expect(reconcile.argsOf('rpc')).toEqual([
      [
        {
          p_goal_id: GOAL_ID,
          p_mode: 'freeze',
          p_budget_line_ids: [LINE_ID],
          p_min_period_index: 24_364,
          p_expected_target_date: '2030-05-15',
          p_goal_patch: {
            name: 'Maison proche',
            target_amount: 'enc:4000',
            target_date: '2030-03-15',
            initial_amount: 'enc:250',
          },
        },
      ],
    ]);
    expect(result).toMatchObject({
      goal: { id: GOAL_ID, ...patch },
      touchedBudgetIds: [BUDGET_ID],
    });
  });

  describe('deletion', () => {
    const TRANSACTION_ID = '123e4567-e89b-42d3-a456-426614174004';
    const OTHER_LINE_ID = '123e4567-e89b-42d3-a456-426614174007';
    const TEMPLATE_ID = '123e4567-e89b-42d3-a456-426614174008';
    const NOW = '2026-07-27T10:00:00+00:00';
    const REVISION = {
      templateLines: [],
      budgetLines: [{ id: LINE_ID, updatedAt: NOW }],
      transactions: [{ id: TRANSACTION_ID, updatedAt: NOW }],
    };
    const line = (lineId: string, over: object = {}) => ({
      lineId,
      name: 'Épargne',
      amount: 'enc:500',
      recurrence: 'fixed',
      checkedAt: null,
      updatedAt: NOW,
      account_id: null,
      monthly_budget: { budgetId: BUDGET_ID, month: 7, year: 2026 },
      transactions: [],
      ...over,
    });
    const withdrawal = {
      transactionId: '123e4567-e89b-42d3-a456-426614174005',
      budgetId: BUDGET_ID,
      name: 'Retrait Voyage',
      transactionDate: NOW,
      amount: 'enc:300',
    };
    const impactOf = (
      goal: object | Parameters<typeof query>[0],
      encryption: Partial<EncryptionPort> = {},
    ) => {
      const read = query(
        typeof goal === 'function'
          ? (goal as Parameters<typeof query>[0])
          : row({
              id: GOAL_ID,
              templateLines: [],
              lines: [],
              withdrawals: [],
              ...goal,
            }),
      );
      const { repo } = setup({ savings_goal: [read] }, encryption);
      return { read, impact: repo.getDeletionImpact(GOAL_ID) };
    };

    it('decrypts the complete preview, computes its totals and its revision', async () => {
      const transaction = {
        id: TRANSACTION_ID,
        budgetId: BUDGET_ID,
        budgetLineId: LINE_ID,
        name: 'Virement',
        amount: 'enc:200',
        kind: 'saving' as const,
        transactionDate: NOW,
        checkedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
        originalAmount: null,
        originalCurrency: null,
        targetCurrency: null,
        exchangeRate: null,
      };
      const { read, impact } = impactOf({
        templateLines: [
          {
            lineId: OTHER_LINE_ID,
            name: 'Épargne du modèle',
            amount: 'enc:450',
            recurrence: 'fixed',
            updatedAt: NOW,
            template: { templateId: TEMPLATE_ID, templateName: 'Mois type' },
          },
        ],
        lines: [line(LINE_ID, { transactions: [transaction] })],
        withdrawals: [withdrawal],
      });

      expect(await impact).toEqual({
        goalId: GOAL_ID,
        summary: {
          templateLineCount: 1,
          templateLineTotal: 450,
          budgetCount: 1,
          budgetLineCount: 1,
          budgetLineTotal: 500,
          transactionCount: 1,
          transactionTotal: 200,
          withdrawalCount: 1,
          withdrawalTotal: 300,
        },
        templateLines: [
          {
            templateId: TEMPLATE_ID,
            templateName: 'Mois type',
            lineId: OTHER_LINE_ID,
            name: 'Épargne du modèle',
            amount: 450,
            recurrence: 'fixed',
            updatedAt: NOW,
          },
        ],
        budgets: [
          {
            budgetId: BUDGET_ID,
            month: 7,
            year: 2026,
            lines: [
              {
                lineId: LINE_ID,
                name: 'Épargne',
                amount: 500,
                recurrence: 'fixed',
                checkedAt: null,
                updatedAt: NOW,
                separated: false,
                transactions: [
                  {
                    ...transaction,
                    amount: 200,
                    sourceSavingsGoalId: null,
                    sourceSavingsGoalName: null,
                    tagIds: [],
                  },
                ],
              },
            ],
          },
        ],
        withdrawals: [{ ...withdrawal, amount: 300 }],
        revision: {
          ...REVISION,
          templateLines: [{ id: OTHER_LINE_ID, updatedAt: NOW }],
        },
      });
      expect(read.argsOf('eq')).toEqual([
        ['id', GOAL_ID],
        ['user_id', 'user-1'],
      ]);
    });

    it('groups the lines by month, the oldest first', async () => {
      const { impact } = impactOf({
        lines: [
          line(LINE_ID, {
            monthly_budget: { budgetId: BUDGET_ID, month: 1, year: 2027 },
          }),
          line(OTHER_LINE_ID, {
            monthly_budget: { budgetId: GOAL_ID, month: 12, year: 2026 },
          }),
        ],
      });

      const { budgets } = await impact;

      expect(
        budgets.map(({ month, year, lines }) => [month, year, lines[0].lineId]),
      ).toEqual([
        [12, 2026, OTHER_LINE_ID],
        [1, 2027, LINE_ID],
      ]);
    });

    it('flags the lines on a separated account', async () => {
      const { impact } = impactOf({
        lines: [
          line(LINE_ID, { account: { separated: true } }),
          line(OTHER_LINE_ID, { account: { separated: false } }),
          line(TRANSACTION_ID, { account: null }),
        ],
      });

      const { budgets } = await impact;

      expect(budgets[0].lines.map((l) => l.separated)).toEqual([
        true,
        false,
        false,
      ]);
    });

    it('keeps the preview readable when one withdrawal amount cannot be decrypted', async () => {
      const { impact } = impactOf({
        withdrawals: [withdrawal, { ...withdrawal, amount: null }],
      });

      const { withdrawals, summary } = await impact;

      expect(withdrawals.map(({ amount }) => amount)).toEqual([300, 0]);
      expect(summary.withdrawalTotal).toBe(300);
    });

    it('answers a missing or foreign goal with SAVINGS_GOAL_NOT_FOUND and its id', async () => {
      const { impact } = impactOf(row(null));

      await expect(impact).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_NOT_FOUND',
        message: expect.stringContaining(GOAL_ID),
        loggingContext: {
          operation: 'getSavingsGoalDeletionImpact',
          entityId: GOAL_ID,
        },
      });
    });

    it('answers a refused read without details, as every read of a goal does', async () => {
      const { impact } = impactOf(pgError('22P02'));

      await expect(impact).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_FETCH_FAILED',
        details: undefined,
      });
    });

    it('refuses to list a part of the lines when the goal changes during pagination', async () => {
      const goal = {
        id: GOAL_ID,
        balance_revision: 1,
        lines: Array.from({ length: 1000 }, () => line(crypto.randomUUID())),
        withdrawals: [],
        templateLines: [],
      };
      const { repo } = setup({
        savings_goal: [
          query(row(goal)),
          query(row({ ...goal, balance_revision: 2, lines: [] })),
        ],
      });
      const impact = repo.getDeletionImpact(GOAL_ID);

      await expect(impact).rejects.toMatchObject({
        code: 'ERR_SAVINGS_GOAL_FETCH_FAILED',
      });
    });

    it('names the field a row lacks', async () => {
      const { impact } = impactOf({
        lines: [line(LINE_ID, { recurrence: undefined })],
      });
      const error = await impact.catch((caught) => caught);

      expect(error.code).toBe('ERR_SAVINGS_GOAL_FETCH_FAILED');
      expect(JSON.stringify(error.loggingContext.validationErrors)).toContain(
        'recurrence',
      );
    });

    it('lets a refused vault key reach the client under its own code', async () => {
      const { impact } = impactOf(
        {},
        {
          getDekFor: mock().mockRejectedValue(
            new BusinessException(
              ERROR_DEFINITIONS.ENCRYPTION_KEY_CHECK_FAILED,
            ),
          ),
        },
      );

      await expect(impact).rejects.toMatchObject({
        code: 'ERR_ENCRYPTION_KEY_CHECK_FAILED',
      });
    });

    it('sends the exact mode and revision, and answers each touched budget once', async () => {
      const apply = query(
        row([{ budget_id: BUDGET_ID }, { budget_id: BUDGET_ID }]),
      );
      const { repo } = setup({ 'rpc:apply_savings_goal_deletion': [apply] });

      expect(
        await repo.applyDeletion(GOAL_ID, {
          mode: 'goal_and_forecasts',
          revision: REVISION,
        }),
      ).toEqual([BUDGET_ID]);
      expect(apply.argsOf('rpc')).toEqual([
        [
          {
            p_goal_id: GOAL_ID,
            p_mode: 'goal_and_forecasts',
            p_revision: REVISION,
          },
        ],
      ]);
    });
  });

  describe('failures of the write RPCs', () => {
    const callers: [
      string,
      string,
      { conflict: string; fallback: string; raised: Record<string, string> },
      (repo: SupabaseSavingsGoalRepository) => Promise<unknown>,
    ][] = [
      [
        'applyDeletion',
        'applySavingsGoalDeletion',
        {
          // Clients reload the deletion preview on this code.
          conflict: 'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED 409',
          fallback: 'ERR_SAVINGS_GOAL_DELETE_FAILED 500',
          raised: {
            'Savings goal deletion impact changed':
              'ERR_SAVINGS_GOAL_DELETION_IMPACT_CHANGED 409',
          },
        },
        (repo) =>
          repo.applyDeletion(GOAL_ID, {
            mode: 'goal_only',
            revision: {
              templateLines: [],
              budgetLines: [],
              transactions: [],
            },
          }),
      ],
      [
        'applyPlan',
        'applySavingsGoalPlan',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_PLAN_APPLY_FAILED 500',
          raised: {
            'Plan line already checked': 'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan line in past period': 'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan withdrawal already realized':
              'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Savings goal balance changed':
              'ERR_SAVINGS_GOAL_PLAN_CONFLICT 409',
            'Plan withdrawal budget missing':
              'ERR_SAVINGS_GOAL_PLAN_MONTH_UNPROVISIONABLE 422',
            'Plan line not linked': 'ERR_SAVINGS_GOAL_PLAN_LINE_INVALID 422',
          },
        },
        (repo) =>
          repo.applyPlan(
            GOAL_ID,
            [{ budgetLineId: LINE_ID, amount: 123 }],
            0,
            [],
            7,
          ),
      ],
      [
        'applyGenerationStop',
        'applySavingsGoalGenerationStop',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_GENERATION_STOP_FAILED 500',
          raised: {
            'Savings goal release conflict':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_CONFLICT 409',
            'Savings goal line not linked':
              'ERR_SAVINGS_GOAL_GENERATION_STOP_LINE_INVALID 422',
          },
        },
        (repo) => repo.applyGenerationStop(GOAL_ID, 'freeze', [LINE_ID], 0),
      ],
      [
        'reconcileTargetDate',
        'reconcileSavingsGoalTargetDate',
        {
          conflict: 'ERR_CONCURRENT_MODIFICATION 409',
          fallback: 'ERR_SAVINGS_GOAL_RECONCILIATION_FAILED 500',
          raised: {
            'Savings goal release conflict':
              'ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT 409',
            'Savings goal line not linked':
              'ERR_SAVINGS_GOAL_RECONCILIATION_CONFLICT 409',
          },
        },
        (repo) =>
          repo.reconcileTargetDate(GOAL_ID, {
            patch: { targetDate: '2030-03-15' },
            reconciliation: { mode: 'freeze', budgetLineIds: [LINE_ID] },
            expectedTargetDate: '2030-05-15',
            minPeriodIndex: 24_364,
          }),
      ],
    ];

    it.each(callers)(
      '%s gives each refusal its own answer and keeps the database error',
      async (_name, operation, { conflict, fallback, raised }, call) => {
        const refusals: [string, string, string][] = [
          ['40P01', 'deadlock detected', conflict],
          ['40001', 'could not serialize access', conflict],
          [
            'P0001',
            'Savings goal access denied',
            'ERR_SAVINGS_GOAL_NOT_FOUND 404',
          ],
          ['P0001', 'Something else', fallback],
          ['08006', 'connection lost', fallback],
          ...Object.entries(raised).map(
            ([message, answer]): [string, string, string] => [
              'P0001',
              message,
              answer,
            ],
          ),
        ];
        for (const [code, message, answer] of refusals) {
          const refused = () => [query(pgError(code, message))];
          const { repo } = setup({
            'rpc:apply_savings_goal_deletion': refused(),
            'rpc:apply_savings_goal_plan_with_destinations': refused(),
            'rpc:release_savings_goal_lines': refused(),
          });
          const error: BusinessException = await call(repo).then(
            () => Promise.reject(new Error(`${message} was accepted`)),
            (caught) => caught,
          );

          expect(`${error.code} ${error.getStatus()}`).toBe(answer);
          expect(error.cause).toEqual({ code, message });
          expect(error.loggingContext).toEqual({
            operation,
            savingsGoalId: GOAL_ID,
          });
        }
      },
    );
  });
});
