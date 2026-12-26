/**
 * create_budgets_from_template — several months in one transaction, for the
 * spread and for the generation of the missing months.
 *
 * Exercises the real local Postgres (RLS + auth.uid()), not mocks.
 */
import { expect, it } from 'bun:test';
import { describeWithDatabase } from '@/test/integration-harness';

const period = (month: number, year: number) => ({
  month,
  year,
  description: `Budget ${month}/${year}`,
});

describeWithDatabase('create_budgets_from_template (RPC integration)', (db) => {
  /** A user owning a template with one plain line and one goal-linked line. */
  async function makeUserWithTemplate() {
    const user = await db.user();

    const templateId = crypto.randomUUID();
    const goalId = crypto.randomUUID();
    await db.admin.from('template').insert({
      id: templateId,
      user_id: user.id,
      name: 'T',
      is_default: false,
    });
    await db.admin.from('savings_goal').insert({
      id: goalId,
      user_id: user.id,
      name: 'Voiture',
      target_amount: 'enc',
      target_date: '2099-12-01',
      status: 'ACTIVE',
    });
    await db.admin.from('template_line').insert([
      {
        template_id: templateId,
        name: 'Loyer',
        amount: 'enc',
        kind: 'expense',
        recurrence: 'fixed',
      },
      {
        template_id: templateId,
        name: 'Épargne',
        amount: 'enc',
        kind: 'saving',
        recurrence: 'fixed',
        savings_goal_id: goalId,
      },
    ]);
    return { ...user, templateId, goalId };
  }

  async function budgetsOf(userId: string) {
    const { data } = await db.admin
      .from('monthly_budget')
      .select('id, month, year, budget_line(name)')
      .eq('user_id', userId)
      .order('year')
      .order('month');
    return (data ?? []).map((budget) => ({
      period: `${budget.month}/${budget.year}`,
      lines: budget.budget_line.map((line) => line.name).sort(),
    }));
  }

  it('creates non-consecutive periods in the requested order and returns their rows', async () => {
    const user = await makeUserWithTemplate();

    const { data, error } = await user.client.rpc(
      'create_budgets_from_template',
      {
        p_user_id: user.id,
        p_template_id: user.templateId,
        p_periods: [period(11, 2098), period(2, 2098), period(1, 2099)],
      },
    );

    expect(error).toBeNull();
    const { budgets } = data as {
      budgets: { id: string; month: number; year: number; user_id: string }[];
    };
    expect(budgets.map((b) => `${b.month}/${b.year}`)).toEqual([
      '11/2098',
      '2/2098',
      '1/2099',
    ]);
    expect(budgets.every((b) => b.user_id === user.id)).toBe(true);
    expect(await budgetsOf(user.id)).toEqual([
      { period: '2/2098', lines: ['Loyer', 'Épargne'] },
      { period: '11/2098', lines: ['Loyer', 'Épargne'] },
      { period: '1/2099', lines: ['Loyer', 'Épargne'] },
    ]);
  });

  it('leaves a goal-linked line out of the periods that exclude its goal only', async () => {
    const user = await makeUserWithTemplate();

    const { error } = await user.client.rpc('create_budgets_from_template', {
      p_user_id: user.id,
      p_template_id: user.templateId,
      p_periods: [period(3, 2098), period(4, 2098)],
      p_excluded_savings_goal_ids_by_period: { '4/2098': [user.goalId] },
    });

    expect(error).toBeNull();
    expect(await budgetsOf(user.id)).toEqual([
      { period: '3/2098', lines: ['Loyer', 'Épargne'] },
      { period: '4/2098', lines: ['Loyer'] },
    ]);
  });

  it('creates nothing when one of the periods already has a budget', async () => {
    const user = await makeUserWithTemplate();
    await db.admin.from('monthly_budget').insert({
      user_id: user.id,
      template_id: user.templateId,
      month: 6,
      year: 2098,
      description: '',
    });

    const { error } = await user.client.rpc('create_budgets_from_template', {
      p_user_id: user.id,
      p_template_id: user.templateId,
      p_periods: [period(5, 2098), period(6, 2098), period(7, 2098)],
    });

    expect(error?.message).toContain('Budget already exists for this period');
    expect(await budgetsOf(user.id)).toEqual([{ period: '6/2098', lines: [] }]);
  });

  it("refuses to create budgets for another user or from another user's template", async () => {
    const owner = await makeUserWithTemplate();
    const intruder = await makeUserWithTemplate();

    const asOwner = await intruder.client.rpc('create_budgets_from_template', {
      p_user_id: owner.id,
      p_template_id: owner.templateId,
      p_periods: [period(8, 2098)],
    });
    const fromForeignTemplate = await intruder.client.rpc(
      'create_budgets_from_template',
      {
        p_user_id: intruder.id,
        p_template_id: owner.templateId,
        p_periods: [period(8, 2098)],
      },
    );

    expect(asOwner.error?.message).toContain('User access denied');
    expect(fromForeignTemplate.error?.message).toContain(
      'Template not found or access denied',
    );
    expect(await budgetsOf(owner.id)).toEqual([]);
    expect(await budgetsOf(intruder.id)).toEqual([]);
  });

  it('rejects an empty or oversized period list', async () => {
    const user = await makeUserWithTemplate();
    const call = (periods: ReturnType<typeof period>[]) =>
      user.client.rpc('create_budgets_from_template', {
        p_user_id: user.id,
        p_template_id: user.templateId,
        p_periods: periods,
      });

    const empty = await call([]);
    const oversized = await call(
      Array.from({ length: 37 }, (_, i) => period((i % 12) + 1, 2060 + i)),
    );

    expect(empty.error?.message).toContain('Invalid budget periods');
    expect(oversized.error?.message).toContain('Invalid budget periods');
    expect(await budgetsOf(user.id)).toEqual([]);
  });

  // The per-month RPC deadlocked (40P01) when called concurrently for one
  // user: each copy bumps the same savings_goal row through the budget_line
  // revision trigger. The batch serializes on the user's advisory lock.
  it('lets two concurrent batches for one user both succeed', async () => {
    const user = await makeUserWithTemplate();
    const batch = (year: number) =>
      user.client.rpc('create_budgets_from_template', {
        p_user_id: user.id,
        p_template_id: user.templateId,
        p_periods: Array.from({ length: 12 }, (_, i) => period(i + 1, year)),
      });

    const results = await Promise.all([batch(2096), batch(2097)]);

    expect(results.map((result) => result.error)).toEqual([null, null]);
    expect(await budgetsOf(user.id)).toHaveLength(24);
  });

  // In opposite orders, each call would wait for a month the other just created.
  it('lets two concurrent batches fill the same months, each month created once', async () => {
    const user = await makeUserWithTemplate();
    const months = Array.from({ length: 12 }, (_, i) => period(i + 1, 2095));
    const fill = (periods: typeof months) =>
      user.client.rpc('create_budgets_from_template', {
        p_user_id: user.id,
        p_template_id: user.templateId,
        p_periods: periods,
        p_skip_existing: true,
      });

    const results = await Promise.all([
      fill(months),
      fill([...months].reverse()),
    ]);

    expect(results.map((result) => result.error)).toEqual([null, null]);
    expect(await budgetsOf(user.id)).toHaveLength(12);
    const sizes = results.map(({ data }) => {
      const answer = data as {
        budgets: unknown[];
        skipped_months: unknown[];
      };
      return [answer.budgets.length, answer.skipped_months.length];
    });
    expect(sizes.sort((x, y) => x[0] - y[0])).toEqual([
      [0, 12],
      [12, 0],
    ]);
  });
});
