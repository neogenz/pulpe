import { beforeAll, expect, it } from 'bun:test';
import { throwIfAssetLinkRefused } from '@common/utils/asset-link';
import { BusinessException } from '@common/exceptions/business.exception';
import {
  describeWithDatabase,
  type DatabaseUser,
  ok,
} from '@/test/integration-harness';

const templateId = crypto.randomUUID();
const budgetId = crypto.randomUUID();
const savingLineId = crypto.randomUUID();
const savingsAssetId = crypto.randomUUID();
const debtAssetId = crypto.randomUUID();
const foreignAssetId = crypto.randomUUID();

function refusalOf(error: unknown): BusinessException {
  try {
    throwIfAssetLinkRefused(error, { operation: 'integration' });
  } catch (thrown) {
    return thrown as BusinessException;
  }
  throw new Error(`error not recognised as an asset refusal: ${error}`);
}

/**
 * `enforce_asset_line_link` raises the messages `asset-link.ts` matches on, so
 * each test drives a real refusal through PostgREST and feeds the error it
 * returns to `throwIfAssetLinkRefused`. The rows are written as the owner,
 * under RLS, the way the repositories write them.
 */
describeWithDatabase('prévision asset link refusals', (db) => {
  let owner: DatabaseUser['client'];

  async function insertAsset(
    id: string,
    userId: string,
    direction: 'own' | 'owe',
  ) {
    const categoryId = crypto.randomUUID();
    await ok(
      db.admin
        .from('asset_category')
        .insert({ id: categoryId, user_id: userId, name: id.slice(0, 8) }),
    );
    await ok(
      db.admin.from('asset').insert({
        id,
        user_id: userId,
        category_id: categoryId,
        name: `Asset ${direction}`,
        currency: 'CHF',
        direction,
      }),
    );
  }

  beforeAll(async () => {
    const ownerUser = await db.user();
    owner = ownerUser.client;
    const other = await db.user();

    await insertAsset(savingsAssetId, ownerUser.id, 'own');
    await insertAsset(debtAssetId, ownerUser.id, 'owe');
    await insertAsset(foreignAssetId, other.id, 'own');

    await ok(
      db.admin.from('template').insert({
        id: templateId,
        user_id: ownerUser.id,
        name: 'Asset link',
        is_default: false,
      }),
    );
    await ok(
      db.admin.from('monthly_budget').insert({
        id: budgetId,
        user_id: ownerUser.id,
        template_id: templateId,
        month: 7,
        year: 2026,
        description: '',
      }),
    );
    await ok(
      db.admin.from('budget_line').insert({
        id: savingLineId,
        budget_id: budgetId,
        name: 'Épargne mensuelle',
        amount: 'ciphertext',
        kind: 'saving',
        recurrence: 'fixed',
        asset_id: savingsAssetId,
      }),
    );
  });

  it('maps a saving linked to a debt to a 400, and writes nothing', async () => {
    const { error } = await owner
      .from('budget_line')
      .update({ asset_id: debtAssetId })
      .eq('id', savingLineId)
      .select()
      .single();

    expect(refusalOf(error).getStatus()).toBe(400);
    const { data } = await db.admin
      .from('budget_line')
      .select('asset_id')
      .eq('id', savingLineId)
      .single();
    expect(data?.asset_id).toBe(savingsAssetId);
  });

  it("maps another user's asset to a 404 ERR_ASSET_NOT_FOUND on a plain insert", async () => {
    const { error } = await owner.from('budget_line').insert({
      budget_id: budgetId,
      name: 'Pirate',
      amount: 'ciphertext',
      kind: 'saving',
      recurrence: 'fixed',
      asset_id: foreignAssetId,
    });

    const refusal = refusalOf(error);
    expect(refusal.getStatus()).toBe(404);
    expect(refusal.code).toBe('ERR_ASSET_NOT_FOUND');
  });

  it("maps another user's asset to a 404 through update_budget_line_with_tags", async () => {
    const { error } = await owner.rpc('update_budget_line_with_tags', {
      p_budget_line_id: savingLineId,
      p_patch: { asset_id: foreignAssetId },
      p_tag_ids: [],
    });

    expect(refusalOf(error).code).toBe('ERR_ASSET_NOT_FOUND');
  });

  it('CA25: refuses the same asset as account and link with a 400 rule, on a prévision', async () => {
    const { error } = await owner
      .from('budget_line')
      .update({ account_id: savingsAssetId })
      .eq('id', savingLineId)
      .select()
      .single();

    const refusal = refusalOf(error);
    expect(refusal.getStatus()).toBe(400);
    expect(refusal.message).toContain('account cannot be the asset');
  });

  it('CA25: refuses the same asset as account and link on a template line', async () => {
    const { error } = await owner.from('template_line').insert({
      template_id: templateId,
      name: 'Épargne mensuelle',
      amount: 'ciphertext',
      kind: 'saving',
      recurrence: 'fixed',
      description: '',
      asset_id: savingsAssetId,
      account_id: savingsAssetId,
    });

    expect(refusalOf(error).getStatus()).toBe(400);
  });

  it("maps another user's account to a 404 on a free movement", async () => {
    const { error } = await owner.from('transaction').insert({
      budget_id: budgetId,
      name: 'Restaurant',
      amount: 'ciphertext',
      kind: 'expense',
      account_id: foreignAssetId,
    });

    expect(refusalOf(error).code).toBe('ERR_ASSET_NOT_FOUND');
  });

  it('keeps the prévision and clears the link when the asset is deleted', async () => {
    const { error: deleteError } = await db.admin
      .from('asset')
      .delete()
      .eq('id', savingsAssetId);
    expect(deleteError).toBeNull();

    const { data } = await db.admin
      .from('budget_line')
      .select('id, asset_id')
      .eq('id', savingLineId)
      .single();
    expect(data).toEqual({ id: savingLineId, asset_id: null });
  });
});
