import { Injectable } from '@nestjs/common';
import { getBudgetPeriodForDate, parseIsoDateLocal } from 'pulpe-shared';
import { formatBusinessCalendarDate } from '@common/utils/business-calendar-date';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import { ReadTagsInProcessUseCase } from '@modules/tag/application/read-tags-in-process.use-case';
import type { McpTool, McpToolResult } from '../../../domain/mcp-tool.entity';
import { renderMonth, tagNames } from './month-report';

@Injectable()
export class GetCurrentMonthTool implements McpTool {
  readonly name = 'get_current_month';
  readonly title = 'Budget du mois en cours';
  readonly description =
    'Rend le budget du mois en cours : prévisions, mouvements réels et totaux (revenus, dépenses, épargne, disponible). Les montants sont dans la devise de l’utilisateur.';
  readonly mode = 'read' as const;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false as const,
  };
  readonly inputSchema = {};

  constructor(
    private readonly budgets: ReadBudgetMonthUseCase,
    private readonly tags: ReadTagsInProcessUseCase,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  async execute(): Promise<McpToolResult> {
    const { month, year } = getBudgetPeriodForDate(
      parseIsoDateLocal(formatBusinessCalendarDate()),
      this.session.user.payDayOfMonth,
    );
    const [details, tags] = await Promise.all([
      this.budgets.readMonth(month, year),
      this.tags.list(),
    ]);
    if (!details) {
      return { text: `Aucun budget pour ${month}/${year}.` };
    }
    return { text: renderMonth(details, tagNames(tags)) };
  }
}
