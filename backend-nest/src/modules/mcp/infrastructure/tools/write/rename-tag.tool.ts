import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { tagCreateSchema } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { UpdateTagUseCase } from '@modules/tag/application/update-tag.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  tagId: z.uuid().describe('Identifiant du tag à renommer'),
  name: tagCreateSchema.shape.name.describe('Nouveau nom, 1 à 30 caractères'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class RenameTagTool implements McpTool<Args> {
  readonly name = 'rename_tag';
  readonly title = 'Renommer un tag';
  readonly description =
    'Renomme un tag. Le nouveau nom s’affiche partout où le tag est posé.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly updateTag: UpdateTagUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const tag = await this.updateTag.execute(
      args.tagId,
      { name: args.name },
      user,
    );
    return { text: `Tag renommé (id ${tag.id}) : « ${tag.name} ».` };
  }
}
