import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { RemoveTagUseCase } from '@modules/tag/application/remove-tag.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  tagId: z.uuid().describe('Identifiant du tag à supprimer'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class DeleteTagTool implements McpTool<Args> {
  readonly name = 'delete_tag';
  readonly title = 'Supprimer un tag';
  readonly description =
    'Supprime définitivement un tag : il disparaît de toutes les prévisions, de tous les mouvements et des modèles qui le portent. À n’appeler qu’après confirmation explicite de l’utilisateur.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly removeTag: RemoveTagUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    await this.removeTag.execute(args.tagId, user, { mustExist: true });
    return { text: `Tag supprimé (id ${args.tagId}).` };
  }
}
