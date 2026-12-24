import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { budgetLineSpreadFromLineCreateSchema } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SpreadBudgetLineFromLineUseCase } from '@modules/budget-line/application/spread-budget-line-from-line.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';

const inputSchema = {
  forecastId: z.uuid().describe('Identifiant de la prévision à lisser'),
  // Same rule as `POST /budget-lines/:id/spread`: two months at least, each once.
  months: budgetLineSpreadFromLineCreateSchema.shape.periods.describe(
    'Mois sur lesquels étaler la dépense ({ month: 1 pour janvier, year }), deux au minimum, chacun une seule fois. Les mois sans budget sont créés depuis le modèle par défaut',
  ),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class SpreadExpenseTool implements McpTool<Args> {
  readonly name = 'spread_expense';
  readonly title = 'Lisser une dépense sur plusieurs mois';
  readonly description =
    'Étale une prévision existante sur plusieurs mois : le montant est réparti en tranches, une par mois, au lieu de peser sur un seul.';
  readonly mode = 'read_write' as const;
  readonly annotations = {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(
    private readonly spreadForecast: SpreadBudgetLineFromLineUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const result = await this.spreadForecast.execute(
      args.forecastId,
      { periods: args.months },
      user,
    );
    const skipped = result.skippedMonths.length
      ? ` Mois laissés de côté faute de modèle : ${result.skippedMonths.map((p) => `${p.month}/${p.year}`).join(', ')}.`
      : '';
    return {
      text: `Dépense lissée sur ${result.lines.length} mois.${skipped}\n${result.lines
        .map((l) => `- [${l.id}] ${l.name} · ${l.amount}`)
        .join('\n')}`,
    };
  }
}
