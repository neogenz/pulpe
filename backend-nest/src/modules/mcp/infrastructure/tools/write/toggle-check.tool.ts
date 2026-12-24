import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ToggleTransactionCheckUseCase } from '@modules/transaction/application/toggle-transaction-check.use-case';
import { ToggleBudgetLineCheckUseCase } from '@modules/budget-line/application/toggle-budget-line-check.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  id: z.uuid().describe('Identifiant du mouvement ou de la prévision'),
  target: z
    .enum(['movement', 'forecast'])
    .describe('movement = un mouvement réel, forecast = une prévision'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class ToggleCheckTool implements McpTool<Args> {
  readonly name = 'toggle_check';
  readonly title = 'Pointer ou dépointer';
  readonly description =
    'Bascule l’état pointé d’un mouvement ou d’une prévision : ce qui était « À pointer » devient « Pointé », et inversement.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    // A toggle: calling it twice returns to the starting state, never idempotent.
    idempotentHint: false,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(
    private readonly toggleMovement: ToggleTransactionCheckUseCase,
    private readonly toggleForecast: ToggleBudgetLineCheckUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const entity =
      args.target === 'movement'
        ? await this.toggleMovement.execute(args.id, user)
        : await this.toggleForecast.execute(args.id, user);
    const label = args.target === 'movement' ? 'Mouvement' : 'Prévision';
    return {
      text: `${label} « ${entity.name} » : ${entity.checkedAt ? 'Pointé' : 'À pointer'}.`,
    };
  }
}
