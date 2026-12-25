import { describe, expect, it, mock } from 'bun:test';
import type { SupabaseBudgetTemplateRepository } from '../infrastructure/persistence/supabase-budget-template.repository';
import type { SupabaseUserRepository } from '@modules/user/infrastructure/persistence/supabase-user.repository';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { FindTemplateLinesUseCase } from './find-template-lines.use-case';
import { createMockPinoLogger } from '@/test/test-mocks';

const user = { id: 'user-1' } as AuthenticatedUser;
const line = (id: string, accountId: string | null) => ({ id, accountId });
const account = (id: string, name: string, separatedFromBudget: boolean) => ({
  id,
  name,
  direction: 'own' as const,
  archivedAt: null,
  separatedFromBudget,
});

function setup(lines: unknown[], accounts: unknown[]) {
  const repo = {
    validateAccess: mock(async () => undefined),
    findLinesByTemplateId: mock(async () => lines),
  };
  const useCase = new FindTemplateLinesUseCase(
    repo as unknown as SupabaseBudgetTemplateRepository,
    {
      findSideAccounts: async () => accounts,
    } as unknown as SupabaseUserRepository,
    createMockPinoLogger(),
  );
  return useCase;
}

describe('FindTemplateLinesUseCase', () => {
  // CA21, CA32: the lines old apps add up hold the budget side only.
  it('moves the lines of separated accounts into sections sorted by name', async () => {
    const useCase = setup(
      [
        line('loyer', 'courant'),
        line('assurance-chantier', 'chantier'),
        line('sans-compte', null),
        line('abri', 'abri'),
      ],
      [
        account('courant', 'Compte courant', false),
        account('chantier', 'Chantier Dupont', true),
        account('abri', 'Abri de jardin', true),
      ],
    );

    const result = await useCase.execute('template-1', user);

    expect(result.lines.map((l) => l.id)).toEqual(['loyer', 'sans-compte']);
    expect(
      result.separatedAccounts.map((s) => [
        s.accountName,
        s.lines.map((l) => l.id),
      ]),
    ).toEqual([
      ['Abri de jardin', ['abri']],
      ['Chantier Dupont', ['assurance-chantier']],
    ]);
  });

  it('keeps every line and no section without a separated account', async () => {
    const useCase = setup(
      [line('loyer', 'courant'), line('divers', null)],
      [account('courant', 'Compte courant', false)],
    );

    const result = await useCase.execute('template-1', user);

    expect(result.lines.map((l) => l.id)).toEqual(['loyer', 'divers']);
    expect(result.separatedAccounts).toEqual([]);
  });
});
