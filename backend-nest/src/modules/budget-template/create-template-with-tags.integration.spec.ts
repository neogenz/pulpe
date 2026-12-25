import { expect, it } from 'bun:test';
import { describeWithDatabase } from '@/test/integration-harness';

describeWithDatabase('PUL-18 — atomic template creation with tags', (db) => {
  it('persists tagIds with savingsGoalId and propagates both to a budget', async () => {
    const user = await db.user();

    const tagId = crypto.randomUUID();
    const goalId = crypto.randomUUID();

    await db.admin
      .from('tag')
      .insert({ id: tagId, user_id: user.id, name: 'Projet' });
    await db.admin.from('savings_goal').insert({
      id: goalId,
      user_id: user.id,
      name: 'Maison',
      target_amount: 'enc',
      target_date: '2099-01-01',
      status: 'ACTIVE',
    });

    const { data, error } = await user.client.rpc(
      'create_template_with_lines',
      {
        p_user_id: user.id,
        p_name: 'Mois projet',
        p_description: '',
        p_is_default: false,
        p_lines: [
          {
            name: 'Épargne maison',
            amount: 'enc',
            kind: 'saving',
            recurrence: 'fixed',
            savings_goal_id: goalId,
            tag_ids: [tagId],
            description: '',
            original_amount: null,
            original_currency: null,
            target_currency: null,
            exchange_rate: null,
          },
          {
            name: 'Loyer',
            amount: 'enc',
            kind: 'expense',
            recurrence: 'fixed',
            description: '',
            original_amount: null,
            original_currency: null,
            target_currency: null,
            exchange_rate: null,
          },
        ] as never,
      },
    );
    expect(error).toBeNull();

    const templateId = (data as { id: string }).id;
    const lineResult = await db.admin
      .from('template_line')
      .select('id, savings_goal_id, name')
      .eq('template_id', templateId)
      .eq('name', 'Épargne maison')
      .single();
    expect(lineResult.data?.savings_goal_id).toBe(goalId);
    const templateTags = await db.admin
      .from('template_line_tag')
      .select('tag_id')
      .eq('template_line_id', lineResult.data!.id);
    expect(templateTags.data).toEqual([{ tag_id: tagId }]);

    const generated = await user.client.rpc('create_budget_from_template', {
      p_user_id: user.id,
      p_template_id: templateId,
      p_month: 11,
      p_year: 2098,
      p_description: '',
    });
    expect(generated.error).toBeNull();
    const budgetId = (generated.data as { budget: { id: string } }).budget.id;
    const budgetLine = await db.admin
      .from('budget_line')
      .select('id, savings_goal_id')
      .eq('budget_id', budgetId)
      .eq('template_line_id', lineResult.data!.id)
      .single();
    expect(budgetLine.data?.savings_goal_id).toBe(goalId);
    const budgetTags = await db.admin
      .from('budget_line_tag')
      .select('tag_id')
      .eq('budget_line_id', budgetLine.data!.id);
    expect(budgetTags.data).toEqual([{ tag_id: tagId }]);
  });

  it('rejects missing or foreign tags and rolls back the whole template', async () => {
    const attacker = await db.user();
    const victim = await db.user();
    const foreignTagId = crypto.randomUUID();
    await db.admin.from('tag').insert({
      id: foreignTagId,
      user_id: victim.id,
      name: 'Privé',
    });

    for (const tagId of [foreignTagId, crypto.randomUUID()]) {
      const name = `Rejected ${tagId}`;
      const { error } = await attacker.client.rpc(
        'create_template_with_lines',
        {
          p_user_id: attacker.id,
          p_name: name,
          p_description: '',
          p_is_default: false,
          p_lines: [
            {
              name: 'Ligne',
              amount: 'enc',
              kind: 'expense',
              recurrence: 'fixed',
              tag_ids: [tagId],
              description: '',
              original_amount: null,
              original_currency: null,
              target_currency: null,
              exchange_rate: null,
            },
          ] as never,
        },
      );
      expect(error?.message ?? '').toContain('Tag access denied');

      const persisted = await db.admin
        .from('template')
        .select('id')
        .eq('user_id', attacker.id)
        .eq('name', name);
      expect(persisted.data).toEqual([]);
    }
  });
});
