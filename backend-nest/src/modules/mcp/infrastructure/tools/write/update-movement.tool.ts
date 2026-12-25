import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { UpdateTransactionUseCase } from '@modules/transaction/application/update-transaction.use-case';
import type {
  McpWriteTool,
  McpToolResult,
} from '../../../domain/mcp-tool.entity';
import { ResolveCurrencyUseCase } from '../../../application/resolve-currency.use-case';
import { askAmountInCurrency, askUser } from './elicitation';
import { newAmount, newCurrency, newKind, newName } from './input-fields';

const inputSchema = {
  movementId: z.uuid().describe('Identifiant du mouvement à modifier'),
  name: newName,
  amount: newAmount,
  kind: newKind,
  currency: newCurrency,
  transactionDate: z.iso
    .datetime({ offset: true })
    .optional()
    .describe('Nouvelle date, ISO 8601 avec fuseau'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class UpdateMovementTool implements McpWriteTool<Args> {
  readonly name = 'update_movement';
  readonly title = 'Modifier un mouvement';
  readonly description =
    'Modifie un mouvement réel existant : intitulé, montant, nature ou date. Seuls les champs fournis changent. Un mouvement rattaché à une prévision (« Prévision [id] » dans get_month) garde la nature de cette prévision.';
  readonly mode = 'read_write' as const;
  readonly destructive = true;
  readonly idempotent = true;
  readonly inputSchema = inputSchema;

  constructor(
    private readonly updateMovement: UpdateTransactionUseCase,
    private readonly resolveCurrency: ResolveCurrencyUseCase,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    const { movementId, currency, amount, ...rest } = args;
    if (currency !== undefined && amount === undefined) {
      return askAmountInCurrency(this.name);
    }
    // Written over `rest`, not a field list: a field added later counts as a change.
    if (
      amount === undefined &&
      Object.values(rest).every((v) => v === undefined)
    ) {
      return askUser(
        'ce qu’il faut modifier sur ce mouvement (intitulé, montant, nature ou date), puis rappelle update_movement.',
      );
    }
    const money =
      amount == null
        ? {}
        : await this.resolveCurrency.execute(amount, currency, user);
    const updated = await this.updateMovement.execute(
      movementId,
      { ...rest, ...money },
      user,
    );
    return {
      text: `Mouvement modifié (id ${updated.id}) : ${updated.name}, ${updated.amount}.`,
    };
  }
}
