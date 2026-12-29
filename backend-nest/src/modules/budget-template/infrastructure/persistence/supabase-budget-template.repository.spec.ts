import { describe, expect, it } from 'bun:test';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { aTemplateLineRow, aTemplateRow } from '@/test/builders';
import { fakeEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { SupabaseBudgetTemplateRepository } from './supabase-budget-template.repository';

const LINE_ONE_ID = '8a0f6c80-1234-4e5f-89ab-111111111111';
const LINE_TWO_ID = '8a0f6c80-1234-4e5f-89ab-222222222222';
const TAG_ONE_ID = '8a0f6c80-1234-4e5f-89ab-333333333333';
const TAG_TWO_ID = '8a0f6c80-1234-4e5f-89ab-444444444444';
const BUDGET_ID = '8a0f6c80-1234-4e5f-89ab-555555555555';

const user = createMockAuthenticatedUser({ id: 'user-1' });

function setup(
  tables: Parameters<typeof fakeSupabase>[0],
  overrides: Partial<EncryptionPort> = {},
) {
  const encryption = fakeEncryption(overrides);
  const repo = new SupabaseBudgetTemplateRepository(
    fakeSupabase(tables, user).provider,
    encryption,
  );
  return { repo, encryption };
}

const LINE = {
  name: 'Loyer',
  amount: 1200,
  originalAmount: 1000,
  originalCurrency: 'EUR',
  targetCurrency: 'CHF',
  exchangeRate: 1.2,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
} as const;
const LINE_COLUMNS = {
  name: 'Loyer',
  amount: 'enc:1200',
  original_amount: 'enc:1000',
  original_currency: 'EUR',
  target_currency: 'CHF',
  exchange_rate: 1.2,
  kind: 'expense',
  recurrence: 'fixed',
  description: '',
};
const TEMPLATE = {
  userId: 'user-1',
  name: 'My Template',
  description: undefined,
  isDefault: false,
  lines: [],
};
const OPERATIONS = {
  templateId: 'template-1',
  budgetIds: [],
  deleteIds: [],
  updatedLines: [],
  createdLines: [],
};

describe('SupabaseBudgetTemplateRepository', () => {
  it('looks for the requested IDs inside the template before the row limit applies', async () => {
    const read = query();
    const { repo } = setup({ template_line: [read] });
    await repo.findLinesByTemplateId('template-1', [LINE_ONE_ID]);
    expect(read.argsOf('eq')).toEqual([['template_id', 'template-1']]);
    expect(read.argsOf('in')).toEqual([['id', [LINE_ONE_ID]]]);
  });

  it.each([
    ['validateAccess', '42000', '', 'ERR_TEMPLATE_NOT_FOUND'],
    ['resetDefaultTemplates', '42501', '', 'ERR_TEMPLATE_UPDATE_FAILED'],
    ['createTemplateWithLines', '23503', '', 'ERR_TAG_NOT_FOUND'],
    ['createTemplateWithLines', '42501', '', 'ERR_TAG_NOT_FOUND'],
    [
      'createTemplateWithLines',
      'P0001',
      'Tag access denied',
      'ERR_TAG_NOT_FOUND',
    ],
    [
      'createTemplateWithLines',
      'P0001',
      'Savings goal access denied',
      'ERR_SAVINGS_GOAL_NOT_FOUND',
    ],
    ['bulkApplyTemplateLineOperations', '23503', '', 'ERR_TAG_NOT_FOUND'],
    [
      'bulkApplyTemplateLineOperations',
      '40P01',
      '',
      'ERR_CONCURRENT_MODIFICATION',
    ],
  ] as const)(
    '%s, when the database answers %s %s, refuses with %s',
    async (method, sqlState, message, code) => {
      // One prepared answer: a compensation after the refusal would find none.
      const refused = [query(pgError(sqlState, message))];
      const { repo } = setup({
        template: refused,
        'rpc:create_template_with_lines': refused,
        'rpc:apply_template_line_operations_with_tags': refused,
      });
      const call = {
        validateAccess: () => repo.validateAccess('template-1', 'user-1'),
        resetDefaultTemplates: () => repo.resetDefaultTemplates('user-1', null),
        createTemplateWithLines: () => repo.createTemplateWithLines(TEMPLATE),
        bulkApplyTemplateLineOperations: () =>
          repo.bulkApplyTemplateLineOperations({
            ...OPERATIONS,
            createdLines: [{ ...LINE, id: LINE_ONE_ID, tagIds: [TAG_ONE_ID] }],
          }),
      }[method];

      await expect(call()).rejects.toMatchObject({
        code,
        cause: { code: sqlState },
        loggingContext: { operation: method },
      });
    },
  );

  it('validateAccess answers the template of the user', async () => {
    const read = query(row(aTemplateRow({ name: 'Standard' })));
    const { repo } = setup({ template: [read] });

    expect(await repo.validateAccess('template-1', 'user-1')).toMatchObject({
      id: 'template-1',
      name: 'Standard',
      userId: 'user-1',
    });
    expect(read.argsOf('eq')).toEqual([
      ['id', 'template-1'],
      ['user_id', 'user-1'],
    ]);
  });

  it.each([
    ['but the given one', 'template-2', [['neq', ['id', 'template-2']]]],
    ['whichever it is', null, []],
  ])(
    'resetDefaultTemplates unsets the default of the user, %s',
    async (_, exceptId, exclusion) => {
      const update = query(row(null));
      const { repo } = setup({ template: [update] });

      await repo.resetDefaultTemplates('user-1', exceptId);

      expect(update.calls as unknown[]).toEqual([
        ['update', [{ is_default: false }]],
        ['eq', ['user_id', 'user-1']],
        ['eq', ['is_default', true]],
        ...exclusion,
      ]);
    },
  );

  describe('createTemplateWithLines', () => {
    it('writes encrypted lines, the key read once, and answers them by name', async () => {
      const created = (name: string, tagIds: string[]) => ({
        ...aTemplateLineRow({ id: name, name }),
        tag_ids: tagIds,
      });
      const create = query(
        row({
          ...aTemplateRow(),
          template_lines: [
            created('Salaire', [TAG_ONE_ID]),
            created('Épargne', []),
            created('assurance', []),
          ],
        }),
      );
      const { repo, encryption } = setup({
        'rpc:create_template_with_lines': [create],
      });

      const result = await repo.createTemplateWithLines({
        ...TEMPLATE,
        description: 'desc',
        lines: [{ ...LINE, tagIds: [TAG_ONE_ID] }, LINE],
      });

      expect(create.argsOf('rpc')).toEqual([
        [
          {
            p_user_id: 'user-1',
            p_name: 'My Template',
            p_description: 'desc',
            p_is_default: false,
            p_lines: [
              { ...LINE_COLUMNS, tag_ids: [TAG_ONE_ID] },
              { ...LINE_COLUMNS, tag_ids: [] },
            ],
          },
        ],
      ]);
      expect(encryption.ensureDekFor).toHaveBeenCalledTimes(1);
      expect(encryption.ensureDekFor).toHaveBeenCalledWith(user);
      expect(result.template.id).toBe('template-1');
      expect(result.lines).toMatchObject([
        { name: 'assurance', amount: 100, tagIds: [] },
        { name: 'Épargne', tagIds: [] },
        { name: 'Salaire', tagIds: [TAG_ONE_ID] },
      ]);
    });

    it('refuses an empty ciphertext before calling the database', async () => {
      const { repo } = setup({}, { encryptAmount: () => '' });

      await expect(
        repo.createTemplateWithLines({ ...TEMPLATE, lines: [LINE] }),
      ).rejects.toMatchObject({ code: 'ERR_TEMPLATE_CREATE_FAILED' });
    });
  });

  describe('bulkApplyTemplateLineOperations', () => {
    it('sends every operation and tag in one RPC, the key read once', async () => {
      const apply = query(row([BUDGET_ID]));
      const read = query(
        row([
          aTemplateLineRow({ id: LINE_ONE_ID }),
          {
            ...aTemplateLineRow({ id: LINE_TWO_ID }),
            template_line_tag: [{ tag_id: TAG_TWO_ID }],
          },
        ]),
      );
      const { repo, encryption } = setup({
        'rpc:apply_template_line_operations_with_tags': [apply],
        template_line: [read],
      });

      const result = await repo.bulkApplyTemplateLineOperations({
        templateId: 'template-1',
        budgetIds: [BUDGET_ID],
        deleteIds: ['deleted'],
        updatedLines: [{ id: LINE_ONE_ID, tagIds: [TAG_ONE_ID] }],
        createdLines: [
          {
            ...LINE,
            id: LINE_TWO_ID,
            excludedBudgetIds: [BUDGET_ID],
            tagIds: [TAG_TWO_ID],
          },
        ],
      });

      expect(apply.argsOf('rpc')).toEqual([
        [
          {
            p_template_id: 'template-1',
            p_budget_ids: [BUDGET_ID],
            p_delete_ids: ['deleted'],
            p_updated_lines: [{ id: LINE_ONE_ID }],
            p_created_lines: [
              {
                ...LINE_COLUMNS,
                id: LINE_TWO_ID,
                excluded_budget_ids: [BUDGET_ID],
              },
            ],
            p_line_tag_pairs: [
              { template_line_id: LINE_ONE_ID, tag_ids: [TAG_ONE_ID] },
              { template_line_id: LINE_TWO_ID, tag_ids: [TAG_TWO_ID] },
            ],
          },
        ],
      ]);
      expect(encryption.ensureDekFor).toHaveBeenCalledTimes(1);
      expect(read.argsOf('in')).toEqual([['id', [LINE_ONE_ID, LINE_TWO_ID]]]);
      expect(result).toMatchObject({
        affectedBudgetIds: [BUDGET_ID],
        updatedLines: [{ id: LINE_ONE_ID, tagIds: [] }],
        createdLines: [{ id: LINE_TWO_ID, tagIds: [TAG_TWO_ID] }],
      });
    });

    it('reads no line back when it only deletes', async () => {
      const { repo } = setup({
        'rpc:apply_template_line_operations_with_tags': [query()],
      });

      expect(
        await repo.bulkApplyTemplateLineOperations({
          ...OPERATIONS,
          deleteIds: ['line-1'],
        }),
      ).toEqual({ affectedBudgetIds: [], updatedLines: [], createdLines: [] });
    });

    it('refuses a malformed line before calling the database', async () => {
      const { repo } = setup({});

      await expect(
        repo.bulkApplyTemplateLineOperations({
          ...OPERATIONS,
          updatedLines: [{ id: 'invalid-id' }],
        }),
      ).rejects.toMatchObject({
        code: 'ERR_TEMPLATE_UPDATE_FAILED',
        loggingContext: {
          operation: 'bulkApplyTemplateLineOperations.updated',
        },
      });
    });
  });
});
