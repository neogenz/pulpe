import { describe, it, expect } from 'bun:test';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { fakeEncryption } from '@/test/fake-encryption';
import { buildDemoRows } from '../../domain/demo-rows';
import { SupabaseDemoRepository } from './supabase-demo.repository';

type Row = Record<string, unknown>;
type Answer = { data: Row[] | null; error: object | null };

/** Records every write; `refusals` replaces the answer of a step such as `insert savings_goal`. */
function setup({
  tags = [],
  refusals = {},
}: { tags?: Row[]; refusals?: Record<string, Answer> } = {}) {
  const rows = buildDemoRows('user-1', new Date(2026, 5, 15, 12));
  const steps: string[] = [];
  const written: Record<string, Row[]> = {};
  const links: { table: string; values: Row; ids: string[] }[] = [];
  const owners: unknown[][] = [];
  const answerTo = (step: string, data: Row[]): Answer => {
    steps.push(step);
    return refusals[step] ?? { data, error: null };
  };
  const supabase = {
    from: (table: string) => ({
      insert: (inserted: Row[]) => {
        written[table] = inserted;
        const answer = Promise.resolve(
          answerTo(
            `insert ${table}`,
            inserted.map((row, i) => ({ id: `${table}-${i}`, ...row })),
          ),
        );
        return Object.assign(answer, { select: () => answer });
      },
      select: () => ({
        eq: async (...filter: unknown[]) => {
          owners.push(filter);
          return answerTo(`select ${table}`, tags);
        },
      }),
      update: (values: Row) => ({
        in: async (_column: string, ids: string[]) => {
          links.push({ table, values, ids });
          return answerTo(`update ${table}`, []);
        },
      }),
    }),
  };
  const repo = new SupabaseDemoRepository(
    { client: supabase } as unknown as AuthenticatedSupabaseProvider,
    fakeEncryption({
      ensureDemoUserDEK: async () => Buffer.alloc(32),
      encryptAmount: (amount: number) => {
        if (steps.length) throw new Error('encrypted after an await');
        return `enc-${amount}`;
      },
    }),
  );
  const seed = () => repo.insertAll('user-1', rows);
  return { rows, steps, written, links, owners, seed };
}

const MONTHS = [
  'insert template',
  'insert template_line',
  'insert monthly_budget',
  'insert budget_line',
  'insert transaction',
  'select tag',
  'insert tag',
  'insert transaction_tag',
];
const GOALS = [
  'insert savings_goal',
  'update budget_line',
  'update budget_line',
  'update template_line',
];

describe('SupabaseDemoRepository', () => {
  it('writes the parents first and the goals last', async () => {
    const { steps, seed } = setup();

    await seed();

    expect(steps).toEqual([...MONTHS, ...GOALS]);
  });

  it('encrypts every amount before the first write and leaves the rest as built', async () => {
    const { rows, written, seed } = setup();

    await seed();

    const unlinked = (row: Row & { amount: number }) => ({
      ...row,
      amount: `enc-${row.amount}`,
      savings_goal_id: null,
    });
    expect(written.template_line).toEqual(rows.templateLines.map(unlinked));
    expect(written.budget_line).toEqual(rows.budgetLines.map(unlinked));
    expect(written.transaction).toEqual(
      rows.transactions.map((tx) => ({ ...tx, amount: `enc-${tx.amount}` })),
    );
    expect(written.savings_goal).toEqual(
      rows.savingsGoals.map((goal) => ({
        ...goal,
        target_amount: `enc-${goal.target_amount}`,
        initial_amount: `enc-${goal.initial_amount}`,
      })),
    );
    expect(written.monthly_budget).toEqual(rows.budgets);
  });

  it('points the lines at the goal they feed', async () => {
    const { rows, links, seed } = setup();

    await seed();

    for (const [table, lines] of [
      ['budget_line', rows.budgetLines],
      ['template_line', rows.templateLines],
    ] as const) {
      const linked = links
        .filter((link) => link.table === table)
        .flatMap(({ values, ids }) =>
          ids.map((id) => [id, values.savings_goal_id]),
        );
      expect(new Map(linked as [string, unknown][])).toEqual(
        new Map(
          lines
            .filter((line) => line.savings_goal_id)
            .map((line) => [line.id, line.savings_goal_id]),
        ),
      );
    }
  });

  it('reuses a tag of the user written in another case or another accent form', async () => {
    const { rows, written, owners, seed } = setup({
      tags: [
        { id: 'own-food', name: 'ALIMENTATION' },
        { id: 'own-health', name: 'sante\u0301' },
      ],
    });

    await seed();

    expect(owners).toEqual([['user_id', 'user-1']]);
    const created = written.tag!.map((tag) => tag.name);
    expect(created).toContain('Restaurants');
    expect(created).not.toContain('Alimentation');
    expect(created).not.toContain('Santé');
    const tagOf = (name: string) =>
      written.transaction_tag![
        rows.transactionTags.findIndex((tag) => tag.tagName === name)
      ]!.tag_id;
    expect(tagOf('Alimentation')).toBe('own-food');
    expect(tagOf('Santé')).toBe('own-health');
    expect(tagOf('Restaurants')).toBe(`tag-${created.indexOf('Restaurants')}`);
  });

  it.each([
    ['insert template', 'insertDemoTemplates'],
    ['insert template_line', 'insertDemoTemplateLines'],
    ['insert monthly_budget', 'insertDemoBudgets'],
    ['insert budget_line', 'insertDemoBudgetLines'],
    ['insert transaction', 'insertDemoTransactions'],
    ['select tag', 'fetchDemoTags'],
    ['insert tag', 'insertDemoTags'],
    ['insert transaction_tag', 'linkDemoTransactionTags'],
    ['insert savings_goal', 'insertDemoSavingsGoals'],
    ['update budget_line', 'linkDemoBudgetLinesToSavingsGoal'],
    ['update template_line', 'linkDemoTemplateLinesToSavingsGoal'],
  ])(
    'stops at %s when it is refused, and names it',
    async (step, operation) => {
      const error = { message: 'refused' };
      const { steps, seed } = setup({
        refusals: { [step]: { data: null, error } },
      });

      await expect(seed()).rejects.toMatchObject({
        code: 'ERR_INTERNAL_SERVER',
        loggingContext: { operation },
        cause: error,
      });
      expect(steps).toEqual(
        [...MONTHS, ...GOALS].slice(0, [...MONTHS, ...GOALS].indexOf(step) + 1),
      );
    },
  );

  it('fails on an insert that answers neither rows nor error', async () => {
    const { seed } = setup({
      refusals: { 'insert budget_line': { data: null, error: null } },
    });

    await expect(seed()).rejects.toMatchObject({
      loggingContext: { operation: 'insertDemoBudgetLines' },
    });
  });
});
