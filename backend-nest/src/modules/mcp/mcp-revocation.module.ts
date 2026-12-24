import { Module } from '@nestjs/common';
import { RevokeConnectionUseCase } from './application/revoke-connection.use-case';
import { SupabaseMcpConnectionRepository } from './infrastructure/persistence/supabase-mcp-connection.repository';
import { SupabaseOAuthAuthorizationAdapter } from './infrastructure/oauth/supabase-oauth-authorization.adapter';
import { SupabaseMcpOAuthRepository } from './infrastructure/persistence/supabase-mcp-oauth.repository';
import { McpOAuthProvider } from './infrastructure/oauth/mcp-oauth.provider';
import { OAUTH_AUTHORIZATION_PORT } from './domain/ports/oauth-authorization.port';

/**
 * The slice of the MCP module that other modules may depend on. Encryption
 * (PIN change, recovery) and user (account deletion) import this one, not
 * `McpModule`, which would pull the tool catalog and a cycle with them.
 */
@Module({
  providers: [
    SupabaseMcpOAuthRepository,
    McpOAuthProvider,
    SupabaseMcpConnectionRepository,
    SupabaseOAuthAuthorizationAdapter,
    {
      provide: OAUTH_AUTHORIZATION_PORT,
      useExisting: SupabaseOAuthAuthorizationAdapter,
    },
    RevokeConnectionUseCase,
  ],
  exports: [
    SupabaseMcpOAuthRepository,
    McpOAuthProvider,
    SupabaseMcpConnectionRepository,
    OAUTH_AUTHORIZATION_PORT,
    RevokeConnectionUseCase,
  ],
})
export class McpRevocationModule {}
