import { Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { currentBudgetPeriod } from '@common/utils/business-calendar-date';
import type {
  McpReadTool,
  McpToolResult,
} from '../../../domain/mcp-tool.entity';
import { GetMonthTool } from './get-month.tool';

@Injectable()
export class GetCurrentMonthTool implements McpReadTool {
  readonly name = 'get_current_month';
  readonly title = 'Budget du mois en cours';
  readonly description =
    'Rend le budget du mois en cours : prévisions, mouvements réels et totaux (revenus, dépenses, épargne, disponible). Les montants sont dans la devise de l’utilisateur.';
  readonly mode = 'read' as const;
  readonly inputSchema = {};

  constructor(private readonly month: GetMonthTool) {}

  execute(_args: unknown, user: AuthenticatedUser): Promise<McpToolResult> {
    return this.month.execute(currentBudgetPeriod(user.payDayOfMonth), user);
  }
}
