import { describe, it, expect } from 'bun:test';
import type { ClsService } from 'nestjs-cls';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseDemoCredentialsAdapter } from './supabase-demo-credentials.adapter';
import { createMockPinoLogger, doubleOf } from '@/test/test-mocks';

function adapterOn(admin: object) {
  return new SupabaseDemoCredentialsAdapter(
    {
      getServiceRoleClient: () => ({ auth: { admin } }),
    } as unknown as SupabaseService,
    doubleOf<ClsService>({}),
    createMockPinoLogger(),
  );
}

describe('SupabaseDemoCredentialsAdapter', () => {
  it('counts as deleted neither a refused account nor an unreachable one', async () => {
    const answers: Record<string, () => Promise<{ error: Error | null }>> = {
      deleted: async () => ({ error: null }),
      refused: async () => ({ error: new Error('User not found') }),
      unreachable: () => Promise.reject(new Error('fetch failed')),
    };
    const adapter = adapterOn({ deleteUser: (id: string) => answers[id]!() });

    expect(
      await adapter.bulkDeleteUsers(['unreachable', 'refused', 'deleted']),
    ).toBe(1);
  });

  it('lists for deletion only the demo accounts older than the cutoff', async () => {
    const old = '2026-01-01T00:00:00Z';
    const recent = '2026-01-03T00:00:00Z';
    const users = [
      { id: 'old-demo', user_metadata: { is_demo: true }, created_at: old },
      {
        id: 'recent-demo',
        user_metadata: { is_demo: true },
        created_at: recent,
      },
      { id: 'real', user_metadata: {}, created_at: old },
      { id: 'text-flag', user_metadata: { is_demo: 'true' }, created_at: old },
      { id: 'no-metadata', user_metadata: null, created_at: old },
    ];
    const listUsers = async () => ({ data: { users }, error: null });
    const adapter = adapterOn({ listUsers });

    const expired = await adapter.listExpiredDemoUsers(
      new Date('2026-01-02T00:00:00Z'),
    );

    expect(expired.map((user) => user.id)).toEqual(['old-demo']);
  });
});
