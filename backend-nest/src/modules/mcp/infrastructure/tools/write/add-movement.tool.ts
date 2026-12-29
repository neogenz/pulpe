import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { CreateTransactionUseCase } from '@modules/transaction/application/create-transaction.use-case';
import type {
  McpWriteTool,
  McpToolResult,
} from '../../../domain/mcp-tool.entity';
import { ResolveCurrencyUseCase } from '../../../application/resolve-currency.use-case';
import { askUser } from './elicitation';
import { amount, currency, kind } from './input-fields';

const inputSchema = {
  budgetId: z.uuid().describe('Identifiant du budget du mois visé'),
  name: z.string().min(1).max(100).describe('Intitulé du mouvement'),
  amount,
  kind,
  currency,
  budgetLineId: z
    .uuid()
    .optional()
    .describe('Prévision à laquelle rattacher le mouvement, si demandé'),
  transactionDate: z.iso
    .datetime({ offset: true })
    .optional()
    .describe('Date du mouvement, ISO 8601 avec fuseau. Défaut : maintenant'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class AddMovementTool implements McpWriteTool<Args> {
  readonly name = 'add_movement';
  readonly title = 'Ajouter un mouvement';
  readonly description =
    'Ajoute un mouvement réel (dépense, revenu ou épargne) dans le budget d’un mois, éventuellement rattaché à une prévision.';
  readonly mode = 'read_write' as const;
  readonly destructive = false;
  readonly idempotent = false;
  readonly inputSchema = inputSchema;

  constructor(
    private readonly createTransaction: CreateTransactionUseCase,
    private readonly resolveCurrency: ResolveCurrencyUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    // An épargne that lands nowhere is money the user cannot follow: which
    // prévision it feeds is a decision, not a default.
    if (args.kind === 'saving' && !args.budgetLineId) {
      return askUser(
        'à quelle prévision Épargne rattacher ce montant. Les prévisions du mois sont dans get_current_month ou get_month ; rappelle ensuite add_movement avec budgetLineId.',
      );
    }

    const { currency, ...rest } = args;
    const money = await this.resolveCurrency.execute(
      args.amount,
      currency,
      user,
    );
    const created = await this.createTransaction.execute(
      { ...rest, ...money },
      user,
    );
    const converted =
      money.originalCurrency == null
        ? ''
        : ` (${money.originalAmount} ${money.originalCurrency} au taux ${money.exchangeRate})`;
    return {
      text: `Mouvement ajouté (id ${created.id}) : ${created.name}, ${created.amount}${converted}.`,
    };
  }
}
