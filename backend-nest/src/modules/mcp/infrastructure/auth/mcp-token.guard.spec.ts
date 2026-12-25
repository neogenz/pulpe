import { getLoggerToken } from 'nestjs-pino';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import { describe, expect, it } from 'bun:test';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import type { SupabaseMcpActivityRepository } from '../persistence/supabase-mcp-activity.repository';
import { ProtectedResourceMetadataController } from '../http/protected-resource-metadata.controller';
import { McpTokenGuard, type McpRequest } from './mcp-token.guard';
import { ListToolsUseCase } from '../../application/list-tools.use-case';
import {
  CallToolUseCase,
  McpToolNotAvailableError,
} from '../../application/call-tool.use-case';
import type { McpTool } from '../../domain/mcp-tool.entity';
import { askUser } from '../tools/write/elicitation';

const RESOURCE = 'https://api.pulpe.app/mcp';

const owner = {
  id: 'owner',
  email: 'owner@test.invalid',
  user_metadata: { currency: 'EUR' },
};

async function runGuard({
  resource = RESOURCE,
  user = owner,
  mode = 'read_write',
  ensureUserDEK = async () => {},
}: {
  resource?: string;
  user?: object;
  mode?: string;
  ensureUserDEK?: (userId: string, clientKey: Buffer) => Promise<void>;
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
        useValue: { warn: () => {} },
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
        useValue: { ensureUserDEK, unwrapSecret: () => clientKey },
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
    const seen: Buffer[] = [];
    const { decision, request } = await runGuard({
      ensureUserDEK: async (_, clientKey) => {
        seen.push(clientKey);
        throw new Error('wrong vault');
      },
    });

    expect(decision).toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(seen).toEqual([Buffer.alloc(32)]);
    expect(request.user).toBeUndefined();
  });
});

describe('tool catalog by access mode', () => {
  const tool = (name: string, mode: 'read' | 'read_write'): McpTool => ({
    name,
    title: name,
    description: name,
    mode,
    annotations: {
      readOnlyHint: mode === 'read',
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {},
    execute: async () => ({ text: name }),
  });
  const list = new ListToolsUseCase([
    tool('r', 'read'),
    tool('w', 'read_write'),
    { ...tool('q', 'read_write'), execute: async () => askUser('x') },
  ]);
  const recorded: string[] = [];
  const call = new CallToolUseCase(
    list,
    doubleOf<SupabaseMcpActivityRepository>({
      record: async (a) => {
        recorded.push(`${a.tool}:${a.outcome}`);
      },
    }),
    { user: createMockAuthenticatedUser() } as AuthenticatedSupabaseProvider,
  );
  const conn = (mode: 'read' | 'read_write') => ({
    id: 'conn-1',
    clientId: 'c',
    mode,
    clientKey: Buffer.alloc(32),
  });

  it('hides write tools from a read connection and refuses direct calls', async () => {
    expect(list.execute('read').map((t) => t.name)).toEqual(['r']);
    expect(list.execute('read_write').map((t) => t.name)).toEqual([
      'r',
      'w',
      'q',
    ]);
    expect(call.execute(conn('read'), 'w', {})).rejects.toBeInstanceOf(
      McpToolNotAvailableError,
    );
    expect((await call.execute(conn('read_write'), 'w', {})).text).toBe('w');
  });

  it('logs write tool calls only, with their outcome and nothing else', async () => {
    recorded.length = 0;
    await call.execute(conn('read_write'), 'r', {});
    await call.execute(conn('read_write'), 'w', { amount: 1234.56 });
    expect(recorded).toEqual(['w:ok']);
  });

  it('keeps a question back to the user out of the activity log', async () => {
    recorded.length = 0;
    await call.execute(conn('read_write'), 'q', {});
    expect(recorded).toEqual([]);
    await call.execute(conn('read_write'), 'w', {});
    expect(recorded).toEqual(['w:ok']);
  });
});
