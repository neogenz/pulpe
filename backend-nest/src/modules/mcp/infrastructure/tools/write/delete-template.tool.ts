import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { RemoveTemplateUseCase } from '@modules/budget-template/application/remove-template.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  templateId: z.uuid().describe('Modèle à supprimer'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class DeleteTemplateTool implements McpTool<Args> {
  readonly name = 'delete_template';
  readonly title = 'Supprimer un modèle';
  readonly description =
    'Supprime un modèle de mois et ses prévisions. Refusé tant qu’un mois a été créé depuis ce modèle : la réponse liste ces mois. À n’appeler qu’après confirmation explicite de l’utilisateur.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly removeTemplate: RemoveTemplateUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    // A used template makes the use case reject with TEMPLATE_IN_USE (months
    // listed): the error reaches the model and the activity log says `error`.
    await this.removeTemplate.execute(args.templateId, user);
    return { text: `Modèle supprimé (id ${args.templateId}).` };
  }
}
