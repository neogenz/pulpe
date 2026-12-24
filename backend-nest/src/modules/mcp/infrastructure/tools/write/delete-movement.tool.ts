import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { RemoveTransactionUseCase } from '@modules/transaction/application/remove-transaction.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  movementId: z
    .uuid()
    .describe(
      'Identifiant d’un mouvement (ligne Mouvement de get_month, get_current_month ou search_movements). Un identifiant de prévision est refusé',
    ),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class DeleteMovementTool implements McpTool<Args> {
  readonly name = 'delete_movement';
  readonly title = 'Supprimer un mouvement';
  readonly description =
    'Supprime définitivement un mouvement réel. À n’appeler qu’après confirmation explicite de l’utilisateur.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(private readonly removeMovement: RemoveTransactionUseCase) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    await this.removeMovement.execute(args.movementId, user, {
      mustExist: true,
    });
    return { text: `Mouvement supprimé (id ${args.movementId}).` };
  }
}
