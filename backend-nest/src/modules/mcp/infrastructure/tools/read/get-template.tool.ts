import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { FindTemplateUseCase } from '@modules/budget-template/application/find-template.use-case';
import { FindTemplateLinesUseCase } from '@modules/budget-template/application/find-template-lines.use-case';
import { CheckTemplateUsageUseCase } from '@modules/budget-template/application/check-template-usage.use-case';
import { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';
import { KIND_LABEL, round, tagNames, tagSuffix } from './month-report';

const inputSchema = {
  templateId: z
    .uuid()
    .describe('Modèle à lire. Les modèles sont dans list_templates'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class GetTemplateTool implements McpTool<Args> {
  readonly name = 'get_template';
  readonly title = 'Détail d’un modèle';
  readonly description =
    'Montre un modèle de mois : ses prévisions (nature, intitulé, montant, Mensuel ou Ponctuel, tags) et les mois créés depuis ce modèle. Les identifiants servent à edit_template_lines.';
  readonly mode = 'read' as const;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(
    private readonly findTemplate: FindTemplateUseCase,
    private readonly findLines: FindTemplateLinesUseCase,
    private readonly checkUsage: CheckTemplateUsageUseCase,
    private readonly findTags: FindAllTagsUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { templateId } = args;
    const [template, { lines, separatedAccounts }, { budgets: months }, tags] =
      await Promise.all([
        this.findTemplate.execute(templateId, user),
        this.findLines.execute(templateId, user),
        this.checkUsage.execute(templateId, user),
        this.findTags.execute(user),
      ]);
    const names = tagNames(tags);
    const renderLine = (l: (typeof lines)[number]) =>
      `- [${l.id}] ${KIND_LABEL[l.kind]} · ${l.name} · ${round(l.amount)} · ${l.recurrence === 'fixed' ? 'Mensuel' : 'Ponctuel'}${tagSuffix(l.tagIds, names)}`;

    return {
      text: [
        `Modèle « ${template.name} » (id ${template.id})${template.isDefault ? ' · par défaut' : ''}${template.description ? ` · ${template.description}` : ''}`,
        '',
        `Prévisions (${lines.length})`,
        ...lines.map(renderLine),
        ...(separatedAccounts.length > 0
          ? [
              '',
              'Séparés du budget (hors des totaux du modèle)',
              ...separatedAccounts.flatMap((section) => [
                `${section.accountName} (id ${section.accountId}) · Prévisions (${section.lines.length})`,
                ...section.lines.map(renderLine),
              ]),
            ]
          : []),
        '',
        months.length > 0
          ? `Mois créés depuis ce modèle (${months.length}) : ${months.map((m) => `${m.month}/${m.year}`).join(', ')}`
          : 'Aucun mois créé depuis ce modèle.',
      ].join('\n'),
    };
  }
}
