import { describe, expect, it, mock } from 'bun:test';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import type { FindTemplateUseCase } from '@modules/budget-template/application/find-template.use-case';
import type { FindTemplateLinesUseCase } from '@modules/budget-template/application/find-template-lines.use-case';
import type { CheckTemplateUsageUseCase } from '@modules/budget-template/application/check-template-usage.use-case';
import type { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
import type {
  BudgetTemplate,
  TemplateLinesBySide,
  TemplateUsageBudget,
} from '@modules/budget-template/domain/budget-template.entity';
import type { Tag } from '@modules/tag/domain/tag.entity';
import { GetTemplateTool } from './get-template.tool';

const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser();
const TAG_ID = '22222222-2222-4222-8222-222222222222';

type TemplateDetails = TemplateLinesBySide & {
  template: BudgetTemplate;
  months: TemplateUsageBudget[];
};

const details = (overrides: Partial<TemplateDetails> = {}): TemplateDetails =>
  ({
    template: {
      id: TEMPLATE_ID,
      name: 'Mois standard',
      description: null,
      isDefault: true,
    },
    lines: [
      {
        id: 'line-1',
        kind: 'expense',
        name: 'Loyer',
        amount: 1500.004,
        recurrence: 'fixed',
        tagIds: [TAG_ID],
      },
      {
        id: 'line-2',
        kind: 'saving',
        name: 'Voyage',
        amount: 200,
        recurrence: 'one_off',
        tagIds: [],
      },
    ],
    separatedAccounts: [],
    months: [],
    ...overrides,
  }) as TemplateDetails;

const toolFor = (
  { template, months, ...lines }: TemplateDetails,
  findTemplate = mock(async (..._args: unknown[]) => template),
) =>
  new GetTemplateTool(
    { execute: findTemplate } as unknown as FindTemplateUseCase,
    doubleOf<FindTemplateLinesUseCase>({ execute: async () => lines }),
    doubleOf<CheckTemplateUsageUseCase>({
      execute: async () => ({
        isUsed: months.length > 0,
        budgetCount: months.length,
        budgets: months,
      }),
    }),
    doubleOf<FindAllTagsUseCase>({
      execute: async () => [{ id: TAG_ID, name: 'Logement' }] as Tag[],
    }),
  );

describe('GetTemplateTool', () => {
  it('should list one line per forecast with id, nature, amount, frequency and tag names', async () => {
    const { text } = await toolFor(details()).execute(
      { templateId: TEMPLATE_ID },
      user,
    );

    expect(text).toContain(
      `Modèle « Mois standard » (id ${TEMPLATE_ID}) · par défaut`,
    );
    expect(text).toContain('Prévisions (2)');
    expect(text).toContain(
      '- [line-1] Dépense · Loyer · 1500 · Mensuel · Tags : Logement',
    );
    expect(text).toContain('- [line-2] Épargne · Voyage · 200 · Ponctuel');
    expect(text).not.toContain('Voyage · 200 · Ponctuel ·');
  });

  it('should list the months built from the template', async () => {
    const { text } = await toolFor(
      details({
        months: [
          { id: 'b1', month: 11, year: 2026, description: '' },
          { id: 'b2', month: 10, year: 2026, description: '' },
        ],
      }),
    ).execute({ templateId: TEMPLATE_ID }, user);

    expect(text).toContain(
      'Mois créés depuis ce modèle (2) : 11/2026, 10/2026',
    );
  });

  it('should say when no month was built from the template', async () => {
    const { text } = await toolFor(details()).execute(
      { templateId: TEMPLATE_ID },
      user,
    );

    expect(text).toContain('Aucun mois créé depuis ce modèle.');
  });

  // CA21, CA32: the separated line is quoted apart, outside the template lines.
  it('should list the lines of a separated account in their own block', async () => {
    const { text } = await toolFor(
      details({
        separatedAccounts: [
          {
            accountId: 'chantier',
            accountName: 'Chantier Dupont',
            lines: [
              {
                id: 'line-3',
                kind: 'expense',
                name: 'Assurance chantier',
                amount: 200,
                recurrence: 'fixed',
                tagIds: [],
              },
            ] as unknown as TemplateDetails['lines'],
          },
        ],
      }),
    ).execute({ templateId: TEMPLATE_ID }, user);

    expect(text).toContain('Séparés du budget (hors des totaux du modèle)');
    expect(text).toContain('Chantier Dupont (id chantier) · Prévisions (1)');
    expect(text).toContain(
      '- [line-3] Dépense · Assurance chantier · 200 · Mensuel',
    );
    expect(text.indexOf('Assurance chantier')).toBeGreaterThan(
      text.indexOf('Voyage'),
    );
  });

  it('should reject when the template is unknown or foreign', async () => {
    const failure = new Error('TEMPLATE_NOT_FOUND');
    const findTemplate = mock(async (..._args: unknown[]) => {
      throw failure;
    });

    await expect(
      toolFor(details(), findTemplate).execute(
        { templateId: TEMPLATE_ID },
        user,
      ),
    ).rejects.toBe(failure);
    expect(findTemplate).toHaveBeenCalledWith(TEMPLATE_ID, user);
  });

  it('should be a read tool, hence listed for read-only connections', () => {
    const tool = toolFor(details());

    expect(tool.name).toBe('get_template');
    expect(tool.mode).toBe('read');
    expect(tool.annotations).toEqual({
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    });
  });
});
