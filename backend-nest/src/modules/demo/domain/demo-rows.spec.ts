import { describe, it, expect } from 'bun:test';
import { buildDemoRows, type DemoRows } from './demo-rows';
import { DEMO_SAVINGS_GOAL_SPECS, DEMO_SPREAD_SPEC } from './demo.constants';
import { DEMO_TEMPLATES, type DemoTemplateKey } from './demo-templates';
import { MONTH_TRANSACTION_SPECS } from './demo-transaction-seeds';

const HOUSING = 'Épargne logement';
const EMERGENCY = "Fonds d'urgence";

/** The month a budget is about, comparable across years. */
const period = ({ year, month }: { year: number; month: number }) =>
  year * 12 + month;
const budgetOf = (rows: DemoRows, id: string) =>
  rows.budgets.find((budget) => budget.id === id)!;
const goalNamed = (rows: DemoRows, name: string) =>
  rows.savingsGoals.find((goal) => goal.name === name)!;
const spreadLines = (rows: DemoRows) =>
  rows.budgetLines.filter((line) => line.spread_group_id !== null);

/**
 * One instant per month of the year, so each themed month is in turn closed,
 * current and ahead; then the last half-hour of a UTC month, which a server
 * east of UTC already calls the 1st of the next one.
 */
const INSTANTS = [
  ...Array.from({ length: 12 }, (_, month) => new Date(2026, month, 2, 12)),
  new Date('2026-07-31T22:30:00.000Z'),
];

describe.each(INSTANTS.map((now) => [now.toISOString(), now] as const))(
  'buildDemoRows at %s',
  (_label, now) => {
    const rows = buildDemoRows('user-1', now);
    const current = period({
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    });

    it('gives four templates and twelve months, six of them closed', () => {
      expect(rows.templates).toHaveLength(4);
      expect(rows.templates.filter((t) => t.is_default)).toHaveLength(1);
      expect(rows.budgets.map((budget) => period(budget) - current)).toEqual([
        -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5,
      ]);
    });

    it('fills each month with the lines of its template', () => {
      for (const budget of rows.budgets) {
        const template = rows.templateLines.filter(
          (line) => line.template_id === budget.template_id,
        );
        const month = rows.budgetLines.filter(
          (line) => line.budget_id === budget.id && !line.spread_group_id,
        );

        expect(month.map((line) => line.template_line_id)).toEqual(
          template.map((line) => line.id),
        );
        expect(month.map((line) => [line.name, line.amount])).toEqual(
          template.map((line) => [line.name, line.amount]),
        );
      }
    });

    it('checks every line and movement of the closed months only', () => {
      for (const line of rows.budgetLines) {
        expect(line.checked_at !== null).toBe(
          period(budgetOf(rows, line.budget_id)) < current,
        );
      }
      for (const tx of rows.transactions) {
        expect(tx.checked_at).toBe(
          period(budgetOf(rows, tx.budget_id)) < current
            ? tx.transaction_date
            : null,
        );
      }
    });

    it('dates everything at UTC midnight of its own month', () => {
      const stamps = [
        ...rows.budgetLines.map((l) => [l.budget_id, l.checked_at] as const),
        ...rows.transactions.map(
          (t) => [t.budget_id, t.transaction_date] as const,
        ),
      ];
      for (const [budgetId, iso] of stamps) {
        if (!iso) continue;
        const { year, month } = budgetOf(rows, budgetId);

        expect(iso).toEndWith('T00:00:00.000Z');
        expect(iso).toStartWith(`${year}-${String(month).padStart(2, '0')}-`);
      }
    });

    it('attaches every movement to an envelope of its own month, none after now', () => {
      const lineById = new Map(rows.budgetLines.map((l) => [l.id, l]));

      const started = rows.budgets.filter(
        ({ year, month }) => Date.UTC(year, month - 1, 1) <= now.getTime(),
      );
      expect(new Set(rows.transactions.map((t) => t.budget_id))).toEqual(
        new Set(started.map((budget) => budget.id)),
      );
      for (const tx of rows.transactions) {
        expect(lineById.get(tx.budget_line_id!)?.budget_id).toBe(tx.budget_id);
        expect(new Date(tx.transaction_date) <= now).toBe(true);
      }
    });

    it('tags every movement', () => {
      expect(rows.transactionTags.map((tag) => tag.transactionId)).toEqual(
        rows.transactions.map((tx) => tx.id),
      );
    });

    it('seeds one dated goal, one open-ended and one reached, started with the first month', () => {
      const { year, month } = rows.budgets[0]!;
      const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;

      expect(
        rows.savingsGoals.map((goal) => [
          goal.status,
          goal.target_date !== null,
        ]),
      ).toEqual([
        ['ACTIVE', true],
        ['ACTIVE', false],
        ['COMPLETED', true],
      ]);
      const reached = rows.savingsGoals[2]!;
      expect(reached).toMatchObject({
        initial_amount: 1200,
        target_amount: 1200,
      });
      for (const goal of rows.savingsGoals) {
        expect(goal.start_date).toBe(firstDay);
        expect(goal.created_at).toBe(firstDay);
      }
    });

    it('feeds the housing and emergency goals with the lines of their name, checked ones included', () => {
      const linked = rows.budgetLines.filter((line) => line.savings_goal_id);

      for (const line of rows.budgetLines) {
        const goal =
          line.name === HOUSING
            ? goalNamed(rows, 'Apport logement').id
            : line.name === EMERGENCY
              ? goalNamed(rows, EMERGENCY).id
              : null;
        expect(line.savings_goal_id).toBe(goal);
      }
      expect(linked.some((line) => line.checked_at !== null)).toBe(true);
    });

    it('tags the Mois Type for the open-ended goal only', () => {
      const tagged = rows.templateLines.filter((line) => line.savings_goal_id);

      expect(tagged.map((line) => line.name)).toEqual([EMERGENCY, EMERGENCY]);
      for (const line of tagged) {
        expect(line.savings_goal_id).toBe(goalNamed(rows, EMERGENCY).id);
      }
    });

    it('never links a line past the deadline the database enforces', () => {
      const deadline = goalNamed(rows, 'Apport logement').target_date!;
      const last = rows.budgets.at(-1)!;

      expect(new Date(last.year, last.month - 1) <= new Date(deadline)).toBe(
        true,
      );
    });

    it('spreads one expense over months on both sides of the current one, to the cent', () => {
      const lines = spreadLines(rows);
      const months = lines.map(
        (line) => period(budgetOf(rows, line.budget_id)) - current,
      );

      expect(months).toEqual([-2, -1, 0, 1, 2, 3]);
      expect(
        lines.reduce((cents, line) => cents + Math.round(line.amount * 100), 0),
      ).toBe(DEMO_SPREAD_SPEC.totalAmount * 100);
      expect(new Set(lines.map((line) => line.spread_group_id)).size).toBe(1);
      expect(
        lines.every((l) => !l.template_line_id && l.recurrence === 'one_off'),
      ).toBe(true);
    });
  },
);

describe('buildDemoRows', () => {
  it('shares no id between two demo accounts', () => {
    const now = new Date();
    const ids = (rows: DemoRows) => [
      ...[
        rows.templates,
        rows.templateLines,
        rows.budgets,
        rows.budgetLines,
        rows.transactions,
        rows.savingsGoals,
      ].flatMap((table) => table.map((row) => row.id)),
      spreadLines(rows)[0]!.spread_group_id,
    ];
    const all = [
      ...ids(buildDemoRows('user-1', now)),
      ...ids(buildDemoRows('user-2', now)),
    ];

    expect(new Set(all).size).toBe(all.length);
  });

  /**
   * A movement and a goal name their envelope by text: a rename on one side
   * would show a month with nothing consumed, or a goal fed by nothing.
   */
  it.each(Object.keys(DEMO_TEMPLATES) as DemoTemplateKey[])(
    'names only envelopes the %s template carries, from the 1st of the month',
    (key) => {
      const names = DEMO_TEMPLATES[key].lines.map((line) => line.name);
      const specs = MONTH_TRANSACTION_SPECS[key];

      expect(names).toEqual(
        expect.arrayContaining(specs.map((spec) => spec.envelopeName)),
      );
      expect(Math.min(...specs.map((spec) => spec.day))).toBe(1);
    },
  );

  it('feeds each goal with a saving line that exists', () => {
    const savings = Object.values(DEMO_TEMPLATES)
      .flatMap((template) => template.lines)
      .filter((line) => line.kind === 'saving')
      .map((line) => line.name);
    const envelopes = DEMO_SAVINGS_GOAL_SPECS.flatMap(
      (goal) => goal.envelopeName ?? [],
    );

    expect(envelopes).toHaveLength(2);
    expect(savings).toEqual(expect.arrayContaining(envelopes));
  });
});
