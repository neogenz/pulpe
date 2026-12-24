import { Injectable } from '@nestjs/common';
import { getBudgetPeriodForDate, parseIsoDateLocal } from 'pulpe-shared';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { formatBusinessCalendarDate } from '@common/utils/business-calendar-date';
import { ReadBudgetMonthUseCase } from '@modules/budget/application/read-budget-month.use-case';
import { FindAllTagsUseCase } from '@modules/tag/application/find-all-tags.use-case';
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
    private readonly findTags: FindAllTagsUseCase,
  ) {}

  async execute(
    _args: unknown,
    user: AuthenticatedUser,
  ): Promise<McpToolResult> {
    const { month, year } = getBudgetPeriodForDate(
      parseIsoDateLocal(formatBusinessCalendarDate()),
      user.payDayOfMonth,
    );
    const [details, tags] = await Promise.all([
      this.budgets.readMonth(month, year, user),
      this.findTags.execute(user),
    ]);
    if (!details) {
      return { text: `Aucun budget pour ${month}/${year}.` };
    }
    return { text: renderMonth(details, tagNames(tags)) };
  }
}
