import { describe, it, expect } from 'bun:test';
import { SupabaseDemoCredentialsAdapter } from './supabase-demo-credentials.adapter';

describe('SupabaseDemoCredentialsAdapter', () => {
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
    const adapter = new SupabaseDemoCredentialsAdapter(
      {
        getServiceRoleClient: () => ({ auth: { admin: { listUsers } } }),
      } as never,
      {} as never,
      {} as never,
    );

    const expired = await adapter.listExpiredDemoUsers(
      new Date('2026-01-02T00:00:00Z'),
    );

    expect(expired.map((user) => user.id)).toEqual(['old-demo']);
  });
});
