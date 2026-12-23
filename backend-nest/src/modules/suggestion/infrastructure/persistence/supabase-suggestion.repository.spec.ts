import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { SupabaseSuggestionRepository } from './supabase-suggestion.repository';

describe('SupabaseSuggestionRepository', () => {
  it("counts only this user's messages, from the given date on", async () => {
    const gte = mock(() => Promise.resolve({ count: 3, error: null }));
    const eq = mock(() => ({ gte }));
    const select = mock(() => ({ eq }));
    const from = mock(() => ({ select }));
    const repository = new SupabaseSuggestionRepository(
      {} as AuthenticatedSupabaseProvider,
      {
        getServiceRoleClient: () => ({ from }),
      } as unknown as SupabaseService,
    );

    const count = await repository.countSince(
      'user-1',
      new Date('2026-12-22T00:00:00.000Z'),
    );

    expect(count).toBe(3);
    expect(from).toHaveBeenCalledWith('user_suggestion');
    expect(select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(gte).toHaveBeenCalledWith('created_at', '2026-12-22T00:00:00.000Z');
  });
});
