import { describe, expect, it } from 'bun:test';
import { fakeEncryption } from '@/test/fake-encryption';
import { fakeSupabase, pgError, query, row } from '@/test/fake-postgrest';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { PlannedImport } from '../../domain/transaction-import.entity';
import { SupabaseTransactionImportRepository } from './supabase-transaction-import.repository';

const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
const user = createMockAuthenticatedUser({ id: 'user-1' });
const LINE_ID = '22222222-2222-4222-8222-222222222222';
const CHECKED_AT = '2026-03-31T10:00:00.000Z';
const COMPTE_COURANT_ID = '33333333-3333-4333-8333-333333333333';

const candidate = (overrides: Partial<PlannedImport> = {}): PlannedImport => ({
  position: 1,
  date: '2026-03-10',
  name: 'Boulangerie',
  amount: 12.5,
  kind: 'expense',
  fingerprint: 'a'.repeat(64),
  budgetLineId: null,
  checkedAt: null,
  ...overrides,
});

function setup(tables: Parameters<typeof fakeSupabase>[0]) {
  const encryption = fakeEncryption();
  const repo = new SupabaseTransactionImportRepository(
    fakeSupabase(tables, user).provider,
    encryption,
  );
  return { repo, encryption };
}

describe('SupabaseTransactionImportRepository', () => {
  // CA32: the free row takes the default account; CA4: the attached one none.
  it('encrypts every amount and sends free and attached rows in a single insert', async () => {
    const insert = query(row(null));
    const { repo, encryption } = setup({ transaction: [insert] });

    await repo.insertAll(
      BUDGET_ID,
      [
        candidate(),
        candidate({
          position: 2,
          amount: 5200,
          kind: 'saving',
          fingerprint: 'b'.repeat(64),
          budgetLineId: LINE_ID,
          checkedAt: CHECKED_AT,
        }),
      ],
      COMPTE_COURANT_ID,
    );

    expect(encryption.ensureUserDEK).toHaveBeenCalledWith(
      'user-1',
      user.clientKey,
    );
    expect(insert.argsOf('insert')).toEqual([
      [
        [
          {
            budget_id: BUDGET_ID,
            budget_line_id: null,
            account_id: COMPTE_COURANT_ID,
            name: 'Boulangerie',
            amount: 'enc:12.5',
            kind: 'expense',
            transaction_date: '2026-03-10T12:00:00.000Z',
            checked_at: null,
            import_fingerprint: 'a'.repeat(64),
          },
          {
            budget_id: BUDGET_ID,
            budget_line_id: LINE_ID,
            account_id: null,
            name: 'Boulangerie',
            amount: 'enc:5200',
            kind: 'saving',
            transaction_date: '2026-03-10T12:00:00.000Z',
            checked_at: CHECKED_AT,
            import_fingerprint: 'b'.repeat(64),
          },
        ],
      ],
    ]);
  });

  it.each([
    // The same movement imported twice, from two tabs.
    ['23505', 'ERR_TRANSACTION_IMPORT_CONFLICT'],
    ['42501', 'ERR_TRANSACTION_IMPORT_FAILED'],
  ])(
    'refuses with its own code an insert the database refuses (%s)',
    async (sqlState, code) => {
      const { repo } = setup({ transaction: [query(pgError(sqlState))] });

      await expect(
        repo.insertAll(BUDGET_ID, [candidate()], null),
      ).rejects.toMatchObject({ code });
    },
  );

  it('does not reach the database for an empty batch or no fingerprint', async () => {
    const { repo } = setup({});

    await repo.insertAll(BUDGET_ID, [], null);
    expect((await repo.findImportedFingerprints([])).size).toBe(0);
  });

  it('reads the import ledger, not the Réels, asking once per distinct value', async () => {
    const read = query(row([{ fingerprint: 'fp1' }]));
    const { repo } = setup({ transaction_import_fingerprint: [read] });

    const imported = await repo.findImportedFingerprints(['fp1', 'fp2', 'fp1']);

    expect(read.argsOf('in')).toEqual([['fingerprint', ['fp1', 'fp2']]]);
    expect(read.argsOf('range')).toEqual([[0, 999]]);
    expect([...imported]).toEqual(['fp1']);
  });

  // CA12, CA23: a Prévision of a separated account is offered under its name.
  it('reads the Prévisions of the budget without savings-goal withdrawals, decrypted, and names a separated account', async () => {
    const line = (id: string, amount: string, accountId: string | null) => ({
      id,
      name: id,
      kind: 'expense',
      amount,
      account_id: accountId,
    });
    const lines = query(
      row([
        line('Carreleur', 'enc:3000', 'chantier'),
        line('Loyer', 'enc:1850', 'courant'),
        line('Divers', 'enc:10', null),
      ]),
    );
    const { repo } = setup({
      budget_line: [lines],
      asset: [
        query(
          row([
            {
              id: 'chantier',
              name: 'Chantier Dupont',
              separated_from_budget: true,
            },
            {
              id: 'courant',
              name: 'Compte courant',
              separated_from_budget: false,
            },
          ]),
        ),
      ],
    });

    expect(await repo.findAttachableLines(BUDGET_ID)).toEqual([
      {
        id: 'Carreleur',
        name: 'Carreleur',
        kind: 'expense',
        amount: 3000,
        separatedAccountName: 'Chantier Dupont',
      },
      {
        id: 'Loyer',
        name: 'Loyer',
        kind: 'expense',
        amount: 1850,
        separatedAccountName: null,
      },
      {
        id: 'Divers',
        name: 'Divers',
        kind: 'expense',
        amount: 10,
        separatedAccountName: null,
      },
    ]);
    expect(lines.argsOf('eq')).toEqual([['budget_id', BUDGET_ID]]);
    expect(lines.argsOf('range')).toEqual([[0, 999]]);
    expect(lines.argsOf('is')).toEqual([
      ['source_savings_goal_id', null],
      ['source_savings_goal_name', null],
    ]);
  });
});
