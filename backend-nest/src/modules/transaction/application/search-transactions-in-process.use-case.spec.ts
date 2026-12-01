import { describe, expect, it } from 'bun:test';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { SearchTransactionsInProcessUseCase } from './search-transactions-in-process.use-case';
import type { SearchTransactionsUseCase } from './search-transactions.use-case';

const asset = (id: string, name: string, separated: boolean) => ({
  id,
  name,
  direction: 'own',
  archived_at: null,
  separated_from_budget: separated,
});

describe('SearchTransactionsInProcessUseCase', () => {
  it('names the separated account of a hit and leaves the others on the budget side', async () => {
    const hit = (id: string, accountId: string | null) => ({ id, accountId });
    const useCase = new SearchTransactionsInProcessUseCase(
      {
        execute: async () => [
          hit('on-chantier', 'chantier'),
          hit('on-courant', 'courant'),
          hit('free', null),
        ],
      } as unknown as SearchTransactionsUseCase,
      {
        user: { id: 'user' },
        client: {
          from: () => ({
            select: async () => ({
              data: [
                asset('chantier', 'Chantier Dupont', true),
                asset('courant', 'Compte courant', false),
              ],
              error: null,
            }),
          }),
        },
      } as unknown as AuthenticatedSupabaseProvider,
    );

    const results = await useCase.search({ q: 'x' });

    expect(results.map((r) => [r.id, r.separatedAccount])).toEqual([
      ['on-chantier', { id: 'chantier', name: 'Chantier Dupont' }],
      ['on-courant', null],
      ['free', null],
    ]);
  });
});
