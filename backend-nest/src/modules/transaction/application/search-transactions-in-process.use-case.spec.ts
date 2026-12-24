import { describe, expect, it } from 'bun:test';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import { SearchTransactionsInProcessUseCase } from './search-transactions-in-process.use-case';
import type { SearchTransactionsUseCase } from './search-transactions.use-case';

const account = (id: string, name: string, separated: boolean) => ({
  id,
  name,
  direction: 'own' as const,
  archivedAt: null,
  separatedFromBudget: separated,
  currency: 'CHF' as const,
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
      } as unknown as AuthenticatedSupabaseProvider,
      {
        findSideAccounts: async () => [
          account('chantier', 'Chantier Dupont', true),
          account('courant', 'Compte courant', false),
        ],
      } as unknown as SupabaseUserRepository,
    );

    const results = await useCase.search({ q: 'x' });

    expect(results.map((r) => [r.id, r.separatedAccount])).toEqual([
      ['on-chantier', { id: 'chantier', name: 'Chantier Dupont' }],
      ['on-courant', null],
      ['free', null],
    ]);
  });
});
