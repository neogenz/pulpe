import { Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { InfoLogger } from '@common/logger';
import { SupabaseService } from '@modules/supabase/supabase.service';
import type {
  McpActivity,
  NewMcpActivity,
  McpActivityPage,
} from '../../domain/mcp-activity.entity';

/** Service-role table. A failed write is logged, never surfaced: the tool call already happened. */
@Injectable()
export class SupabaseMcpActivityRepository {
  constructor(
    private readonly supabaseService: SupabaseService,
    @InjectPinoLogger(SupabaseMcpActivityRepository.name)
    private readonly logger: InfoLogger,
  ) {}

  /** Never rejects: the tool call already happened, so a failed write is logged and the caller sees the tool's own outcome. */
  async record(activity: NewMcpActivity): Promise<void> {
    try {
      const { error } = await this.#table().insert({
        connection_id: activity.connectionId,
        user_id: activity.userId,
        tool: activity.tool,
        outcome: activity.outcome,
      });
      if (error) throw error;
    } catch {
      this.logger.warn(
        { operation: 'mcpActivity.record', userId: activity.userId },
        'Agent activity could not be recorded',
      );
    }
  }

  /** Newest first. Scoped by `userId` so a foreign connection id reads as empty. */
  async listByConnection(
    userId: string,
    connectionId: string,
    page: McpActivityPage,
  ): Promise<McpActivity[]> {
    const { data, error } = await this.#table()
      .select('tool, outcome, created_at')
      .eq('user_id', userId)
      .eq('connection_id', connectionId)
      .order('created_at', { ascending: false })
      .limit(page.limit);
    if (error) {
      this.logger.warn(
        { operation: 'mcpActivity.list', userId },
        'Agent activity could not be read',
      );
      return [];
    }
    return data.map((row) => ({
      tool: row.tool,
      outcome: row.outcome === 'error' ? 'error' : 'ok',
      createdAt: row.created_at,
    }));
  }

  /** Retention: the privacy policy announces twelve months. */
  async purgeOlderThan(date: Date): Promise<void> {
    const { error } = await this.#table()
      .delete()
      .lt('created_at', date.toISOString());
    if (error) {
      this.logger.warn(
        { operation: 'mcpActivity.purge' },
        'Agent activity purge failed',
      );
    }
  }

  #table() {
    return this.supabaseService.getServiceRoleClient().from('mcp_activity');
  }
}
