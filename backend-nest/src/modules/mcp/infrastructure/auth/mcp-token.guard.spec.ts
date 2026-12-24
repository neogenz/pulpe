import { getLoggerToken } from 'nestjs-pino';
import { createMockAuthenticatedUser, doubleOf } from '@/test/test-mocks';
import { describe, expect, it } from 'bun:test';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { ClsService } from 'nestjs-cls';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { SupabaseMcpConnectionRepository } from '../persistence/supabase-mcp-connection.repository';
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

describe('MCP token resource', () => {
  it.each([
    [RESOURCE, true],
    ['https://API.PULPE.APP:443/mcp', true],
    ['https://api.pulpe.app/other', false],
    ['https://other.example/mcp', false],
  ] as const)(
    'compares canonical resource URLs without widening the audience: %s',
    async (resource, accepted) => {
      const config = new ConfigService({
        MCP_RESOURCE_URL: 'https://API.PULPE.APP:443/mcp',
        MCP_UPSTREAM_CLIENT_ID: 'private-client',
      });
      const module = await Test.createTestingModule({
        providers: [
          McpTokenGuard,
          { provide: ConfigService, useValue: config },
          {
            provide: getLoggerToken(McpTokenGuard.name),
            useValue: { warn: () => {} },
          },
          { provide: ClsService, useValue: { isActive: () => false } },
          {
            provide: SupabaseService,
            useValue: {
              createAuthenticatedClient: () => ({
                auth: {
                  getUser: async () => ({
                    data: {
                      user: {
                        id: 'owner',
                        email: 'owner@test.invalid',
                        user_metadata: { currency: 'EUR' },
                      },
                    },
                    error: null,
                  }),
                },
              }),
            },
          },
          {
            provide: ENCRYPTION_PORT,
            useValue: { ensureUserDEK: async () => {} },
          },
          {
            provide: SupabaseMcpConnectionRepository,
            useValue: {
              findActive: async () => ({ clientKey: Buffer.alloc(32) }),
            },
          },
        ],
      }).compile();
      try {
        const context = new ExecutionContextHost([
          {
            auth: {
              resource: new URL(resource),
              clientId: 'pulpe_client',
              extra: {
                userId: 'owner',
                generation: 'generation',
                upstreamAccessToken: 'private-token',
              },
            },
          },
          { setHeader: () => {} },
        ]);
        const decision = module.get(McpTokenGuard).canActivate(context);
        if (accepted) {
          await expect(decision).resolves.toBe(true);
          expect(
            context.switchToHttp().getRequest<McpRequest>().user?.currency,
          ).toBe('EUR');
        } else await expect(decision).rejects.toThrow('Unauthorized');
        expect(
          new ProtectedResourceMetadataController(config).root().resource,
        ).toBe(RESOURCE);
      } finally {
        await module.close();
      }
    },
  );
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
