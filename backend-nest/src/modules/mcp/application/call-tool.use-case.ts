import { Injectable } from '@nestjs/common';
import type { McpToolResult } from '../domain/mcp-tool.entity';
import { SupabaseMcpActivityRepository } from '../infrastructure/persistence/supabase-mcp-activity.repository';
import type { ActiveMcpConnection } from '../domain/mcp-connection.entity';
import { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { ListToolsUseCase } from './list-tools.use-case';

export class McpToolNotAvailableError extends Error {
  constructor(name: string) {
    super(`Tool "${name}" is not available for this connection`);
  }
}

@Injectable()
export class CallToolUseCase {
  constructor(
    private readonly listTools: ListToolsUseCase,
    private readonly activity: SupabaseMcpActivityRepository,
    private readonly session: AuthenticatedSupabaseProvider,
  ) {}

  /**
   * Dispatch against the mode-filtered catalog: a direct call to a hidden
   * tool is refused. Every write the tool performed lands in the activity log,
   * with its outcome and nothing of its arguments; a reply that changed nothing
   * (`wrote: false`) does not. The outcome is the reply the assistant got: a
   * tool that throws after part of its work landed (a tag_items batch cut
   * short, a recalculation failing after its write) is logged as `error`.
   */
  async execute(
    connection: ActiveMcpConnection,
    name: string,
    args: Record<string, unknown>,
  ): Promise<McpToolResult> {
    const tool = this.listTools
      .execute(connection.mode)
      .find((t) => t.name === name);
    if (!tool) throw new McpToolNotAvailableError(name);
    const { user } = this.session;
    if (tool.mode !== 'read_write') return tool.execute(args, user);
    let result: McpToolResult;
    try {
      result = await tool.execute(args, user);
    } catch (error) {
      await this.#record(connection, user.id, name, 'error');
      throw error;
    }
    // Outside the try, and `record` never rejects: a write that happened is never reported as failed.
    if (result.wrote !== false) {
      await this.#record(connection, user.id, name, 'ok');
    }
    return result;
  }

  #record(
    connection: ActiveMcpConnection,
    userId: string,
    tool: string,
    outcome: 'ok' | 'error',
  ): Promise<void> {
    return this.activity.record({
      connectionId: connection.id,
      userId,
      tool,
      outcome,
    });
  }
}
