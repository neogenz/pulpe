import { getLoggerToken } from 'nestjs-pino';
import { describe, expect, it, mock } from 'bun:test';
import { HttpException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { SupabaseService } from '@modules/supabase/supabase.service';
import { ENCRYPTION_PORT } from '@modules/encryption/domain/ports/encryption.port';
import { McpOAuthProvider } from '../oauth/mcp-oauth.provider';
import { McpTokenGuard, type McpRequest } from './mcp-token.guard';
import { createMockPinoLogger } from '@/test/test-mocks';

const owner = {
  id: 'owner',
  email: 'owner@test.invalid',
  user_metadata: { currency: 'EUR' },
};

type EnsureDekFor = (user: { id: string; clientKey: Buffer }) => Promise<void>;

async function runGuard({
  signedIn = true,
  user = owner,
  mode = 'read_write',
  ensureDekFor = async () => {},
}: {
  signedIn?: boolean;
  user?: object;
  mode?: string;
  ensureDekFor?: EnsureDekFor;
} = {}) {
  const clientKey = Buffer.alloc(32, 7);
  const setHeader = mock((..._header: string[]) => {});
  const auth = {
    extra: {
      userId: 'owner',
      upstreamAccessToken: 'private-token',
      connectionId: 'connection-1',
      mode,
      wrappedClientKey: 'wrapped',
    },
  };
  const request = (signedIn ? { auth } : {}) as unknown as McpRequest;
  const module = await Test.createTestingModule({
    providers: [
      McpTokenGuard,
      {
        provide: McpOAuthProvider,
        useValue: { resource: new URL('https://api.pulpe.app/mcp') },
      },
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
      .canActivate(new ExecutionContextHost([request, { setHeader }]))
      .catch((error: Error) => error);
    return { decision, request, clientKey, setHeader };
  } finally {
    await module.close();
  }
}

describe('MCP connection of a request', () => {
  it('hands the connection and the vault key to the controller', async () => {
    const { decision, request, clientKey } = await runGuard();

    expect(decision).toBe(true);
    expect(request.mcpConnection).toEqual({
      id: 'connection-1',
      mode: 'read_write',
    });
    expect(request.user).toMatchObject({ currency: 'EUR', clientKey });
  });

  it.each([
    ['a request without a verified bearer', { signedIn: false }],
    ['another user', { user: { ...owner, id: 'someone-else' } }],
    [
      'an account scheduled for deletion',
      { user: { ...owner, app_metadata: { scheduledDeletionAt: 'soon' } } },
    ],
    ['an unknown mode', { mode: 'admin' }],
  ])('refuses %s', async (_, given) => {
    const { decision, request, setHeader } = await runGuard(given);

    expect(decision).toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(setHeader.mock.calls).toEqual([
      [
        'WWW-Authenticate',
        'Bearer resource_metadata="https://api.pulpe.app/.well-known/oauth-protected-resource/mcp"',
      ],
    ]);
    expect(request.user).toBeUndefined();
    expect(request.mcpConnection).toBeUndefined();
  });

  it('refuses the key of another vault and wipes it', async () => {
    const seen: Parameters<EnsureDekFor>[] = [];
    const { decision, request } = await runGuard({
      ensureDekFor: async (...args) => {
        seen.push(args);
        throw new HttpException('wrong vault', 400);
      },
    });

    expect(decision).toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(seen).toEqual([[{ id: 'owner', clientKey: Buffer.alloc(32) }]]);
    expect(request.user).toBeUndefined();
  });

  it('says to wait, not to sign in again, when too many keys were tried', async () => {
    const { decision, clientKey, setHeader } = await runGuard({
      ensureDekFor: async () => {
        throw new HttpException('Too many requests', 429);
      },
    });

    expect(decision).toMatchObject({ status: 429 });
    expect(setHeader).not.toHaveBeenCalled();
    expect(clientKey).toEqual(Buffer.alloc(32));
  });
});
