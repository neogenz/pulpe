import { describe, expect, it, jest, setSystemTime } from 'bun:test';
import { Buffer } from 'node:buffer';
import { BusinessException } from '@common/exceptions/business.exception';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import { POSTGREST_PAGE_SIZE } from '@common/utils/postgrest-pagination';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { InfoLogger } from '@common/logger';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { AssetRow } from '../../domain/asset.entity';
import { assetRecordSchema } from 'pulpe-shared';
import { SupabaseAssetRepository } from './supabase-asset.repository';

const mockUser: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

type Result = { data: unknown; error: unknown };
type Call = [method: string, args: unknown[]];

/**
 * A PostgREST query builder stand-in: every method returns the builder and
 * records its call; awaiting it resolves `respond` with the calls so far.
 */
function query(
  respond: (calls: Call[]) => Result = () => ({
    data: [],
    error: null,
  }),
) {
  const calls: Call[] = [];
  const builder: unknown = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === 'then'
          ? (resolve: (value: Result) => void) => resolve(respond(calls))
          : (...args: unknown[]) => {
              calls.push([method, args]);
              return builder;
            },
    },
  );
  const argsOf = (method: string) =>
    calls.filter(([name]) => name === method).map(([, args]) => args);
  return { builder, calls, argsOf };
}

function createRepository(
  tables: Record<string, ReturnType<typeof query>[]>,
  encryption: Partial<EncryptionPort> = {},
) {
  const queues = Object.fromEntries(
    Object.entries(tables).map(([table, list]) => [table, [...list]]),
  );
  // An RPC is queued under `rpc:<name>`; its arguments are recorded as a call.
  const client = {
    from: (table: string) => queues[table]?.shift()?.builder,
    rpc: (name: string, args: unknown) => {
      const rpc = queues[`rpc:${name}`]?.shift();
      rpc?.calls.push(['rpc', [args]]);
      return rpc?.builder;
    },
  } as unknown as AuthenticatedSupabaseClient;
  const provider = {
    client,
    user: mockUser,
  } as unknown as AuthenticatedSupabaseProvider;
  const port = {
    getDekFor: jest.fn().mockResolvedValue(Buffer.alloc(32)),
    encryptAmount: jest.fn((amount: number) => `enc:${amount}`),
    decryptAmount: jest.fn((ciphertext: string) => Number(ciphertext.slice(4))),
    ...encryption,
  } as unknown as EncryptionPort;
  const logger = {
    info: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    trace: jest.fn(),
  } as unknown as InfoLogger;
  return {
    repo: new SupabaseAssetRepository(provider, port, logger),
    encryption: port,
    logger,
  };
}

function assetRow(id: string, overrides: Partial<AssetRow> = {}): AssetRow {
  return {
    id,
    user_id: 'user-1',
    category_id: 'cat-1',
    name: id,
    currency: 'CHF',
    direction: 'own',
    in_pulpe: false,
    archived_at: null,
    separated_from_budget: false,
    holding_account_id: null,
    suggestion_dismissed_at: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

function snapshotRow(assetId: string, value: number, recordedAt: string) {
  return { asset_id: assetId, value: `enc:${value}`, recorded_at: recordedAt };
}

describe('SupabaseAssetRepository', () => {
  describe('insertSnapshots', () => {
    it('writes ciphertext in one insert and returns the shared recorded_at', async () => {
      const insert = query(() => ({
        data: [
          { recorded_at: '2026-11-03T10:00:00Z' },
          { recorded_at: '2026-11-03T10:00:00Z' },
        ],
        error: null,
      }));
      const { repo, encryption } = createRepository({
        asset_snapshot: [insert],
      });

      const recordedAt = await repo.insertSnapshots([
        { assetId: 'a', value: 1500.5 },
        { assetId: 'b', value: -200 },
      ]);

      expect(recordedAt).toBe('2026-11-03T10:00:00Z');
      expect(insert.argsOf('insert')).toEqual([
        [
          [
            { user_id: 'user-1', asset_id: 'a', value: 'enc:1500.5' },
            { user_id: 'user-1', asset_id: 'b', value: 'enc:-200' },
          ],
        ],
      ]);
      expect(encryption.encryptAmount).toHaveBeenCalledTimes(2);
    });

    it('maps a foreign key violation to ASSET_NOT_FOUND', async () => {
      const { repo } = createRepository({
        asset_snapshot: [
          query(() => ({
            data: null,
            error: { code: '23503', message: 'fk' },
          })),
        ],
      });

      await expect(
        repo.insertSnapshots([{ assetId: 'gone', value: 1 }]),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
      });
    });
  });

  describe('findAllWithLatestValue', () => {
    it('decrypts the current value of each asset from the latest-snapshot view', async () => {
      const latest = query(() => ({
        data: [
          snapshotRow('a', 300, '2026-11-03T10:00:00Z'),
          snapshotRow('b', 50, '2026-09-01T10:00:00Z'),
        ],
        error: null,
      }));
      const { repo, encryption } = createRepository({
        asset: [
          query(() => ({ data: [assetRow('a'), assetRow('b')], error: null })),
        ],
        asset_latest_snapshot: [latest],
      });

      const assets = await repo.findAllWithLatestValue();

      expect(
        assets.map((a) => [a.id, a.recordedValue, a.latestRecordedAt]),
      ).toEqual([
        ['a', 300, '2026-11-03T10:00:00Z'],
        ['b', 50, '2026-09-01T10:00:00Z'],
      ]);
      expect(encryption.decryptAmount).toHaveBeenCalledTimes(2);
      expect(latest.argsOf('eq')).toEqual([['user_id', 'user-1']]);
    });

    it('does not swallow a decryption failure', async () => {
      const failure = new Error(
        'Unsupported state or unable to authenticate data',
      );
      const { repo } = createRepository(
        {
          asset: [query(() => ({ data: [assetRow('a')], error: null }))],
          asset_latest_snapshot: [
            query(() => ({
              data: [snapshotRow('a', 1, '2026-11-03T10:00:00Z')],
              error: null,
            })),
          ],
        },
        {
          decryptAmount: jest.fn(() => {
            throw failure;
          }),
        },
      );

      await expect(repo.findAllWithLatestValue()).rejects.toBe(failure);
    });

    it('leaves out an asset without any snapshot and keeps the others', async () => {
      const { repo, logger } = createRepository({
        asset: [
          query(() => ({
            data: [assetRow('orphan'), assetRow('a')],
            error: null,
          })),
        ],
        asset_latest_snapshot: [
          query(() => ({
            data: [snapshotRow('a', 5, '2026-11-03T10:00:00Z')],
            error: null,
          })),
        ],
      });

      const assets = await repo.findAllWithLatestValue();

      expect(assets.map((asset) => asset.id)).toEqual(['a']);
      expect(logger.warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('findMovementsSince', () => {
    const SINCE = '2026-11-03T10:00:00+00:00';
    const CHECKED = '2026-11-05T09:00:00+00:00';

    function movementRow(
      movement: 'line' | 'real' | 'free',
      id: string,
      amount: number | null,
      overrides: Record<string, unknown> = {},
    ) {
      return {
        movement,
        id,
        budget_line_id: null,
        kind: 'expense',
        amount: amount === null ? null : `enc:${amount}`,
        checked_at: CHECKED,
        account_id: null,
        asset_id: null,
        name: id,
        ...overrides,
      };
    }

    it('reads every movement in one call and hangs the checked movements on their prévision', async () => {
      // « Courses » 400 on the Compte courant, unchecked, with 120 checked
      // (CA17), and the imprévu « Restaurant » 80 (CA5).
      const rpc = query(() => ({
        data: [
          movementRow('line', 'courses', 400, {
            checked_at: null,
            account_id: 'compte-courant',
          }),
          movementRow('real', 'real-1', 120, { budget_line_id: 'courses' }),
          movementRow('free', 'restaurant', 80, {
            account_id: 'compte-courant',
          }),
        ],
        error: null,
      }));
      const { repo } = createRepository({
        'rpc:list_asset_movements_for': [rpc],
      });

      const result = await repo.findMovementsSince(SINCE);

      expect(result).toEqual({
        lines: [
          {
            id: 'courses',
            name: 'courses',
            kind: 'expense',
            amount: 400,
            checkedAt: null,
            accountId: 'compte-courant',
            assetId: null,
            checkedReals: [{ amount: 120, checkedAt: CHECKED }],
          },
        ],
        freeMovements: [
          {
            id: 'restaurant',
            name: 'restaurant',
            accountId: 'compte-courant',
            assetId: null,
            kind: 'expense',
            amount: 80,
            checkedAt: CHECKED,
          },
        ],
      });
      expect(rpc.argsOf('rpc')).toEqual([
        [{ p_since: SINCE, p_asset_id: undefined }],
      ]);
    });

    it('keeps free movements linked by asset_id alone (account_id null) (PUL-396)', async () => {
      const rpc = query(() => ({
        data: [
          movementRow('free', 'versement', 500, {
            kind: 'saving',
            account_id: null,
            asset_id: 'pilier-3a',
          }),
        ],
        error: null,
      }));
      const { repo } = createRepository({
        'rpc:list_asset_movements_for': [rpc],
      });

      const result = await repo.findMovementsSince(SINCE, 'pilier-3a');
      expect(result.freeMovements).toEqual([
        {
          id: 'versement',
          name: 'versement',
          accountId: null,
          assetId: 'pilier-3a',
          kind: 'saving',
          amount: 500,
          checkedAt: CHECKED,
        },
      ]);
    });

    it('reads only what can move one asset when given', async () => {
      const rpc = query();
      const { repo } = createRepository({
        'rpc:list_asset_movements_for': [rpc],
      });

      await repo.findMovementsSince(SINCE, 'compte-courant');

      expect(rpc.argsOf('rpc')).toEqual([
        [{ p_since: SINCE, p_asset_id: 'compte-courant' }],
      ]);
    });

    it('counts every movement past the 1000-row PostgREST page', async () => {
      const page = (from: number, length: number) =>
        query((calls) => {
          const [start] = calls.find(([m]) => m === 'range')?.[1] as number[];
          expect(start).toBe(from);
          return {
            data: Array.from({ length }, (_, i) =>
              movementRow('free', `free-${from + i}`, 1, {
                account_id: 'compte-courant',
              }),
            ),
            error: null,
          };
        });
      const firstPage = page(0, POSTGREST_PAGE_SIZE);
      const { repo } = createRepository({
        'rpc:list_asset_movements_for': [
          firstPage,
          page(POSTGREST_PAGE_SIZE, 5),
        ],
      });

      const { freeMovements } = await repo.findMovementsSince(SINCE);

      expect(freeMovements).toHaveLength(POSTGREST_PAGE_SIZE + 5);
      expect(firstPage.argsOf('order')).toEqual([['id', { ascending: true }]]);
    });

    it('skips a movement without a stored amount, which moves no value', async () => {
      const { repo, encryption } = createRepository({
        'rpc:list_asset_movements_for': [
          query(() => ({
            data: [
              movementRow('line', 'line-1', null, { account_id: 'a' }),
              movementRow('real', 'real-1', null, { budget_line_id: 'x' }),
              movementRow('free', 'free-1', null, { account_id: 'a' }),
            ],
            error: null,
          })),
        ],
      });

      await expect(repo.findMovementsSince(SINCE)).resolves.toEqual({
        lines: [],
        freeMovements: [],
      });
      expect(encryption.decryptAmount).not.toHaveBeenCalled();
    });

    it('does not read an undecryptable amount as zero', async () => {
      const failure = new Error(
        'Unsupported state or unable to authenticate data',
      );
      const { repo } = createRepository(
        {
          'rpc:list_asset_movements_for': [
            query(() => ({
              data: [movementRow('free', 'free-1', 80, { account_id: 'a' })],
              error: null,
            })),
          ],
        },
        {
          decryptAmount: jest.fn(() => {
            throw failure;
          }),
        },
      );

      await expect(repo.findMovementsSince(SINCE)).rejects.toBe(failure);
    });

    it('fails with ASSET_FETCH_FAILED when the read fails', async () => {
      const { repo } = createRepository({
        'rpc:list_asset_movements_for': [
          query(() => ({
            data: null,
            error: { code: '08006', message: 'down' },
          })),
        ],
      });

      await expect(repo.findMovementsSince(SINCE)).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_FETCH_FAILED.code,
      });
    });
  });

  describe('findMovementBudgets', () => {
    const budget = (id: string, month: number, year: number) => ({
      monthly_budget: { id, month, year },
    });

    it('lists the budget of each prévision and free movement of the asset', async () => {
      const lines = query(() => ({
        data: [budget('oct', 10, 2026), budget('oct', 10, 2026)],
        error: null,
      }));
      const free = query(() => ({
        data: [budget('nov', 11, 2026)],
        error: null,
      }));
      const { repo } = createRepository({
        budget_line: [lines],
        transaction: [free],
      });

      await expect(repo.findMovementBudgets('cc')).resolves.toEqual([
        { budgetId: 'oct', month: 10, year: 2026 },
        { budgetId: 'oct', month: 10, year: 2026 },
        { budgetId: 'nov', month: 11, year: 2026 },
      ]);
    });

    it('reads the prévisions by account and only the free movements, of the user, without any amount', async () => {
      const lines = query();
      const free = query();
      const { repo } = createRepository({
        budget_line: [lines],
        transaction: [free],
      });

      await repo.findMovementBudgets('cc');

      const user = ['monthly_budget.user_id', 'user-1'];
      const inner = 'monthly_budget!inner(id, month, year, user_id)';
      expect(lines.argsOf('select')[0]?.[0]).toContain(inner);
      expect(free.argsOf('select')[0]?.[0]).toContain(inner);
      expect(lines.argsOf('select')[0]?.[0]).not.toContain('amount');
      expect(lines.argsOf('eq')).toEqual([user, ['account_id', 'cc']]);
      expect(free.argsOf('eq')).toEqual([user, ['account_id', 'cc']]);
      // A real attached to a prévision follows it: only the free ones count.
      expect(free.argsOf('is')).toEqual([['budget_line_id', null]]);
    });

    it('fails with ASSET_FETCH_FAILED when a read fails', async () => {
      const { repo } = createRepository({
        budget_line: [query()],
        transaction: [
          query(() => ({
            data: null,
            error: { code: '08006', message: 'down' },
          })),
        ],
      });

      await expect(repo.findMovementBudgets('cc')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_FETCH_FAILED.code,
      });
    });
  });

  describe('findMonthMovements', () => {
    const CHECKED = '2026-11-05T09:00:00+00:00';

    it('reads the prévisions of the asset with all their movements, and its free movements, checked or not', async () => {
      // « Courses » 400 on the Compte courant, 450 of movements of which 100
      // checked (CA5), an Épargne 500 to it, and « Pharmacie » 40 (CA9).
      const lines = query(() => ({
        data: [
          {
            id: 'courses',
            kind: 'expense',
            amount: 'enc:400',
            checked_at: null,
            account_id: 'cc',
            asset_id: null,
            transaction: [
              { amount: 'enc:100', checked_at: CHECKED },
              { amount: 'enc:350', checked_at: null },
            ],
          },
          {
            id: 'epargne',
            kind: 'saving',
            amount: 'enc:500',
            checked_at: CHECKED,
            account_id: 'livret',
            asset_id: 'cc',
            transaction: [],
          },
        ],
        error: null,
      }));
      const free = query(() => ({
        data: [
          {
            id: 'pharmacie',
            kind: 'expense',
            amount: 'enc:40',
            account_id: 'cc',
            asset_id: null,
            checked_at: null,
          },
          {
            id: 'versement',
            kind: 'saving',
            amount: 'enc:500',
            account_id: null,
            asset_id: 'cc',
            checked_at: null,
          },
        ],
        error: null,
      }));
      const { repo } = createRepository({
        budget_line: [lines],
        transaction: [free],
      });

      const result = await repo.findMonthMovements('cc', 11, 2026);

      expect(result).toEqual({
        lines: [
          {
            kind: 'expense',
            amount: 400,
            checkedAt: null,
            accountId: 'cc',
            assetId: null,
            reals: [
              { amount: 100, checkedAt: CHECKED },
              { amount: 350, checkedAt: null },
            ],
          },
          {
            kind: 'saving',
            amount: 500,
            checkedAt: CHECKED,
            accountId: 'livret',
            assetId: 'cc',
            reals: [],
          },
        ],
        freeMovements: [
          {
            kind: 'expense',
            amount: 40,
            accountId: 'cc',
            assetId: null,
            checkedAt: null,
          },
          {
            kind: 'saving',
            amount: 500,
            accountId: null,
            assetId: 'cc',
            checkedAt: null,
          },
        ],
      });
    });

    it('reads only that month of the user, the prévisions linked to the asset and its own free movements', async () => {
      const lines = query();
      const free = query();
      const { repo } = createRepository({
        budget_line: [lines],
        transaction: [free],
      });

      await repo.findMonthMovements('cc', 11, 2026);

      const period = [
        ['monthly_budget.month', 11],
        ['monthly_budget.year', 2026],
        ['monthly_budget.user_id', 'user-1'],
      ];
      // Without `!inner` the budget filters only empty the embed and every
      // month's rows come back (CA4: « Impôts » of December would count).
      const innerBudget = 'monthly_budget!inner(month, year, user_id)';
      expect(lines.argsOf('select')[0]?.[0]).toContain(innerBudget);
      expect(free.argsOf('select')[0]?.[0]).toContain(innerBudget);
      expect(lines.argsOf('eq')).toEqual(period);
      expect(lines.argsOf('or')).toEqual([['account_id.eq.cc,asset_id.eq.cc']]);
      expect(free.argsOf('eq')).toEqual(period);
      expect(free.argsOf('or')).toEqual([['account_id.eq.cc,asset_id.eq.cc']]);
      expect(free.argsOf('is')).toEqual([['budget_line_id', null]]);
      expect(lines.argsOf('order')).toEqual([['id', { ascending: true }]]);
      expect(free.argsOf('order')).toEqual([['id', { ascending: true }]]);
    });

    it('is empty without a budget that month', async () => {
      const { repo } = createRepository({
        budget_line: [query()],
        transaction: [query()],
      });

      await expect(repo.findMonthMovements('cc', 12, 2026)).resolves.toEqual({
        lines: [],
        freeMovements: [],
      });
    });

    it('does not read an undecryptable amount as zero', async () => {
      const failure = new Error(
        'Unsupported state or unable to authenticate data',
      );
      const { repo } = createRepository(
        {
          budget_line: [query()],
          transaction: [
            query(() => ({
              data: [
                {
                  id: 'f',
                  kind: 'expense',
                  amount: 'enc:40',
                  checked_at: null,
                },
              ],
              error: null,
            })),
          ],
        },
        {
          decryptAmount: jest.fn(() => {
            throw failure;
          }),
        },
      );

      await expect(repo.findMonthMovements('cc', 11, 2026)).rejects.toBe(
        failure,
      );
    });

    it('fails with ASSET_FETCH_FAILED when a read fails', async () => {
      const { repo } = createRepository({
        budget_line: [query()],
        transaction: [
          query(() => ({
            data: null,
            error: { code: '08006', message: 'down' },
          })),
        ],
      });

      await expect(
        repo.findMonthMovements('cc', 11, 2026),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_FETCH_FAILED.code,
      });
    });
  });

  describe('findSnapshots', () => {
    it('decrypts every entry of the asset, oldest first', async () => {
      const snapshots = query(() => ({
        data: [
          { id: 's1', value: 'enc:4800', recorded_at: '2026-10-01T08:00:00Z' },
          { id: 's2', value: 'enc:5000', recorded_at: '2026-11-01T08:00:00Z' },
        ],
        error: null,
      }));
      const { repo } = createRepository({ asset_snapshot: [snapshots] });

      await expect(repo.findSnapshots('compte-courant')).resolves.toEqual([
        { id: 's1', value: 4800, recordedAt: '2026-10-01T08:00:00Z' },
        { id: 's2', value: 5000, recordedAt: '2026-11-01T08:00:00Z' },
      ]);
      expect(snapshots.argsOf('eq')).toEqual([
        ['asset_id', 'compte-courant'],
        ['user_id', 'user-1'],
      ]);
      expect(snapshots.argsOf('order')).toEqual([
        ['recorded_at', { ascending: true }],
        ['id', { ascending: false }],
      ]);
    });

    it('does not read an undecryptable entry as zero', async () => {
      const failure = new Error(
        'Unsupported state or unable to authenticate data',
      );
      const { repo } = createRepository(
        {
          asset_snapshot: [
            query(() => ({
              data: [{ id: 's1', value: 'x', recorded_at: '2026-10-01' }],
              error: null,
            })),
          ],
        },
        {
          decryptAmount: jest.fn(() => {
            throw failure;
          }),
        },
      );

      await expect(repo.findSnapshots('a')).rejects.toBe(failure);
    });

    it('fails with ASSET_FETCH_FAILED when the read fails', async () => {
      const { repo } = createRepository({
        asset_snapshot: [
          query(() => ({ data: null, error: { code: '08006' } })),
        ],
      });

      await expect(repo.findSnapshots('a')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_FETCH_FAILED.code,
      });
    });
  });

  describe('insertAsset', () => {
    const input = {
      name: 'Livret',
      categoryId: 'cat-1',
      currency: 'EUR' as const,
      direction: 'own' as const,
      inPulpe: false,
      separatedFromBudget: false,
      value: 1000,
    };

    it('writes the asset and its encrypted first value in one call', async () => {
      const create = query(() => ({
        data: assetRow('new', { currency: 'EUR' }),
        error: null,
      }));
      const { repo } = createRepository({
        'rpc:create_asset_with_first_snapshot': [create],
      });

      const asset = await repo.insertAsset(input);

      expect(asset).toMatchObject({
        id: 'new',
        currency: 'EUR',
        direction: 'own',
      });
      expect(create.argsOf('rpc')).toEqual([
        [
          {
            p_category_id: 'cat-1',
            p_name: 'Livret',
            p_currency: 'EUR',
            p_direction: 'own',
            p_in_pulpe: false,
            p_separated_from_budget: false,
            p_value: 'enc:1000',
          },
        ],
      ]);
    });

    it('opens a funded account at 0 with its encrypted creation line, in the same call (CA11)', async () => {
      const create = query(() => ({ data: assetRow('new'), error: null }));
      const { repo } = createRepository({
        'rpc:create_asset_with_first_snapshot': [create],
      });

      await repo.insertAsset({
        ...input,
        currency: 'CHF',
        separatedFromBudget: true,
        value: 3000,
        funding: { fromAssetId: 'courant' },
      });

      expect(create.argsOf('rpc')[0]?.[0]).toMatchObject({
        p_separated_from_budget: true,
        p_value: 'enc:0',
        p_funded_from_asset_id: 'courant',
        p_funded_amount: 'enc:3000',
      });
    });

    it('sends the Dépense budget and the holding account when given (PUL-393, PUL-391)', async () => {
      const create = query(() => ({ data: assetRow('new'), error: null }));
      const { repo } = createRepository({
        'rpc:create_asset_with_first_snapshot': [create],
      });

      await repo.insertAsset({
        ...input,
        currency: 'CHF',
        separatedFromBudget: true,
        value: 3000,
        holdingAccountId: 'pro',
        funding: { fromAssetId: 'courant', budgetId: 'nov' },
      });

      expect(create.argsOf('rpc')[0]?.[0]).toMatchObject({
        p_value: 'enc:0',
        p_funded_from_asset_id: 'courant',
        p_funded_amount: 'enc:3000',
        p_funding_budget_id: 'nov',
        p_holding_account_id: 'pro',
      });
    });

    it('maps a composite foreign key violation to ASSET_CATEGORY_NOT_FOUND', async () => {
      const { repo } = createRepository({
        'rpc:create_asset_with_first_snapshot': [
          query(() => ({
            data: null,
            error: { code: '23503', message: 'fk' },
          })),
        ],
      });

      await expect(repo.insertAsset(input)).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_CATEGORY_NOT_FOUND.code,
      });
    });

    it('fails with ASSET_CREATE_FAILED when the write fails', async () => {
      const { repo } = createRepository({
        'rpc:create_asset_with_first_snapshot': [
          query(() => ({
            data: null,
            error: { code: '08006', message: 'down' },
          })),
        ],
      });

      await expect(repo.insertAsset(input)).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_CREATE_FAILED.code,
      });
    });
  });

  describe('findBudgetId', () => {
    it("reads the caller's budget of that month", async () => {
      const read = query(() => ({ data: { id: 'nov' }, error: null }));
      const { repo } = createRepository({ monthly_budget: [read] });

      expect(await repo.findBudgetId(11, 2026)).toBe('nov');
      expect(read.argsOf('eq')).toEqual([
        ['user_id', 'user-1'],
        ['month', 11],
        ['year', 2026],
      ]);
    });

    it('returns null without a budget that month', async () => {
      const { repo } = createRepository({
        monthly_budget: [query(() => ({ data: null, error: null }))],
      });

      expect(await repo.findBudgetId(3, 2027)).toBeNull();
    });

    it('fails with ASSET_FETCH_FAILED when the read fails', async () => {
      const { repo } = createRepository({
        monthly_budget: [
          query(() => ({ data: null, error: { code: '08006' } })),
        ],
      });

      await expect(repo.findBudgetId(11, 2026)).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_FETCH_FAILED.code,
      });
    });
  });

  describe('update', () => {
    it('writes only the fields of the patch', async () => {
      const update = query(() => ({ data: assetRow('a'), error: null }));
      const { repo } = createRepository({ asset: [update] });

      const updated = await repo.update('a', { name: 'Livret B' });

      expect(
        JSON.parse(JSON.stringify(update.argsOf('update')[0]?.[0])),
      ).toEqual({ name: 'Livret B' });
      // The answer of the write routes: every field, no internal column.
      expect(Object.keys(updated).sort()).toEqual(
        Object.keys(assetRecordSchema.shape).sort(),
      );
    });

    it('writes and reads « Son argent est sur », and clears it with null (PUL-391)', async () => {
      const set = query(() => ({
        data: assetRow('chantier', {
          separated_from_budget: true,
          holding_account_id: 'pro',
        }),
        error: null,
      }));
      const clear = query(() => ({ data: assetRow('chantier'), error: null }));
      const { repo } = createRepository({ asset: [set, clear] });

      const linked = await repo.update('chantier', { holdingAccountId: 'pro' });
      const cleared = await repo.update('chantier', { holdingAccountId: null });

      expect(set.argsOf('update')[0]?.[0]).toMatchObject({
        holding_account_id: 'pro',
      });
      expect(clear.argsOf('update')[0]?.[0]).toMatchObject({
        holding_account_id: null,
      });
      expect(linked.holdingAccountId).toBe('pro');
      expect(cleared.holdingAccountId).toBeNull();
    });
  });

  describe('not found and conflicts', () => {
    it('update throws ASSET_NOT_FOUND when RLS hides the row', async () => {
      const { repo } = createRepository({
        asset: [
          query(() => ({
            data: null,
            error: { code: 'PGRST116', message: 'no rows' },
          })),
        ],
      });

      await expect(
        repo.update('other', { inPulpe: true }),
      ).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
      });
    });

    it('delete then removes the transfers left with no account at all', async () => {
      const cleanup = query(() => ({ data: null, error: null }));
      const { repo } = createRepository({
        asset: [query(() => ({ data: [{ id: 'a' }], error: null }))],
        asset_transfer: [cleanup],
      });

      await repo.delete('a');

      expect(cleanup.calls.map(([method]) => method)).toContain('delete');
      expect(cleanup.argsOf('eq')).toEqual([['user_id', 'user-1']]);
      expect(cleanup.argsOf('is')).toEqual([
        ['from_asset_id', null],
        ['to_asset_id', null],
      ]);
    });

    it('delete keeps the account deleted when the transfer cleanup fails', async () => {
      const { repo, logger } = createRepository({
        asset: [query(() => ({ data: [{ id: 'a' }], error: null }))],
        asset_transfer: [
          query(() => ({ data: null, error: { code: '08006', message: 'x' } })),
        ],
      });

      await repo.delete('a');

      expect(logger.warn).toHaveBeenCalledTimes(1);
    });

    it('delete throws ASSET_NOT_FOUND when no row was deleted', async () => {
      const { repo } = createRepository({
        asset: [query(() => ({ data: [], error: null }))],
      });

      const result = repo.delete('other');

      await expect(result).rejects.toBeInstanceOf(BusinessException);
      await expect(result).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
      });
    });

    it('insertCategory maps a unique violation to ASSET_CATEGORY_DUPLICATE', async () => {
      const { repo } = createRepository({
        asset_category: [
          query(() => ({
            data: null,
            error: { code: '23505', message: 'dup' },
          })),
        ],
      });

      await expect(repo.insertCategory('Comptes')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_CATEGORY_DUPLICATE.code,
      });
    });

    it('deleteCategory maps the RESTRICT violation to ASSET_CATEGORY_NOT_EMPTY', async () => {
      const { repo } = createRepository({
        asset_category: [
          query(() => ({
            data: null,
            error: { code: '23503', message: 'fk' },
          })),
        ],
      });

      await expect(repo.deleteCategory('cat-1')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_CATEGORY_NOT_EMPTY.code,
      });
    });

    it('deleteCategory throws ASSET_CATEGORY_NOT_FOUND when no row was deleted', async () => {
      const { repo } = createRepository({
        asset_category: [query(() => ({ data: [], error: null }))],
      });

      await expect(repo.deleteCategory('other')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_CATEGORY_NOT_FOUND.code,
      });
    });
  });

  describe('transfers (PUL-393)', () => {
    const transferRow = (overrides: Record<string, unknown> = {}) => ({
      id: 't1',
      user_id: 'user-1',
      from_asset_id: 'courant',
      to_asset_id: 'revolut',
      amount: 'enc:600',
      transferred_at: '2026-11-12T09:00:00+00:00',
      is_creation: false,
      ...overrides,
    });
    const decrypted = {
      id: 't1',
      fromAssetId: 'courant',
      toAssetId: 'revolut',
      amount: 600,
      transferredAt: '2026-11-12T09:00:00+00:00',
      isCreation: false,
    };

    it('reads the transfers noted since an instant, of the user, decrypted', async () => {
      const read = query(() => ({ data: [transferRow()], error: null }));
      const { repo } = createRepository({ asset_transfer: [read] });

      expect(
        await repo.findTransfers({ since: '2026-11-01T08:00:00Z' }),
      ).toEqual([decrypted]);
      expect(read.argsOf('eq')).toEqual([['user_id', 'user-1']]);
      expect(read.argsOf('gte')).toEqual([
        ['transferred_at', '2026-11-01T08:00:00Z'],
      ]);
      expect(read.argsOf('or')).toEqual([]);
    });

    it('reads every transfer of one account, on either side', async () => {
      const read = query(() => ({ data: [], error: null }));
      const { repo } = createRepository({ asset_transfer: [read] });

      await repo.findTransfers({ assetId: 'revolut' });

      expect(read.argsOf('or')).toEqual([
        ['from_asset_id.eq.revolut,to_asset_id.eq.revolut'],
      ]);
      expect(read.argsOf('gte')).toEqual([]);
    });

    it('does not read an undecryptable amount as zero', async () => {
      const { repo } = createRepository(
        {
          asset_transfer: [
            query(() => ({ data: [transferRow()], error: null })),
          ],
        },
        {
          decryptAmount: jest.fn(() => {
            throw new Error('bad tag');
          }),
        },
      );

      await expect(repo.findTransfers({ assetId: 'revolut' })).rejects.toThrow(
        'bad tag',
      );
    });

    it('answers null for an unknown transfer', async () => {
      const { repo } = createRepository({
        asset_transfer: [query(() => ({ data: null, error: null }))],
      });

      expect(await repo.findTransfer('other')).toBeNull();
    });

    it('writes the amount encrypted and leaves the instant to the database', async () => {
      const insert = query(() => ({ data: transferRow(), error: null }));
      const { repo } = createRepository({ asset_transfer: [insert] });

      const created = await repo.insertTransfer({
        fromAssetId: 'courant',
        toAssetId: 'revolut',
        amount: 600,
      });

      expect(created).toEqual(decrypted);
      expect(
        JSON.parse(JSON.stringify(insert.argsOf('insert')[0]?.[0])),
      ).toEqual({
        user_id: 'user-1',
        from_asset_id: 'courant',
        to_asset_id: 'revolut',
        amount: 'enc:600',
      });
    });

    it('writes only the patch, the amount encrypted, and now for a null instant', async () => {
      setSystemTime(new Date('2026-11-12T10:00:00.000Z'));
      const update = query(() => ({ data: transferRow(), error: null }));
      const { repo } = createRepository({ asset_transfer: [update] });

      await repo.updateTransfer('t1', { amount: 700, transferredAt: null });
      setSystemTime();

      expect(
        JSON.parse(JSON.stringify(update.argsOf('update')[0]?.[0])),
      ).toEqual({
        amount: 'enc:700',
        transferred_at: '2026-11-12T10:00:00.000Z',
      });
      expect(update.argsOf('eq')).toEqual([
        ['id', 't1'],
        ['user_id', 'user-1'],
      ]);
    });

    it('answers ASSET_NOT_FOUND when the transfer to update or delete is not the user’s', async () => {
      const { repo } = createRepository({
        asset_transfer: [
          query(() => ({
            data: null,
            error: { code: 'PGRST116', message: 'no rows' },
          })),
          query(() => ({ data: [], error: null })),
        ],
      });

      await expect(
        repo.updateTransfer('other', { amount: 1 }),
      ).rejects.toMatchObject({ code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code });
      await expect(repo.deleteTransfer('other')).rejects.toMatchObject({
        code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
      });
    });
  });
});
