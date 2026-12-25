import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  setSystemTime,
  type Mock,
} from 'bun:test';
import { Buffer } from 'node:buffer';
import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import { ERROR_DEFINITIONS } from '@common/constants/error-definitions';
import type { SupabaseAssetRepository } from '../infrastructure/persistence/supabase-asset.repository';
import type { CurrencyService } from '@modules/currency/currency.service';
import { createMockExchangeRate, doubleOf } from '@/test/test-mocks';
import type {
  AssetHistoryEntry,
  AssetMovements,
  AssetSnapshot,
  AssetTransfer,
  AssetWithValue,
  MonthMovements,
  MovementLine,
} from '../domain/asset.entity';
import { GetAssetHistoryUseCase } from './get-asset-history.use-case';
import { GetNetWorthUseCase } from './get-net-worth.use-case';

const user: AuthenticatedUser = {
  id: 'user-1',
  email: 'test@example.com',
  accessToken: 'token',
  clientKey: Buffer.from('client-key'),
};

const COURANT_ID = '00000000-0000-4000-8000-0000000000c0';
const LIVRET_ID = '00000000-0000-4000-8000-0000000000c1';
const OCT_1 = '2026-10-01T08:00:00.000Z';
const NOV_1 = '2026-11-01T08:00:00.000Z';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function asset(overrides: Partial<AssetWithValue>): AssetWithValue {
  return {
    id: COURANT_ID,
    categoryId: 'cat-1',
    name: 'Compte courant',
    currency: 'CHF',
    direction: 'own',
    separatedFromBudget: false,
    inPulpe: true,
    archivedAt: null,
    recordedValue: 5_000,
    latestRecordedAt: NOV_1,
    ...overrides,
  };
}

function line(
  n: number,
  name: string,
  kind: MovementLine['kind'],
  amount: number,
  checkedAt: string,
): MovementLine {
  return {
    id: uuid(n),
    name,
    kind,
    amount,
    checkedAt,
    accountId: COURANT_ID,
    assetId: null,
    checkedReals: [],
  };
}

// PUL-379 jeu d'essai: entries of 4 800 on 1 October and 5 000 on 1 November.
const SNAPSHOTS: AssetSnapshot[] = [
  { id: uuid(1), value: 4_800, recordedAt: OCT_1 },
  { id: uuid(2), value: 5_000, recordedAt: NOV_1 },
];

function contractMovements(): AssetMovements {
  return {
    lines: [
      line(10, 'Assurance', 'expense', 300, '2026-10-28T10:00:00.000Z'),
      line(11, 'Loyer', 'expense', 1_500, '2026-11-03T10:00:00.000Z'),
      line(12, 'Salaire', 'income', 6_000, '2026-11-10T10:00:00.000Z'),
    ],
    freeMovements: [
      {
        id: uuid(13),
        name: 'Restaurant',
        accountId: COURANT_ID,
        kind: 'expense',
        amount: 80,
        checkedAt: '2026-11-05T10:00:00.000Z',
      },
    ],
  };
}

function label(entry: AssetHistoryEntry) {
  return entry.type === 'snapshot' ? `saisie ${entry.value}` : entry.name;
}

describe('GetAssetHistoryUseCase', () => {
  let assets: AssetWithValue[];
  let movements: AssetMovements;
  let findMovementsSince: ReturnType<typeof jest.fn>;
  let transfers: AssetTransfer[];
  let findTransfers: ReturnType<typeof jest.fn>;
  let findMonthMovements: ReturnType<typeof jest.fn>;
  let getRate: Mock<CurrencyService['getRate']>;
  let logger: {
    info: jest.Mock;
    debug: jest.Mock;
    warn: jest.Mock;
    trace: jest.Mock;
  };
  let repo: SupabaseAssetRepository;
  let useCase: GetAssetHistoryUseCase;

  beforeEach(() => {
    assets = [
      asset({}),
      asset({ id: LIVRET_ID, name: 'Livret', recordedValue: 10_000 }),
    ];
    movements = contractMovements();
    findMovementsSince = jest.fn(async () => movements);
    transfers = [];
    findTransfers = jest.fn(async () => transfers);
    findMonthMovements = jest.fn(
      async (): Promise<MonthMovements> => ({ lines: [], freeMovements: [] }),
    );
    getRate = jest.fn();
    logger = {
      info: jest.fn(),
      debug: jest.fn(),
      warn: jest.fn(),
      trace: jest.fn(),
    };
    repo = {
      findAllCategories: jest.fn(async () => []),
      findAll: jest.fn(async () => assets),
      findAllWithLatestValue: jest.fn(async () => assets),
      findSnapshots: jest.fn(async () => SNAPSHOTS),
      findMovementsSince,
      findTransfers,
      findMonthMovements,
    } as unknown as SupabaseAssetRepository;
    useCase = new GetAssetHistoryUseCase(
      repo,
      doubleOf<CurrencyService>({ getRate }),
      logger,
    );
  });

  const read = (cursor?: string, limit = 30) =>
    useCase.execute(COURANT_ID, { limit, cursor }, user);

  it('CA2: the header is the Compte courant at 9 420, last entry 5 000 on 1 November, as on Mon patrimoine', async () => {
    const netWorth = await new GetNetWorthUseCase(
      repo,
      doubleOf<CurrencyService>({ getRate }),
      logger,
    ).execute(user);

    const { asset: header } = await read();

    expect(header).toMatchObject({
      name: 'Compte courant',
      value: 9_420,
      recordedValue: 5_000,
      latestRecordedAt: NOV_1,
    });
    expect(header).toEqual(netWorth.assets[0]!);
  });

  it('reads the movements of this asset only, since its first entry', async () => {
    await read();

    expect(findMovementsSince).toHaveBeenCalledWith(OCT_1, COURANT_ID);
  });

  it('CA3, CA5: the whole history in one page, the effects above the last entry adding up to 4 420', async () => {
    const { asset: header, entries, nextCursor } = await read();

    expect(entries.map(label)).toEqual([
      'Salaire',
      'Restaurant',
      'Loyer',
      'saisie 5000',
      'Assurance',
      'saisie 4800',
    ]);
    expect(nextCursor).toBeNull();
    const open = entries.reduce(
      (sum, entry) =>
        entry.type === 'movement' && entry.supersededAt === null
          ? sum + (entry.effect ?? 0)
          : sum,
      0,
    );
    expect(open).toBe(4_420);
    expect(open).toBe(header.value - header.recordedValue);
  });

  it('CA11: pages of 2 follow each other until nextCursor is null', async () => {
    const pages: string[][] = [];
    let cursor: string | undefined;
    do {
      const page = await read(cursor, 2);
      pages.push(page.entries.map(label));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);

    expect(pages).toEqual([
      ['Salaire', 'Restaurant'],
      ['Loyer', 'saisie 5000'],
      ['Assurance', 'saisie 4800'],
    ]);
  });

  it('CA11: a movement checked between two pages goes on top and does not shift the next page', async () => {
    const first = await read(undefined, 2);
    movements.lines.push(
      line(14, 'Remboursement', 'income', 50, '2026-11-20T10:00:00.000Z'),
    );

    const second = await read(first.nextCursor ?? undefined, 2);

    expect(second.entries.map(label)).toEqual(['Loyer', 'saisie 5000']);
    expect((await read(undefined, 2)).entries.map(label)).toEqual([
      'Remboursement',
      'Salaire',
    ]);
  });

  it('CA11: a cursor past the last entry gives an empty last page', async () => {
    const page = await read(`0.1.${uuid(99)}`, 2);

    expect(page).toMatchObject({ entries: [], nextCursor: null });
  });

  it('an asset without any entry has no detail (404)', async () => {
    repo.findSnapshots = async () => [];

    await expect(read()).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
  });

  it.each([
    ['archived', { archivedAt: '2026-11-15T00:00:00.000Z' }],
    ['unknown or another user’s', { id: uuid(42) }],
  ])('CA15: an %s asset has no detail (404)', async (_, overrides) => {
    assets = [asset(overrides)];

    await expect(read()).rejects.toMatchObject({
      code: ERROR_DEFINITIONS.ASSET_NOT_FOUND.code,
    });
    expect(findMovementsSince).not.toHaveBeenCalled();
  });

  it('converts into the currency of the signed-in account', async () => {
    getRate.mockResolvedValue(createMockExchangeRate(1.05));

    const { asset: header } = await useCase.execute(
      COURANT_ID,
      { limit: 30 },
      { ...user, currency: 'EUR' },
    );

    expect(getRate).toHaveBeenCalledWith('CHF', 'EUR');
    // 5 000 CHF × 1.05 + 4 420 € of budget movements.
    expect(header.convertedValue).toBe(9_670.01);
  });

  it("CA14: a EUR asset shows its effects in euros at today's rate", async () => {
    assets = [asset({ currency: 'EUR' })];
    getRate.mockResolvedValue(createMockExchangeRate(0.8));

    const { entries } = await read();

    // 80 CHF / 0.8 = 100 EUR.
    expect(entries[1]).toMatchObject({ name: 'Restaurant', effect: -100 });
  });

  it('CA14: without a rate the value is the last entry and the effects are null', async () => {
    assets = [asset({ currency: 'EUR' })];
    getRate.mockRejectedValue(new Error('Currency API unavailable'));

    const { asset: header, entries } = await read();

    expect(header).toMatchObject({ value: 5_000, convertedValue: null });
    expect(entries[0]).toMatchObject({ name: 'Salaire', effect: null });
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });

  describe('a transfer on the detail (PUL-393)', () => {
    const ARCHIVED_ID = uuid(50);
    const virement = (
      overrides: Partial<AssetTransfer> = {},
    ): AssetTransfer => ({
      id: uuid(60),
      fromAssetId: COURANT_ID,
      toAssetId: LIVRET_ID,
      amount: 600,
      transferredAt: '2026-11-12T09:00:00.000Z',
      isCreation: false,
      ...overrides,
    });

    it('reads every transfer of this asset', async () => {
      await read();

      expect(findTransfers).toHaveBeenCalledWith({ assetId: COURANT_ID });
    });

    it('counts it in the value above the history, which adds up to that value', async () => {
      transfers = [virement()];

      const { asset: header, entries } = await read();

      expect(header.value).toBe(9_420 - 600);
      expect(entries[0]).toMatchObject({
        id: uuid(60),
        name: 'Virement vers Livret',
        effect: -600,
        supersededAt: null,
      });
      const open = entries.reduce(
        (sum, entry) =>
          entry.type === 'movement' && entry.supersededAt === null
            ? sum + (entry.effect ?? 0)
            : sum,
        0,
      );
      expect(open).toBe(header.value - header.recordedValue);
    });

    it('names an archived account', async () => {
      assets.push(
        asset({
          id: ARCHIVED_ID,
          name: 'Ancien',
          archivedAt: '2026-10-01T00:00:00.000Z',
        }),
      );
      transfers = [
        virement({ fromAssetId: ARCHIVED_ID, toAssetId: COURANT_ID }),
      ];

      const { entries } = await read();

      expect(entries[0]).toMatchObject({
        name: "Virement d'Ancien",
        transfer: { label: { kind: 'from', name: 'Ancien' } },
      });
    });

    it('pages through a transfer noted at the very instant of an entry without losing a line', async () => {
      transfers = [virement({ transferredAt: NOV_1 })];
      const all = (await read()).entries.map((entry) => entry.id);

      const paged: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await read(cursor, 1);
        paged.push(...page.entries.map((entry) => entry.id));
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);

      expect(paged).toEqual(all);
      expect(all.indexOf(uuid(60))).toBe(all.indexOf(uuid(2)) + 1);
    });
  });

  describe('the month-end projection (PUL-380)', () => {
    const PHARMACIE = {
      kind: 'expense' as const,
      amount: 40,
      accountId: COURANT_ID,
      checkedAt: null,
    };
    const IMPOTS = {
      kind: 'expense' as const,
      amount: 2_000,
      checkedAt: null,
      accountId: COURANT_ID,
      assetId: null,
      reals: [],
    };

    afterEach(() => {
      setSystemTime();
    });

    it('reads the current budget: November on 12 November without a payday', async () => {
      setSystemTime(new Date('2026-11-12T10:00:00.000Z'));

      await read();

      expect(findMonthMovements).toHaveBeenCalledWith(COURANT_ID, 11, 2026);
    });

    it('reads the budget of the payday: December on 28 November with a payday on the 27th', async () => {
      setSystemTime(new Date('2026-11-28T10:00:00.000Z'));

      await useCase.execute(
        COURANT_ID,
        { limit: 30 },
        { ...user, payDayOfMonth: 27 },
      );

      expect(findMonthMovements).toHaveBeenCalledWith(COURANT_ID, 12, 2026);
    });

    it('CA4, CA9: projects November only, Impôts of December left out', async () => {
      setSystemTime(new Date('2026-11-12T10:00:00.000Z'));
      findMonthMovements.mockImplementation(
        async (_id: string, month: number): Promise<MonthMovements> =>
          month === 11
            ? { lines: [], freeMovements: [PHARMACIE] }
            : { lines: [IMPOTS], freeMovements: [] },
      );

      const page = await read();

      expect(page.monthEndProjection).toEqual({
        month: 11,
        year: 2026,
        value: 9_380,
      });
    });

    it('CA7: nothing to come this month, no projection', async () => {
      expect((await read()).monthEndProjection).toBeNull();
    });

    it('CA8: the asset and its history are the same with or without the month', async () => {
      const without = await read();
      findMonthMovements.mockResolvedValue({
        lines: [IMPOTS],
        freeMovements: [PHARMACIE],
      });

      const withMonth = await read();

      expect(withMonth.monthEndProjection).not.toBeNull();
      expect(withMonth.asset).toEqual(without.asset);
      expect(withMonth.entries).toEqual(without.entries);
      expect(withMonth.nextCursor).toBe(without.nextCursor);
    });

    it('CA8: the month unreadable, the history still shows without a projection', async () => {
      const without = await read();
      findMonthMovements.mockRejectedValue(
        new Error('budget_line unavailable'),
      );

      const page = await read();

      expect(page.monthEndProjection).toBeNull();
      expect(page.asset).toEqual(without.asset);
      expect(page.entries).toEqual(without.entries);
      expect(logger.warn).toHaveBeenCalled();
    });

    it('a EUR asset without a rate has no projection', async () => {
      assets = [asset({ currency: 'EUR' })];
      getRate.mockRejectedValue(new Error('Currency API unavailable'));
      findMonthMovements.mockResolvedValue({
        lines: [],
        freeMovements: [PHARMACIE],
      });

      expect((await read()).monthEndProjection).toBeNull();
    });
  });
});
