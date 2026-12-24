import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { DuplicateTemplateUseCase } from '@modules/budget-template/application/duplicate-template.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  templateId: z.uuid().describe('Modèle à copier'),
  name: z.string().min(1).max(100).describe('Nom de la copie'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class DuplicateTemplateTool implements McpTool<Args> {
  readonly name = 'duplicate_template';
  readonly title = 'Dupliquer un modèle';
  readonly description =
    'Copie un modèle sous un nouveau nom avec toutes ses prévisions et leurs tags, pour en faire une variante (par exemple « Mois été »). La copie n’est jamais le modèle par défaut. 5 modèles au plus par utilisateur.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly duplicateTemplate: DuplicateTemplateUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { template, lines } = await this.duplicateTemplate.execute(
      args.templateId,
      args.name,
      user,
    );
    return {
      text: `Modèle dupliqué (id ${template.id}) : ${template.name}. Prévisions copiées : ${lines.length}. La copie n’est pas le modèle par défaut.`,
    };
  }
}
