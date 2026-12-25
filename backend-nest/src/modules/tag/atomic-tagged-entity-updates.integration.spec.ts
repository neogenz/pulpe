import { beforeAll, beforeEach, expect, it } from 'bun:test';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';
import type { Json } from '@/types/database.types';

const templateId = crypto.randomUUID();
const budgetId = crypto.randomUUID();
const transactionId = crypto.randomUUID();
const budgetLineId = crypto.randomUUID();
const templateLineId = crypto.randomUUID();
const originalTagId = crypto.randomUUID();
const replacementTagId = crypto.randomUUID();
const foreignTagId = crypto.randomUUID();

type EntityKind = 'transaction' | 'budget_line' | 'template_line';

const entities: { kind: EntityKind; id: string }[] = [
  { kind: 'transaction', id: transactionId },
  { kind: 'budget_line', id: budgetLineId },
  { kind: 'template_line', id: templateLineId },
];

async function callUpdate(
  client: DatabaseUser['client'],
  entity: { kind: EntityKind; id: string },
  patch: Json,
  tagIds: string[],
) {
  if (entity.kind === 'transaction') {
    return client.rpc('update_transaction_with_tags', {
      p_transaction_id: entity.id,
      p_patch: patch,
      p_tag_ids: tagIds,
    });
  }
  if (entity.kind === 'budget_line') {
    return client.rpc('update_budget_line_with_tags', {
      p_budget_line_id: entity.id,
      p_patch: patch,
      p_tag_ids: tagIds,
    });
  }
  return client.rpc('update_template_line_with_tags', {
    p_template_line_id: entity.id,
    p_patch: patch,
    p_tag_ids: tagIds,
  });
}

describeWithDatabase('PUL-18 atomic tagged entity updates', (db) => {
  let owner: DatabaseUser;
  let other: DatabaseUser;

  async function readName(entity: { kind: EntityKind; id: string }) {
    if (entity.kind === 'transaction') {
      return db.admin
        .from('transaction')
        .select('name')
        .eq('id', entity.id)
        .single();
    }
    if (entity.kind === 'budget_line') {
      return db.admin
        .from('budget_line')
        .select('name')
        .eq('id', entity.id)
        .single();
    }
    return db.admin
      .from('template_line')
      .select('name')
      .eq('id', entity.id)
      .single();
  }

  async function readTagIds(entity: { kind: EntityKind; id: string }) {
    if (entity.kind === 'transaction') {
      const { data, error } = await db.admin
        .from('transaction_tag')
        .select('tag_id')
        .eq('transaction_id', entity.id);
      return { tagIds: (data ?? []).map((row) => row.tag_id), error };
    }
    if (entity.kind === 'budget_line') {
      const { data, error } = await db.admin
        .from('budget_line_tag')
        .select('tag_id')
        .eq('budget_line_id', entity.id);
      return { tagIds: (data ?? []).map((row) => row.tag_id), error };
    }
    const { data, error } = await db.admin
      .from('template_line_tag')
      .select('tag_id')
      .eq('template_line_id', entity.id);
    return { tagIds: (data ?? []).map((row) => row.tag_id), error };
  }

  async function resetEntity(entity: { kind: EntityKind; id: string }) {
    if (entity.kind === 'transaction') {
      await db.admin
        .from('transaction')
        .update({ name: 'Original' })
        .eq('id', entity.id);
      await db.admin
        .from('transaction_tag')
        .delete()
        .eq('transaction_id', entity.id);
      await db.admin
        .from('transaction_tag')
        .insert({ transaction_id: entity.id, tag_id: originalTagId });
      return;
    }
    if (entity.kind === 'budget_line') {
      await db.admin
        .from('budget_line')
        .update({ name: 'Original' })
        .eq('id', entity.id);
      await db.admin
        .from('budget_line_tag')
        .delete()
        .eq('budget_line_id', entity.id);
      await db.admin
        .from('budget_line_tag')
        .insert({ budget_line_id: entity.id, tag_id: originalTagId });
      return;
    }
    await db.admin
      .from('template_line')
      .update({ name: 'Original' })
      .eq('id', entity.id);
    await db.admin
      .from('template_line_tag')
      .delete()
      .eq('template_line_id', entity.id);
    await db.admin
      .from('template_line_tag')
      .insert({ template_line_id: entity.id, tag_id: originalTagId });
  }

  beforeAll(async () => {
    owner = await db.user();
    other = await db.user();

    await ok(
      db.admin.from('template').insert({
        id: templateId,
        user_id: owner.id,
        name: 'Atomic tags',
        is_default: false,
      }),
    );

    await ok(
      db.admin.from('tag').insert([
        { id: originalTagId, user_id: owner.id, name: 'Original' },
        { id: replacementTagId, user_id: owner.id, name: 'Replacement' },
        { id: foreignTagId, user_id: other.id, name: 'Foreign' },
      ]),
    );

    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: owner.id,
        template_id: templateId,
        month: 7,
        year: 2026,
        description: '',
      }),
    );

    await ok(
      db.admin.from('transaction').insert({
        id: transactionId,
        budget_id: budgetId,
        name: 'Original',
        amount: 'ciphertext',
        kind: 'expense',
        transaction_date: '2026-07-15',
      }),
    );
    await ok(
      db.admin.from('budget_line').insert({
        id: budgetLineId,
        budget_id: budgetId,
        name: 'Original',
        amount: 'ciphertext',
        kind: 'expense',
        recurrence: 'one_off',
      }),
    );
    await ok(
      db.admin.from('template_line').insert({
        id: templateLineId,
        template_id: templateId,
        name: 'Original',
        amount: 'ciphertext',
        kind: 'expense',
        recurrence: 'one_off',
      }),
    );
  });

  beforeEach(async () => {
    for (const entity of entities) await resetEntity(entity);
  });

  it('rolls back tags on scalar errors and scalars on tag errors', async () => {
    for (const entity of entities) {
      const scalarFailure = await callUpdate(
        owner.client,
        entity,
        { name: null },
        [replacementTagId],
      );
      expect(scalarFailure.error?.code).toBe('23502');
      expect((await readName(entity)).data?.name).toBe('Original');
      expect((await readTagIds(entity)).tagIds).toEqual([originalTagId]);

      const tagFailure = await callUpdate(
        owner.client,
        entity,
        { name: 'Partially updated' },
        [crypto.randomUUID()],
      );
      expect(tagFailure.error).not.toBeNull();
      expect((await readName(entity)).data?.name).toBe('Original');
      expect((await readTagIds(entity)).tagIds).toEqual([originalTagId]);
    }
  });

  it('returns each updated row after a successful mixed patch', async () => {
    for (const entity of entities) {
      const result = await callUpdate(
        owner.client,
        entity,
        { name: 'Accepted' },
        [replacementTagId],
      );
      expect(result.error).toBeNull();
      expect(result.data).toMatchObject({ id: entity.id, name: 'Accepted' });
      expect((await readTagIds(entity)).tagIds).toEqual([replacementTagId]);
    }
  });

  it('does not reveal or mutate another tenant parent', async () => {
    for (const entity of entities) {
      const result = await callUpdate(
        other.client,
        entity,
        { name: 'Foreign mutation' },
        [foreignTagId],
      );
      expect(result.error?.code).toBe('P0001');
      expect(result.error?.message).toContain('not found');
      expect((await readName(entity)).data?.name).toBe('Original');
      expect((await readTagIds(entity)).tagIds).toEqual([originalTagId]);
    }
  });
});
