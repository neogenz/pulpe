/**
 * The two budget lists run on the real repository over in-memory tables: the
 * number of reads must not grow with the number of budgets, and grouping them
 * must not change an amount.
 */
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ListBudgetsQuery } from 'pulpe-shared';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import { BusinessException } from '@common/exceptions/business.exception';
import type { InfoLogger } from '@common/logger';
import { POSTGREST_PAGE_SIZE } from '@common/utils/postgrest-pagination';
import type { CacheService } from '@modules/cache/cache.service';
import type { EncryptionPort } from '@modules/encryption/encryption.tokens';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { FindAllBudgetsUseCase } from './application/find-all-budgets.use-case';
import { FindAllSparseBudgetsUseCase } from './application/find-all-sparse-budgets.use-case';
import { BudgetMapper } from './infrastructure/mappers/budget.mapper';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';

type Row = Record<string, unknown>;
type Table = 'monthly_budget' | 'budget_line' | 'transaction' | 'asset';

const ALL_FIELDS =
  'month,year,rollover,totalExpenses,totalSavings,totalIncome,remaining';
const ROLLOVER_COLUMNS = 'id, month, year, ending_balance';
const UNREADABLE = 'enc:bad';

const user = createMockAuthenticatedUser();
const warn = mock((_context: Row, _message: string) => {});
const logger = { info: () => {}, warn } as unknown as InfoLogger;
const cache = {
  getOrSet: (
    _user: string,
    _key: string,
    _ttl: number,
    fetcher: () => unknown,
  ) => fetcher(),
} as unknown as CacheService;

const decryptAmount = (ciphertext: string) => {
  if (ciphertext === UNREADABLE) throw new Error('unable to authenticate data');
  return Number(ciphertext.slice(4));
};
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  decryptAmount,
  tryDecryptAmount: (ciphertext: string, _dek: Buffer, fallback: number) =>
    ciphertext === UNREADABLE ? fallback : decryptAmount(ciphertext),
} as unknown as EncryptionPort;

let tables: Record<Table, Row[]>;
let reads: Table[];
let isFailing: (table: Table, columns: string) => boolean;

beforeEach(() => {
  tables = { monthly_budget: [], budget_line: [], transaction: [], asset: [] };
  reads = [];
  isFailing = () => false;
  warn.mockClear();
});

/** One PostgREST query: filters, orders and cuts at `max_rows` like the real one. */
function query(table: Table) {
  let rows = tables[table];
  let columns = '';
  const orders: { column: string; ascending: boolean }[] = [];
  let window = [0, POSTGREST_PAGE_SIZE];
  const settle = () => {
    if (isFailing(table, columns))
      return { data: null, error: new Error(`${table} is down`) };
    const sorted = [...rows].sort((a, b) => {
      for (const { column, ascending } of orders) {
        if (a[column] === b[column]) continue;
        const isBefore = (a[column] as string) < (b[column] as string);
        return isBefore === ascending ? -1 : 1;
      }
      return 0;
    });
    return { data: sorted.slice(...window), error: null };
  };
  const builder = {
    select: (selected: string) => {
      columns = selected;
      return builder;
    },
    eq: (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] === value);
      return builder;
    },
    in: (column: string, values: unknown[]) => {
      rows = rows.filter((row) => values.includes(row[column]));
      return builder;
    },
    order: (column: string, { ascending }: { ascending: boolean }) => {
      orders.push({ column, ascending });
      return builder;
    },
    range: (from: number, to: number) => {
      const isPagedToTheEnd =
        table === 'budget_line' || table === 'transaction';
      if (isPagedToTheEnd && !orders.some(({ column }) => column === 'id'))
        throw new Error(`${table} is paged without a stable order`);
      window = [from, to + 1];
      return builder;
    },
    then: (resolve: (result: unknown) => void) => resolve(settle()),
  };
  return builder;
}

const provider = {
  user,
  client: {
    from: (table: Table) => {
      reads.push(table);
      return query(table);
    },
  },
} as unknown as AuthenticatedSupabaseProvider;

function fullListUseCase(): FindAllBudgetsUseCase {
  const repo = new SupabaseBudgetRepository(provider, encryption);
  return new FindAllBudgetsUseCase(
    repo,
    cache,
    new FindAllSparseBudgetsUseCase(repo, logger),
    logger,
  );
}

/** What GET /budgets answers without `fields`, oldest month first. */
async function fullList() {
  const result = await fullListUseCase().execute(user);
  if (result.kind !== 'list') throw new Error('expected the full list');
  return result.budgets.reverse();
}

/** What GET /budgets answers with `fields`, oldest month first. */
async function sparseList(query: Partial<ListBudgetsQuery> = {}) {
  const result = await fullListUseCase().execute(user, {
    fields: ALL_FIELDS,
    ...query,
  });
  if (result.kind !== 'sparse') throw new Error('expected the sparse list');
  return new BudgetMapper().toSparseApiList(result.items).reverse();
}

const cents = (amount: number | undefined) => Math.round((amount ?? NaN) * 100);

function addBudget(year: number, month: number, endingBalance: string | null) {
  const id = `${year}-${String(month).padStart(2, '0')}`;
  tables.monthly_budget.push({
    id,
    user_id: user.id,
    month,
    year,
    ending_balance: endingBalance,
  });
  return id;
}

let nextId = 0;
const movementId = () => `m-${String(nextId++).padStart(5, '0')}`;

function addLine(budgetId: string, line: Row): string {
  const id = movementId();
  tables.budget_line.push({
    id,
    budget_id: budgetId,
    account_id: null,
    ...line,
  });
  return id;
}

function addTransaction(budgetId: string, transaction: Row): void {
  tables.transaction.push({
    id: movementId(),
    budget_id: budgetId,
    account_id: null,
    budget_line_id: null,
    ...transaction,
  });
}

/** `count` months from January 2026, each with a prévision and a movement. */
function addMonths(count: number): void {
  for (let i = 0; i < count; i++) {
    const id = addBudget(2026 + Math.floor(i / 12), (i % 12) + 1, 'enc:60');
    addLine(id, { kind: 'income', amount: 'enc:100' });
    addTransaction(id, { kind: 'expense', amount: 'enc:40' });
  }
}

/**
 * January ends on 1000.50 − 350.40 (a prévision of 300.25 overspent) − 150 =
 * 500.10, February on −100.05. March does not exist. April's stored balance is
 * out of date: its movements give 200.20 − 50.15 = 150.05.
 */
function addWinterMonths(): void {
  const january = addBudget(2026, 1, 'enc:500.10');
  addLine(january, { kind: 'income', amount: 'enc:1000.50' });
  const groceries = addLine(january, { kind: 'expense', amount: 'enc:300.25' });
  addTransaction(january, {
    kind: 'expense',
    amount: 'enc:350.40',
    budget_line_id: groceries,
  });
  addTransaction(january, { kind: 'expense', amount: 'enc:150' });

  const february = addBudget(2026, 2, 'enc:-100.05');
  addLine(february, { kind: 'expense', amount: 'enc:100.05' });

  const april = addBudget(2026, 4, 'enc:999');
  addLine(april, { kind: 'income', amount: 'enc:200.20' });
  addLine(april, { kind: 'expense', amount: 'enc:50.15' });
}

function addSeparatedMovements(budgetId: string): void {
  tables.asset.push({
    id: 'chantier',
    user_id: user.id,
    name: 'Chantier',
    direction: 'own',
    archived_at: null,
    separated_from_budget: true,
    currency: 'CHF',
  });
  const tiler = addLine(budgetId, {
    kind: 'expense',
    amount: 'enc:3000',
    account_id: 'chantier',
  });
  addTransaction(budgetId, {
    kind: 'expense',
    amount: 'enc:1000',
    budget_line_id: tiler,
  });
}

describe('full budget list', () => {
  /** Tells a stored balance (10) from the one the movements give (60). */
  function addMonthsStoredAt10(count: number): void {
    addMonths(count);
    for (const row of tables.monthly_budget) row.ending_balance = 'enc:10';
  }

  it.each([2, 24])('makes 4 reads for %d budgets', async (count) => {
    addMonths(count);

    expect(await fullList()).toHaveLength(count);

    expect([...reads].sort()).toEqual([
      'asset',
      'budget_line',
      'monthly_budget',
      'transaction',
    ]);
  });

  it('adds the balance of each month to the stored ones before it and leaves a separated account out', async () => {
    addWinterMonths();
    addSeparatedMovements('2026-02');

    const budgets = await fullList();

    expect(budgets.map((b) => b.id)).toEqual(['2026-01', '2026-02', '2026-04']);
    expect(budgets.map((b) => cents(b.remaining))).toEqual([
      50010, 40005, 55010,
    ]);
  });

  it.each([
    ['prévision', addLine],
    ['movement', addTransaction],
  ])(
    'keeps the stored balance of the only month holding an unreadable %s',
    async (_case, add) => {
      addMonthsStoredAt10(3);
      add('2026-02', { kind: 'expense', amount: UNREADABLE });

      const budgets = await fullList();

      expect(budgets.map((b) => cents(b.remaining))).toEqual([
        6000,
        1000 + 1000,
        6000 + 2000,
      ]);
      expect(warn.mock.calls.map(([context]) => context.budgetId)).toEqual([
        '2026-02',
      ]);
    },
  );

  it('counts the movements past the first page', async () => {
    const january = addBudget(2026, 1, 'enc:0');
    for (let i = 0; i < POSTGREST_PAGE_SIZE; i++)
      addTransaction(january, { kind: 'expense', amount: 'enc:1' });
    const february = addBudget(2026, 2, 'enc:0');
    addTransaction(february, { kind: 'expense', amount: 'enc:25.50' });

    const budgets = await fullList();

    expect(budgets.map((b) => cents(b.remaining))).toEqual([
      -POSTGREST_PAGE_SIZE * 100,
      -2550,
    ]);
    // Page 1, then pages 2 to 5 at the same time.
    expect(reads.filter((table) => table === 'transaction')).toHaveLength(5);
  });

  it('answers every month with its stored balance when the movements cannot be read', async () => {
    addMonthsStoredAt10(3);
    isFailing = (table) => table === 'budget_line';

    const budgets = await fullList();

    expect(budgets.map((b) => cents(b.remaining))).toEqual([1000, 2000, 3000]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ['full', fullList],
  ['sparse', sparseList],
])('refuses the %s list when the budgets cannot be read', async (_, list) => {
  addMonths(1);
  isFailing = (table, columns) => table === 'monthly_budget' && columns === '*';

  await expect(list()).rejects.toThrow(BusinessException);
});

describe('sparse budget list', () => {
  it.each([2, 24])('makes 5 reads for %d budgets', async (count) => {
    addMonths(count);

    expect(await sparseList()).toHaveLength(count);

    expect([...reads].sort()).toEqual([
      'asset',
      'budget_line',
      'monthly_budget',
      'monthly_budget',
      'transaction',
    ]);
  });

  it('carries the stored balances over a missing month and leaves a separated account out', async () => {
    addWinterMonths();
    addSeparatedMovements('2026-02');

    const budgets = await sparseList();

    expect(budgets.map((b) => b.id)).toEqual(['2026-01', '2026-02', '2026-04']);
    expect(budgets.map((b) => cents(b.rollover))).toEqual([0, 50010, 40005]);
    expect(budgets.map((b) => cents(b.remaining))).toEqual([
      50010, 40005, 55010,
    ]);
  });

  it('counts the budgets the filter leaves out in the rollover', async () => {
    addMonths(24);

    const budgets = await sparseList({ year: 2027, limit: 1, offset: 1 });

    expect(budgets.map((b) => b.id)).toEqual(['2027-11']);
    expect(cents(budgets[0].rollover)).toBe(22 * 6000);
  });

  it('counts an unreadable amount as 0 in its own month only', async () => {
    addMonths(3);
    addLine('2026-02', { kind: 'expense', amount: UNREADABLE });

    const budgets = await sparseList();

    expect(budgets.map((b) => cents(b.remaining))).toEqual([
      6000, 12000, 18000,
    ]);
  });

  it('answers a rollover of 0 when the stored balances cannot be read', async () => {
    addMonths(3);
    isFailing = (_table, columns) => columns === ROLLOVER_COLUMNS;

    const budgets = await sparseList();

    expect(budgets.map((b) => b.rollover)).toEqual([0, 0, 0]);
    expect(budgets.map((b) => cents(b.remaining))).toEqual([6000, 6000, 6000]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not read the balances for an empty page', async () => {
    addMonths(2);

    expect(await sparseList({ year: 2030 })).toEqual([]);

    expect(reads).toEqual(['monthly_budget']);
  });
});
