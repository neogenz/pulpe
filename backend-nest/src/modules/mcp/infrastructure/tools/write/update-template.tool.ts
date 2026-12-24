import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { budgetTemplateUpdateSchema } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { UpdateTemplateUseCase } from '@modules/budget-template/application/update-template.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';
import { askUser } from './elicitation';

const inputSchema = {
  templateId: z.uuid().describe('Modèle à modifier'),
  name: budgetTemplateUpdateSchema.shape.name.describe('Nouveau nom'),
  description: budgetTemplateUpdateSchema.shape.description.describe(
    'Nouvelle description',
  ),
  isDefault: z
    .boolean()
    .optional()
    .describe(
      'En faire le modèle par défaut, seulement si l’utilisateur le demande',
    ),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class UpdateTemplateTool implements McpTool<Args> {
  readonly name = 'update_template';
  readonly title = 'Modifier un modèle';
  readonly description =
    'Renomme un modèle, change sa description ou en fait le modèle par défaut. Seuls les champs fournis changent ; ses prévisions et les mois déjà créés ne bougent pas.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly updateTemplate: UpdateTemplateUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { templateId, name, description, isDefault } = args;
    if (
      name === undefined &&
      description === undefined &&
      isDefault === undefined
    ) {
      return askUser(
        'ce qui change sur ce modèle : nom, description ou modèle par défaut, puis rappelle update_template.',
      );
    }

    const template = await this.updateTemplate.execute(
      templateId,
      { name, description, isDefault },
      user,
    );
    return {
      text: `Modèle modifié (id ${template.id}) : ${template.name}${template.isDefault ? ' · par défaut' : ''}.`,
    };
  }
}
