import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import {
  budgetSchema,
  TRANSACTION_SEARCH_QUERY_MIN_LENGTH,
  TRANSACTION_SEARCH_QUERY_MAX_LENGTH,
} from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { SearchTransactionsUseCase } from '@modules/transaction/application/search-transactions.use-case';
import { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';
import { askUser } from '../write/elicitation';
import { KIND_LABEL, round, tagNames, tagSuffix } from './month-report';

const inputSchema = {
  query: z
    .string()
    .min(TRANSACTION_SEARCH_QUERY_MIN_LENGTH)
    .max(TRANSACTION_SEARCH_QUERY_MAX_LENGTH)
    .optional()
    .describe('Terme cherché dans l’intitulé, par exemple « courses »'),
  tagIds: z
    .array(z.uuid())
    .min(1)
    .optional()
    .describe(
      'Ids de tags (voir list_tags) : rend les éléments qui portent au moins un de ces tags',
    ),
  years: z
    .array(budgetSchema.shape.year)
    .optional()
    .describe('Années auxquelles limiter la recherche. Défaut : toutes'),
};

type Args = z.infer<z.ZodObject<typeof inputSchema>>;

@Injectable()
export class SearchMovementsTool implements McpTool<Args> {
  readonly name = 'search_movements';
  readonly title = 'Chercher un mouvement ou une prévision';
  readonly description =
    'Cherche par intitulé ou par tag dans les mouvements réels et les prévisions de tous les mois. Rend les cinquante résultats les plus récents, avec leur mois et leurs tags.';
  readonly mode = 'read' as const;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = inputSchema;

  constructor(
    private readonly search: SearchTransactionsUseCase,
    private readonly findTags: FindAllTagsUseCase,
    private readonly users: SupabaseUserRepository,
  ) {}

  async execute(args: Args, user: AuthenticatedUser): Promise<McpToolResult> {
    if (args.query === undefined && !args.tagIds?.length) {
      return askUser(
        'Quel intitulé ou quel tag chercher ? Appelle list_tags pour les ids de tags.',
      );
    }
    const [results, tags, accounts] = await Promise.all([
      this.search.execute(
        { q: args.query, years: args.years, tagIds: args.tagIds },
        user,
      ),
      this.findTags.execute(user),
      this.users.findSideAccounts(),
    ]);
    const subject = args.query === undefined ? '' : ` pour « ${args.query} »`;
    if (results.length === 0) {
      return { text: `Aucun résultat${subject}.` };
    }
    const names = tagNames(tags);
    const row = (r: (typeof results)[number]) =>
      `- [${r.id}] ${r.itemType === 'transaction' ? 'Mouvement' : 'Prévision'} · ${KIND_LABEL[r.kind]} · ${r.name} · ${round(r.amount)} · ${r.month}/${r.year} (budget ${r.budgetId})${tagSuffix(r.tagIds ?? [], names)}`;
    const separatedNames = new Map(
      accounts
        .filter((account) => account.separatedFromBudget)
        .map((account) => [account.id, account.name]),
    );
    const isSeparated = (r: (typeof results)[number]) =>
      r.accountId !== null && separatedNames.has(r.accountId);
    const budgetSide = results.filter((r) => !isSeparated(r));
    // Cited apart, under their account, so a sum of the results above stays the budget's.
    const separated = results
      .filter(isSeparated)
      .map(
        (r) =>
          `${row(r)} · Compte séparé : ${separatedNames.get(r.accountId!)}`,
      );
    return {
      text: [
        `Résultats${subject} (${budgetSide.length})`,
        ...budgetSide.map(row),
        ...(separated.length > 0
          ? [
              '',
              `Séparés du budget (hors du décompte et des totaux ci-dessus) (${separated.length})`,
              ...separated,
            ]
          : []),
      ].join('\n'),
    };
  }
}
