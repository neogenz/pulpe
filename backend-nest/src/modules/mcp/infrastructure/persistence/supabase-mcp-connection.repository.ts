import { Injectable } from '@nestjs/common';
import { queryFailed } from '@common/exceptions/query-failed';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { isAccessMode } from '../../domain/access-mode';
import type { McpConnectionSummary } from '../../domain/mcp-connection.entity';

/** Service-role grant storage; only the private owner session authenticates data access. */
@Injectable()
export class SupabaseMcpConnectionRepository {
  constructor(private readonly supabaseService: SupabaseService) {}

  async listActive(userId: string): Promise<McpConnectionSummary[]> {
    const { data, error } = await this.#table()
      .select('id, client_name, mode, authorized_at')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .gt('grant_expires_at', new Date().toISOString())
      .order('authorized_at', { ascending: false });
    if (error) this.#fail('mcpConnection.list', userId, error);
    return (data ?? []).flatMap((row) =>
      isAccessMode(row.mode)
        ? [
            {
              id: row.id,
              clientName: row.client_name,
              mode: row.mode,
              authorizedAt: row.authorized_at,
            },
          ]
        : [],
    );
  }

  /**
   * Marks revoked and destroys the wrapped key.
   * @returns the OAuth client ids whose grant must now be dropped (empty when nothing was active).
   */
  async revoke(userId: string, connectionId?: string): Promise<string[]> {
    let query = this.#table()
      .update({
        revoked_at: new Date().toISOString(),
        wrapped_client_key: null,
        encrypted_upstream: null,
      })
      .eq('user_id', userId)
      .is('revoked_at', null);
    if (connectionId) query = query.eq('id', connectionId);
    const { data, error } = await query.select('client_id');
    if (error) this.#fail('mcpConnection.revoke', userId, error);
    return (data ?? []).map((row) => row.client_id);
  }

  #table() {
    return this.supabaseService.getServiceRoleClient().from('mcp_connection');
  }

  #fail(operation: string, userId: string, cause: unknown): never {
    throw queryFailed(
      ERROR_DEFINITIONS.MCP_CONNECTION_OPERATION_FAILED,
      cause,
      { operation, userId },
    );
  }
}
