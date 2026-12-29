import { randomUUID } from 'node:crypto';
import { addMonths, format, startOfMonth } from 'date-fns';
import { splitTotalPreserving } from 'pulpe-shared';
import { DEMO_SAVINGS_GOAL_SPECS, DEMO_SPREAD_SPEC } from './demo.constants';
import {
  DEMO_TEMPLATES,
  templateKeyForMonth,
  type DemoLineSpec,
  type DemoTemplateKey,
} from './demo-templates';
import { MONTH_TRANSACTION_SPECS } from './demo-transaction-seeds';

/** The demo spans six closed months, the current one and the five after it. */
const FIRST_MONTH_OFFSET = -6;
const MONTH_COUNT = 12;

export type DemoRows = ReturnType<typeof buildDemoRows>;

/**
 * Every row of a demo account, with its id and its links, amounts in clear.
 * All dates come from the one `now` the caller read: the months, the pointage,
 * the lissage and the goals must agree on which month is the current one.
 */
export function buildDemoRows(userId: string, now: Date) {
  const currentMonth = startOfMonth(now);
  const dateColumn = (offset: number) =>
    format(addMonths(currentMonth, offset), 'yyyy-MM-dd');

  const goals = DEMO_SAVINGS_GOAL_SPECS.map((spec) => ({
    ...spec,
    id: randomUUID(),
  }));
  const goalFedBy = ({ kind, name }: DemoLineSpec) =>
    goals.find((goal) => kind === 'saving' && goal.envelopeName === name);

  const templates = (Object.keys(DEMO_TEMPLATES) as DemoTemplateKey[]).map(
    (key) => ({
      ...DEMO_TEMPLATES[key],
      key,
      id: randomUUID(),
      lines: DEMO_TEMPLATES[key].lines.map((line) => ({
        ...line,
        id: randomUUID(),
      })),
    }),
  );

  const months = Array.from({ length: MONTH_COUNT }, (_, index) => {
    const offset = FIRST_MONTH_OFFSET + index;
    const date = addMonths(currentMonth, offset);
    const [year, month] = [date.getFullYear(), date.getMonth() + 1];
    const template = templates.find(
      ({ key }) => key === templateKeyForMonth(month),
    )!;
    // A closed month was settled at midnight on its last day: anything later
    // would show as the next month's first day for a reader east of UTC.
    const settledAt =
      offset < 0 ? utcMidnight(year, month + 1, 0).toISOString() : null;
    const budgetId = randomUUID();
    return {
      budgetId,
      year,
      month,
      template,
      settledAt,
      lines: template.lines.map((line) => ({
        id: randomUUID(),
        budget_id: budgetId,
        template_line_id: line.id,
        savings_goal_id: goalFedBy(line)?.id ?? null,
        name: line.name,
        amount: line.amount,
        kind: line.kind,
        recurrence: line.recurrence,
        checked_at: settledAt,
        spread_group_id: null,
      })),
    };
  });

  const spreadGroupId = randomUUID();
  const spreadStart = DEMO_SPREAD_SPEC.firstMonthOffset - FIRST_MONTH_OFFSET;
  const spreadLines = splitTotalPreserving(
    DEMO_SPREAD_SPEC.totalAmount,
    DEMO_SPREAD_SPEC.monthCount,
  ).map((amount, index) => {
    const { budgetId, settledAt } = months[spreadStart + index]!;
    return {
      id: randomUUID(),
      budget_id: budgetId,
      template_line_id: null,
      savings_goal_id: null,
      name: DEMO_SPREAD_SPEC.name,
      amount,
      kind: 'expense' as const,
      recurrence: 'one_off' as const,
      checked_at: settledAt,
      spread_group_id: spreadGroupId,
    };
  });

  const actuals = months.flatMap(
    ({ budgetId, year, month, template, settledAt, lines }) =>
      MONTH_TRANSACTION_SPECS[template.key]
        .map((spec) => ({ ...spec, date: utcMidnight(year, month, spec.day) }))
        // Compared as the instant it is stamped with: a réel is never dated
        // ahead of the clock that seeded it, whatever the server's timezone.
        .filter(({ date }) => date <= now)
        .map(({ name, amount, envelopeName, tagName, date }) => ({
          tagName,
          row: {
            id: randomUUID(),
            budget_id: budgetId,
            budget_line_id:
              lines.find((line) => line.name === envelopeName)?.id ?? null,
            name,
            amount,
            kind: 'expense' as const,
            transaction_date: date.toISOString(),
            checked_at: settledAt && date.toISOString(),
          },
        })),
  );

  return {
    templates: templates.map(({ id, name, description, isDefault }) => ({
      id,
      user_id: userId,
      name,
      description,
      is_default: isDefault,
    })),
    templateLines: templates.flatMap((template) =>
      template.lines.map((line) => {
        const goal = goalFedBy(line);
        return {
          ...line,
          template_id: template.id,
          description: '',
          // Only an open-ended goal reaches the Mois Type (`SAVINGS.md` §3.2,
          // §3.5): a recurrence would feed a dated one past its deadline.
          savings_goal_id: goal?.monthsUntilTarget === null ? goal.id : null,
        };
      }),
    ),
    budgets: months.map(({ budgetId, year, month, template }) => ({
      id: budgetId,
      user_id: userId,
      year,
      month,
      description: template.monthDescription,
      template_id: template.id,
    })),
    budgetLines: [...months.flatMap(({ lines }) => lines), ...spreadLines],
    transactions: actuals.map(({ row }) => row),
    transactionTags: actuals.map(({ row, tagName }) => ({
      transactionId: row.id,
      tagName,
    })),
    savingsGoals: goals.map((goal) => ({
      id: goal.id,
      user_id: userId,
      // Progress counts from the later of `created_at` and `start_date`: a goal
      // created now would ignore every contribution of the closed months.
      created_at: dateColumn(FIRST_MONTH_OFFSET),
      name: goal.name,
      target_amount: goal.targetAmount,
      initial_amount: goal.initialAmount,
      status: goal.status,
      start_date: dateColumn(FIRST_MONTH_OFFSET),
      target_date:
        goal.monthsUntilTarget === null
          ? null
          : dateColumn(goal.monthsUntilTarget),
    })),
  };
}

function utcMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}
