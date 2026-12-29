import { describe, expect, it, mock } from 'bun:test';
import { ConfigService } from '@nestjs/config';
import type { OAuthClientInformationFull } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { Response } from 'express';
import { ProtectedResourceMetadataController } from '../http/protected-resource-metadata.controller';
import type { SupabaseMcpOAuthRepository } from '../persistence/supabase-mcp-oauth.repository';
import type { SupabaseOAuthAuthorizationAdapter } from './supabase-oauth-authorization.adapter';
import { McpOAuthProvider } from './mcp-oauth.provider';

const RESOURCE = 'https://api.pulpe.app/mcp';
const REDIRECT = 'https://client.test/callback';
const client = {
  client_id: 'pulpe_client',
  redirect_uris: [REDIRECT],
  grant_types: ['authorization_code', 'refresh_token'],
} as OAuthClientInformationFull;

function build(settings: Record<string, string> = {}) {
  const createAuthorization = mock(async (..._args: unknown[]) => 'request-1');
  const provider = new McpOAuthProvider(
    { createAuthorization } as unknown as SupabaseMcpOAuthRepository,
    {} as unknown as SupabaseOAuthAuthorizationAdapter,
    new ConfigService({
      MCP_RESOURCE_URL: 'https://API.PULPE.APP:443/mcp',
      MCP_CONSENT_URL: 'https://app.pulpe.app/mcp-consent',
      ...settings,
    }),
  );
  return { provider, createAuthorization };
}

describe('the audience of a connection', () => {
  const authorize = async (resource: string) => {
    const { provider, createAuthorization } = build();
    const redirect = mock((_url: string) => {});
    await provider.authorize(
      client,
      {
        redirectUri: REDIRECT,
        codeChallenge: 'a'.repeat(43),
        resource: new URL(resource),
      },
      { redirect } as unknown as Response,
    );
    expect(createAuthorization.mock.calls[0]?.[2]).toBe(RESOURCE);
    return redirect.mock.calls[0]?.[0];
  };

  it.each([RESOURCE, 'https://API.PULPE.APP:443/mcp'])(
    'accepts the address of the server, however it is written: %s',
    async (resource) => {
      expect(await authorize(resource)).toBe(
        'https://app.pulpe.app/mcp-consent?authorization_id=request-1',
      );
    },
  );

  it.each(['https://api.pulpe.app/other', 'https://other.example/mcp'])(
    'refuses another one at authorization and at both exchanges: %s',
    async (resource) => {
      const { provider } = build();
      const url = new URL(resource);
      const refused = {
        errorCode: 'invalid_request',
        message: 'Invalid resource',
      };

      await expect(authorize(resource)).rejects.toMatchObject(refused);
      await expect(
        provider.exchangeAuthorizationCode(client, 'code', '', REDIRECT, url),
      ).rejects.toMatchObject(refused);
      await expect(
        provider.exchangeRefreshToken(client, 'token', undefined, url),
      ).rejects.toMatchObject(refused);
    },
  );
});

describe('GET /.well-known/oauth-protected-resource', () => {
  it('publishes the canonical address of the server', () => {
    const { provider } = build({ MCP_UPSTREAM_CLIENT_ID: 'private-client' });

    expect(new ProtectedResourceMetadataController(provider).root()).toEqual({
      resource: RESOURCE,
      authorization_servers: ['https://api.pulpe.app/'],
      bearer_methods_supported: ['header'],
      resource_name: 'Pulpe',
      scopes_supported: ['mcp'],
    });
  });

  it('answers 404 when MCP is off', () => {
    const controller = new ProtectedResourceMetadataController(
      build().provider,
    );

    expect(() => controller.root()).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });
});
