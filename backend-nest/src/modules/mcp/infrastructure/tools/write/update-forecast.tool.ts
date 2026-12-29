import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { UpdateBudgetLineUseCase } from '@modules/budget-line/application/update-budget-line.use-case';
import type {
  McpWriteTool,
  McpToolResult,
} from '../../../domain/mcp-tool.entity';
import { ResolveCurrencyUseCase } from '../../../application/resolve-currency.use-case';
import { askAmountInCurrency, askUser } from './elicitation';
import {
  newAmount,
  newCurrency,
  newKind,
  newName,
  newRecurrence,
} from './input-fields';

const inputSchema = {
  forecastId: z.uuid().describe('Identifiant de la prévision à modifier'),
  name: newName,
  amount: newAmount,
  kind: newKind,
  recurrence: newRecurrence,
  currency: newCurrency,
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class UpdateForecastTool implements McpWriteTool<Args> {
  readonly name = 'update_forecast';
  readonly title = 'Modifier une prévision';
  readonly description =
    'Modifie une prévision existante : intitulé, montant, nature ou fréquence. Seuls les champs fournis changent. La prévision est alors marquée ajustée à la main : une modification du modèle ne la changera plus. Pour plusieurs mois : adjust_over_months ; pour le modèle : edit_template_lines.';
  readonly mode = 'read_write' as const;
  readonly destructive = true;
  readonly idempotent = true;
  readonly inputSchema = inputSchema;

  constructor(
    private readonly updateForecast: UpdateBudgetLineUseCase,
    private readonly resolveCurrency: ResolveCurrencyUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { forecastId, currency, amount, ...rest } = args;
    if (currency !== undefined && amount === undefined) {
      return askAmountInCurrency(this.name);
    }
    // Written over `rest`, not a field list: a field added later counts as a change.
    if (
      amount === undefined &&
      Object.values(rest).every((v) => v === undefined)
    ) {
      return askUser(
        'ce qu’il faut modifier sur cette prévision (intitulé, montant, nature ou fréquence), puis rappelle update_forecast.',
      );
    }
    const money =
      amount == null
        ? {}
        : await this.resolveCurrency.execute(amount, currency, user);
    const updated = await this.updateForecast.execute(
      forecastId,
      { id: forecastId, ...rest, ...money, isManuallyAdjusted: true },
      user,
    );
    return {
      text: `Prévision modifiée (id ${updated.id}) : ${updated.name}, ${updated.amount}.`,
    };
  }
}
