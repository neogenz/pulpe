import { describe, expect, it } from 'bun:test';
import {
  applyTemplateLineOperationsItemSchema,
  applyTemplateLineOperationsListSchema,
  bulkReplaceTemplateLineTagsListSchema,
  createTemplateLineRpcPayloadSchema,
  createTemplateLinesRpcPayloadSchema,
} from './rpc-payload.schemas';

const CIPHERTEXT = 'A'.repeat(64);
const ID = '8a0f6c80-1234-4e5f-89ab-111111111111';
const OTHER_ID = '8a0f6c80-1234-4e5f-89ab-222222222222';

const line = {
  name: 'Rent',
  amount: CIPHERTEXT,
  kind: 'expense',
  recurrence: 'fixed',
  original_amount: null,
  original_currency: null,
  target_currency: null,
  exchange_rate: null,
};
const created = { ...line, tag_ids: [], description: 'Monthly' };
const updated = { ...line, id: ID };
const converted = {
  original_amount: CIPHERTEXT,
  original_currency: 'EUR',
  target_currency: 'CHF',
  exchange_rate: 0.94,
};

describe.each([
  ['a created line', createTemplateLineRpcPayloadSchema, created],
  ['an updated line', applyTemplateLineOperationsItemSchema, updated],
] as const)('%s', (_name, schema, base) => {
  it.each([
    ['without a conversion', {}],
    ['with a conversion', converted],
    ['with a savings goal', { savings_goal_id: OTHER_ID }],
    ['with its savings goal removed', { savings_goal_id: null }],
  ])('passes %s', (_case, change) => {
    const payload = { ...base, ...change };

    expect(schema.parse(payload) as object).toEqual(payload);
  });

  it.each([
    ['a key SQL does not read', { user_id: ID }, [], 'unrecognized_keys'],
    ['an amount in plain text', { amount: 1500 }, ['amount'], 'invalid_type'],
    ['an unknown kind', { kind: 'transfer' }, ['kind'], 'invalid_value'],
    [
      'an unsupported currency',
      { ...converted, original_currency: 'USD' },
      ['original_currency'],
      'invalid_value',
    ],
    [
      'a negative rate',
      { ...converted, exchange_rate: -1 },
      ['exchange_rate'],
      'too_small',
    ],
    [
      'a rate sent as text',
      { ...converted, exchange_rate: '1.2' },
      ['exchange_rate'],
      'invalid_type',
    ],
    [
      'a goal id that is no uuid',
      { savings_goal_id: 'not-a-uuid' },
      ['savings_goal_id'],
      'invalid_format',
    ],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      schema.safeParse({ ...base, ...change }).error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});

describe('createTemplateLineRpcPayloadSchema', () => {
  it.each([Infinity, true, ['1.2'], 'not-a-number', ''])(
    'refuses the rate %p, which is no finite number',
    (rate) => {
      expect(
        createTemplateLineRpcPayloadSchema.safeParse({
          ...created,
          ...converted,
          exchange_rate: rate,
        }).error?.issues,
      ).toMatchObject([{ path: ['exchange_rate'], code: 'invalid_type' }]);
    },
  );

  it('keeps the tags of a line, in a list of lines', () => {
    const payload = [{ ...created, tag_ids: [ID] }];

    expect(
      createTemplateLinesRpcPayloadSchema.parse(payload) as object,
    ).toEqual(payload);
  });
});

describe('applyTemplateLineOperationsItemSchema', () => {
  it.each([
    ['an amount cleared by an update', { amount: null }],
    ['the budgets left out of the update', { excluded_budget_ids: [OTHER_ID] }],
  ])('passes %s', (_case, change) => {
    const payload = { ...updated, ...change };

    expect(
      applyTemplateLineOperationsItemSchema.parse(payload) as object,
    ).toEqual(payload);
  });

  it.each([
    ['an id that is no uuid', { id: 'not-a-uuid' }, ['id'], 'invalid_format'],
    [
      'an excluded budget that is no uuid',
      { excluded_budget_ids: ['not-a-uuid'] },
      ['excluded_budget_ids', 0],
      'invalid_format',
    ],
    [
      'the excluded budgets under their API name',
      { excludedBudgetIds: [OTHER_ID] },
      [],
      'unrecognized_keys',
    ],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      applyTemplateLineOperationsItemSchema.safeParse({ ...updated, ...change })
        .error?.issues,
    ).toMatchObject([{ path, code }]);
  });

  it('checks every line of a list, which may be empty', () => {
    expect(applyTemplateLineOperationsListSchema.parse([])).toEqual([]);
    expect(
      applyTemplateLineOperationsListSchema.safeParse([
        updated,
        { ...updated, template_id: ID },
      ]).error?.issues,
    ).toMatchObject([{ path: [1], code: 'unrecognized_keys' }]);
  });
});

describe('bulkReplaceTemplateLineTagsListSchema', () => {
  const pair = { template_line_id: ID, tag_ids: [OTHER_ID] };

  it('passes the tags of each line', () => {
    expect(bulkReplaceTemplateLineTagsListSchema.parse([pair])).toEqual([pair]);
  });

  it.each([
    ['an extra key', { templateLineId: ID }, [0], 'unrecognized_keys'],
    [
      'a tag that is no uuid',
      { tag_ids: ['not-a-uuid'] },
      [0, 'tag_ids', 0],
      'invalid_format',
    ],
  ])('refuses %s', (_case, change, path, code) => {
    expect(
      bulkReplaceTemplateLineTagsListSchema.safeParse([{ ...pair, ...change }])
        .error?.issues,
    ).toMatchObject([{ path, code }]);
  });
});
