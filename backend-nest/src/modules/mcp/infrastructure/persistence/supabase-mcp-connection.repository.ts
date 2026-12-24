import { Inject, Injectable } from '@nestjs/common';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { SupabaseService } from '@modules/supabase/supabase.service';
import {
  ENCRYPTION_PORT,
  type EncryptionPort,
} from '@modules/encryption/domain/ports/encryption.port';
import { isAccessMode } from '../../domain/access-mode';
import type {
  ActiveMcpConnection,
  McpConnectionSummary,
} from '../../domain/mcp-connection.entity';

/** Service-role grant storage; only the private owner session authenticates data access. */
@Injectable()
export class SupabaseMcpConnectionRepository {
  constructor(
    private readonly supabaseService: SupabaseService,
    @Inject(ENCRYPTION_PORT) private readonly encryption: EncryptionPort,
  ) {}

  /** `null` when the pair has no connection or it was revoked: the caller answers 401. */
  async findActive(
    userId: string,
    clientId: string,
    generation: string,
  ): Promise<ActiveMcpConnection | null> {
    const { data, error } = await this.#table()
      .select('id, mode, wrapped_client_key')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .eq('generation', generation)
      .is('revoked_at', null)
      .maybeSingle();
    // A lookup failure reads as "no grant": the guard answers 401, never 500.
    if (error || !data?.wrapped_client_key || !isAccessMode(data.mode)) {
      return null;
    }
    return {
      id: data.id,
      clientId,
      mode: data.mode,
      clientKey: this.encryption.unwrapSecret(data.wrapped_client_key),
    };
  }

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
    throw new BusinessException(
      ERROR_DEFINITIONS.MCP_CONNECTION_OPERATION_FAILED,
      undefined,
      { operation, userId },
      { cause },
    );
  }
}
