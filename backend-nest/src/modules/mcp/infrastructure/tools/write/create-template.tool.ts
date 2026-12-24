import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { budgetTemplateCreateSchema } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { CreateTemplateUseCase } from '@modules/budget-template/application/create-template.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  name: budgetTemplateCreateSchema.shape.name.describe('Nom du modèle'),
  description: budgetTemplateCreateSchema.shape.description.describe(
    'Description libre du modèle, facultative',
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
export class CreateTemplateTool implements McpTool<Args> {
  readonly name = 'create_template';
  readonly title = 'Créer un modèle';
  readonly description =
    'Crée un modèle de mois vide, à remplir ensuite avec edit_template_lines. 5 modèles au plus par utilisateur.';
  readonly mode = 'read_write' as const;
  // isDefault takes the default flag off the current default template.
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly createTemplate: CreateTemplateUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { template } = await this.createTemplate.execute(
      {
        name: args.name,
        description: args.description,
        isDefault: args.isDefault ?? false,
        lines: [],
      },
      user,
    );
    return {
      text: `Modèle créé (id ${template.id}) : ${template.name}. Ajoute ses prévisions avec edit_template_lines.`,
    };
  }
}
