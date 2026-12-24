import { describe, expect, it, mock } from 'bun:test';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { PlannedImport } from '../../domain/transaction-import.entity';
import { SupabaseTransactionImportRepository } from './supabase-transaction-import.repository';

const BUDGET_ID = '11111111-1111-4111-8111-111111111111';
const user = { id: 'user-1', clientKey: Buffer.alloc(32, 7) };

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

function setup(insertError: { code: string } | null = null) {
  const insert = mock(async (_rows: unknown[]) => ({ error: insertError }));
  const client = { from: mock(() => ({ insert })) };
  const encryption = {
    prepareAmountsData: mock(async (amounts: number[]) =>
      amounts.map((amount) => ({ amount: `enc(${amount})` })),
    ),
    fingerprints: mock(() => []),
  };
  const repo = new SupabaseTransactionImportRepository(
    { client, user } as unknown as AuthenticatedSupabaseProvider,
    encryption as unknown as EncryptionPort,
  );
  return { repo, insert, encryption };
}

describe('SupabaseTransactionImportRepository.insertAll', () => {
  // CA32: the free row takes the default account; CA4: the attached one none.
  it('encrypts every amount and sends free and attached rows in a single insert', async () => {
    const { repo, insert, encryption } = setup();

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

    expect(encryption.prepareAmountsData).toHaveBeenCalledWith(
      [12.5, 5200],
      'user-1',
      user.clientKey,
    );
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0]).toEqual([
      {
        budget_id: BUDGET_ID,
        budget_line_id: null,
        account_id: COMPTE_COURANT_ID,
        name: 'Boulangerie',
        amount: 'enc(12.5)',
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
        amount: 'enc(5200)',
        kind: 'saving',
        transaction_date: '2026-03-10T12:00:00.000Z',
        checked_at: CHECKED_AT,
        import_fingerprint: 'b'.repeat(64),
      },
    ]);
  });

  it('turns a fingerprint collision into an import conflict', async () => {
    const { repo } = setup({ code: '23505' });

    const promise = repo.insertAll(BUDGET_ID, [candidate()], null);

    await expect(promise).rejects.toBeInstanceOf(BusinessException);
    await expect(promise).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TRANSACTION_IMPORT_CONFLICT.code,
    });
  });

  it('turns any other database error into a failed import', async () => {
    const { repo } = setup({ code: '42501' });

    await expect(
      repo.insertAll(BUDGET_ID, [candidate()], null),
    ).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.TRANSACTION_IMPORT_FAILED.code,
    });
  });

  it('does not reach the database for an empty batch', async () => {
    const { repo, insert } = setup();

    await repo.insertAll(BUDGET_ID, [], null);

    expect(insert).not.toHaveBeenCalled();
  });
});

describe('SupabaseTransactionImportRepository.findImportedFingerprints', () => {
  function setupFingerprints(rows: { fingerprint: string }[]) {
    const queried: unknown[][] = [];
    const query: Record<string, unknown> = {
      select: () => query,
      in: (column: string, values: unknown[]) => {
        queried.push([column, values]);
        return query;
      },
      order: () => query,
      range: async () => ({ data: rows, error: null }),
    };
    const client = { from: mock(() => query) };
    const repo = new SupabaseTransactionImportRepository(
      { client, user } as unknown as AuthenticatedSupabaseProvider,
      {} as EncryptionPort,
    );
    return { repo, client, queried };
  }

  it('reads the import ledger, not the Réels, asking once per distinct value', async () => {
    const { repo, client, queried } = setupFingerprints([
      { fingerprint: 'fp1' },
    ]);

    const imported = await repo.findImportedFingerprints(['fp1', 'fp2', 'fp1']);

    expect(client.from).toHaveBeenCalledWith('transaction_import_fingerprint');
    expect(queried).toEqual([['fingerprint', ['fp1', 'fp2']]]);
    expect([...imported]).toEqual(['fp1']);
  });

  it('does not reach the database without fingerprints', async () => {
    const { repo, client } = setupFingerprints([]);

    expect((await repo.findImportedFingerprints([])).size).toBe(0);
    expect(client.from).not.toHaveBeenCalled();
  });
});

describe('SupabaseTransactionImportRepository.findAttachableLines', () => {
  function setupLines(rows: unknown[], assets: unknown[] = []) {
    const calls: [string, ...unknown[]][] = [];
    const query: Record<string, unknown> = {};
    for (const method of ['select', 'eq', 'is', 'order']) {
      query[method] = (...args: unknown[]) => {
        calls.push([method, ...args]);
        return query;
      };
    }
    query.range = async () => ({ data: rows, error: null });
    const assetQuery = {
      select: () => ({ eq: async () => ({ data: assets, error: null }) }),
    };
    const client = {
      from: mock((table: string) => (table === 'asset' ? assetQuery : query)),
    };
    const encryption = {
      getDekFor: mock(async () => Buffer.alloc(32)),
      tryDecryptAmount: mock((ciphertext: string) =>
        Number(ciphertext.replace('enc:', '')),
      ),
    };
    const repo = new SupabaseTransactionImportRepository(
      { client, user } as unknown as AuthenticatedSupabaseProvider,
      encryption as unknown as EncryptionPort,
    );
    return { repo, client, calls };
  }

  it('reads the budget’s Prévisions without savings-goal withdrawals, decrypted', async () => {
    const { repo, client, calls } = setupLines([
      { id: 'l1', name: 'Loyer', kind: 'expense', amount: 'enc:1850' },
    ]);

    const lines = await repo.findAttachableLines(BUDGET_ID);

    expect(client.from).toHaveBeenCalledWith('budget_line');
    expect(calls).toContainEqual(['eq', 'budget_id', BUDGET_ID]);
    expect(calls).toContainEqual(['is', 'source_savings_goal_id', null]);
    expect(calls).toContainEqual(['is', 'source_savings_goal_name', null]);
    expect(lines).toEqual([
      {
        id: 'l1',
        name: 'Loyer',
        kind: 'expense',
        amount: 1850,
        separatedAccountName: null,
      },
    ]);
  });

  // CA12, CA23: a Prévision of a separated account is offered under its name.
  it('names the separated account of a Prévision, and only a separated one', async () => {
    const asset = (id: string, name: string, separated: boolean) => ({
      id,
      name,
      direction: 'own',
      archived_at: null,
      separated_from_budget: separated,
    });
    const { repo } = setupLines(
      [
        {
          id: 'l1',
          name: 'Carreleur',
          kind: 'expense',
          amount: 'enc:3000',
          account_id: 'chantier',
        },
        {
          id: 'l2',
          name: 'Loyer',
          kind: 'expense',
          amount: 'enc:1850',
          account_id: 'courant',
        },
        {
          id: 'l3',
          name: 'Divers',
          kind: 'expense',
          amount: 'enc:10',
          account_id: null,
        },
      ],
      [
        asset('chantier', 'Chantier Dupont', true),
        asset('courant', 'Compte courant', false),
      ],
    );

    const lines = await repo.findAttachableLines(BUDGET_ID);

    expect(lines.map((line) => line.separatedAccountName)).toEqual([
      'Chantier Dupont',
      null,
      null,
    ]);
  });
});
