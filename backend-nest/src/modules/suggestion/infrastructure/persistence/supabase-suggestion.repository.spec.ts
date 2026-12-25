import { expect, it } from 'bun:test';
import type { SupabaseService } from '@modules/supabase/supabase.service';
import { fakeSupabase, query } from '@/test/fake-postgrest';
import { doubleOf } from '@/test/test-mocks';
import { SupabaseSuggestionRepository } from './supabase-suggestion.repository';

it("counts only this user's messages, from the given date on", async () => {
  const count = query(() => ({ data: null, error: null, count: 3 }));
  const { client, provider } = fakeSupabase({ user_suggestion: [count] });
  const repository = new SupabaseSuggestionRepository(
    provider,
    doubleOf<SupabaseService>({ getServiceRoleClient: () => client }),
  );

  expect(
    await repository.countSince('user-1', new Date('2026-12-22T00:00:00.000Z')),
  ).toBe(3);
  expect(count.calls).toEqual([
    ['select', ['id', { count: 'exact', head: true }]],
    ['eq', ['user_id', 'user-1']],
    ['gte', ['created_at', '2026-12-22T00:00:00.000Z']],
  ]);
});
