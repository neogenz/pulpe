import { getLoggerToken } from 'nestjs-pino';
import { describe, expect, it } from 'bun:test';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { ProtectedResourceMetadataController } from '../http/protected-resource-metadata.controller';
import { McpTokenGuard, type McpRequest } from './mcp-token.guard';
import { createMockPinoLogger } from '@/test/test-mocks';

const RESOURCE = 'https://api.pulpe.app/mcp';

const owner = {
  id: 'owner',
  email: 'owner@test.invalid',
  user_metadata: { currency: 'EUR' },
};

type EnsureDekFor = (user: { id: string; clientKey: Buffer }) => Promise<void>;

async function runGuard({
  resource = RESOURCE,
  user = owner,
  mode = 'read_write',
  ensureDekFor = async () => {},
}: {
  resource?: string;
  user?: object;
  mode?: string;
  ensureDekFor?: EnsureDekFor;
} = {}) {
  const clientKey = Buffer.alloc(32, 7);
  const config = new ConfigService({
    MCP_RESOURCE_URL: 'https://API.PULPE.APP:443/mcp',
    MCP_UPSTREAM_CLIENT_ID: 'private-client',
  });
  const request = {
    auth: {
      resource: new URL(resource),
      clientId: 'pulpe_client',
      extra: {
        userId: 'owner',
        upstreamAccessToken: 'private-token',
        connectionId: 'connection-1',
        mode,
        wrappedClientKey: 'wrapped',
      },
    },
  } as unknown as McpRequest;
  const module = await Test.createTestingModule({
    providers: [
      McpTokenGuard,
      { provide: ConfigService, useValue: config },
      {
        provide: getLoggerToken(McpTokenGuard.name),
        useValue: createMockPinoLogger(),
      },
      {
        provide: SupabaseService,
        useValue: {
          createAuthenticatedClient: () => ({
            auth: { getUser: async () => ({ data: { user }, error: null }) },
          }),
        },
      },
      {
        provide: ENCRYPTION_PORT,
        useValue: { ensureDekFor, unwrapSecret: () => clientKey },
      },
    ],
  }).compile();
  try {
    const decision = await module
      .get(McpTokenGuard)
      .canActivate(new ExecutionContextHost([request, { setHeader: () => {} }]))
      .catch((error: Error) => error);
    return { decision, request, clientKey, config };
  } finally {
    await module.close();
  }
}

describe('MCP token resource', () => {
  it.each([
    [RESOURCE, true],
    ['https://API.PULPE.APP:443/mcp', true],
    ['https://api.pulpe.app/other', false],
    ['https://other.example/mcp', false],
  ] as const)(
    'compares canonical resource URLs without widening the audience: %s',
    async (resource, accepted) => {
      const { decision, request, config } = await runGuard({ resource });

      if (accepted) {
        expect(decision).toBe(true);
        expect(request.user?.currency).toBe('EUR');
      } else expect(decision).toMatchObject({ message: 'Unauthorized' });
      expect(
        new ProtectedResourceMetadataController(config).root().resource,
      ).toBe(RESOURCE);
    },
  );
});

describe('MCP connection of a request', () => {
  it('hands the connection and the vault key to the controller', async () => {
    const { decision, request, clientKey } = await runGuard();

    expect(decision).toBe(true);
    expect(request.mcpConnection).toMatchObject({
      id: 'connection-1',
      mode: 'read_write',
    });
    expect(request.user?.clientKey).toEqual(clientKey);
  });

  it.each([
    ['another user', { user: { ...owner, id: 'someone-else' } }],
    [
      'an account scheduled for deletion',
      { user: { ...owner, app_metadata: { scheduledDeletionAt: 'soon' } } },
    ],
    ['an unknown mode', { mode: 'admin' }],
  ])('refuses %s', async (_, given) => {
    const { decision, request } = await runGuard(given);

    expect(decision).toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(request.user).toBeUndefined();
    expect(request.mcpConnection).toBeUndefined();
  });

  it('refuses the key of another vault and wipes it', async () => {
    const seen: Parameters<EnsureDekFor>[] = [];
    const { decision, request } = await runGuard({
      ensureDekFor: async (...args) => {
        seen.push(args);
        throw new Error('wrong vault');
      },
    });

    expect(decision).toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(seen).toEqual([[{ id: 'owner', clientKey: Buffer.alloc(32) }]]);
    expect(request.user).toBeUndefined();
  });
});
