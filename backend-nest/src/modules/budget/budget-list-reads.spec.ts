/**
 * The readers of the months run on the real repository over in-memory tables:
 * the number of reads must not grow with the number of budgets, and grouping
 * them must not change an amount.
 */
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ListBudgetsQuery } from 'pulpe-shared';
import { createMockAuthenticatedUser } from '@/test/test-mocks';
import type { InfoLogger } from '@common/logger';
import { POSTGREST_PAGE_SIZE } from '@common/utils/postgrest-pagination';
import type { EncryptionPort } from '@modules/encryption/domain/ports/encryption.port';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { FindAllBudgetsUseCase } from './application/find-all-budgets.use-case';
import { FindAllSparseBudgetsUseCase } from './application/find-all-sparse-budgets.use-case';
import { toSparseApi } from './infrastructure/mappers/budget.mapper';
import type { MonthFilter } from './domain/budget.entity';
import { isClosedMonth } from './domain/drift-history';
import { SupabaseBudgetRepository } from './infrastructure/persistence/supabase-budget.repository';

type Row = Record<string, unknown>;
type Table = 'monthly_budget' | 'budget_line' | 'transaction' | 'asset';

const ALL_FIELDS =
  'month,year,rollover,totalExpenses,totalSavings,totalIncome,remaining';
const UNREADABLE = 'enc:bad';

const user = createMockAuthenticatedUser();
const warn = mock((_context: Row, _message: string) => {});
const logger = { info: () => {}, warn } as unknown as InfoLogger;

const decryptAmount = (ciphertext: string) => {
  if (ciphertext === UNREADABLE) throw new Error('unable to authenticate data');
  return Number(ciphertext.slice(4));
};
const encryption = {
  getDekFor: async () => Buffer.alloc(32),
  decryptAmount,
  tryDecryptAmount: (
    ciphertext: string,
    _dek: Buffer,
    fallback: number | null,
  ) => (ciphertext === UNREADABLE ? fallback : decryptAmount(ciphertext)),
} as unknown as EncryptionPort;

let tables: Record<Table, Row[]>;
let reads: Table[];
let isFailing: (table: Table) => boolean;

beforeEach(() => {
  tables = { monthly_budget: [], budget_line: [], transaction: [], asset: [] };
  reads = [];
  isFailing = () => false;
  warn.mockClear();
});

type Order = { column: string; ascending: boolean };

function sortedBy(rows: Row[], orders: Order[]): Row[] {
  return [...rows].sort((a, b) => {
    for (const { column, ascending } of orders) {
      if (a[column] === b[column]) continue;
      const isBefore = (a[column] as string) < (b[column] as string);
      return isBefore === ascending ? -1 : 1;
    }
    return 0;
  });
}

/** `accountId:account_id` answers the column `account_id` as `accountId`. */
function selected(row: Row, columns: string): Row {
  return Object.fromEntries(
    columns.split(', ').map((column) => {
      const [name, source = name] = column.split(':');
      return [name, row[source]];
    }),
  );
}

/**
 * One PostgREST query: filters, orders and cuts at `max_rows` like the real
 * one, on the table and on the one embedded as `rows` in each of its rows.
 */
function query(table: Table) {
  let rows = tables[table];
  let embed: { table: Table; columns: string } | null = null;
  const orders: Order[] = [];
  const embeddedOrders: Order[] = [];
  let window = [0, POSTGREST_PAGE_SIZE];
  let embeddedWindow = [0, POSTGREST_PAGE_SIZE];
  const settle = () => {
    const read = embed?.table ?? table;
    if (isFailing(read))
      return { data: null, error: new Error(`${read} is down`) };
    const page = sortedBy(rows, orders).slice(...window);
    if (!embed) return { data: page, error: null };
    const { table: embeddedTable, columns } = embed;
    const data = page.map(({ id }) => ({
      id,
      rows: sortedBy(
        tables[embeddedTable].filter((row) => row.budget_id === id),
        embeddedOrders,
      )
        .slice(...embeddedWindow)
        .map((row) => selected(row, columns)),
    }));
    return { data, error: null };
  };
  const builder = {
    select: (columns: string) => {
      const [, name, embeddedColumns] =
        /^id, rows:(\w+)!\w+\((.*)\)$/.exec(columns) ?? [];
      if (name) embed = { table: name as Table, columns: embeddedColumns };
      reads.push(embed?.table ?? table);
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
    order: (
      column: string,
      { ascending = true, referencedTable }: Partial<Order> & Embedded,
    ) => {
      (referencedTable ? embeddedOrders : orders).push({ column, ascending });
      return builder;
    },
    range: (from: number, to: number, { referencedTable }: Embedded = {}) => {
      if (referencedTable) {
        if (!embeddedOrders.some(({ column }) => column === 'id'))
          throw new Error(`${embed?.table} is paged without a stable order`);
        embeddedWindow = [from, to + 1];
      } else window = [from, to + 1];
      return builder;
    },
    then: (resolve: (result: unknown) => void) => resolve(settle()),
  };
  return builder;
}
type Embedded = { referencedTable?: string };

const provider = {
  user,
  client: {
    from: query,
  },
} as unknown as AuthenticatedSupabaseProvider;

const repository = () => new SupabaseBudgetRepository(provider, encryption);

/** What GET /budgets answers without `fields`, oldest month first. */
async function fullList() {
  const useCase = new FindAllBudgetsUseCase(repository(), logger);
  return (await useCase.execute(user)).reverse();
}

/** What GET /budgets answers with `fields`, oldest month first. */
async function sparseList({
  fields = ALL_FIELDS,
  ...filter
}: Partial<ListBudgetsQuery> = {}) {
  const requested = fields.split(',');
  const useCase = new FindAllSparseBudgetsUseCase(repository(), logger);
  const months = await useCase.execute(user, requested, filter);
  return months.map((month) => toSparseApi(month, requested)).reverse();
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

describe('fetchBudgets', () => {
  const idsOf = async (filter: MonthFilter) =>
    (await repository().fetchBudgets(filter)).map(({ id }) => id);

  it('answers the months of the session user only, newest first, page by page', async () => {
    addMonths(24);
    tables.monthly_budget.push({
      id: 'foreign',
      user_id: 'someone',
      year: 2030,
    });

    expect(await idsOf({ limit: 2, offset: 0 })).toEqual([
      '2027-12',
      '2027-11',
    ]);
    expect(await idsOf({ limit: 3, offset: 11 })).toEqual([
      '2027-01',
      '2026-12',
      '2026-11',
    ]);
    expect(await idsOf({ ids: ['2026-03', 'foreign', '2026-05'] })).toEqual([
      '2026-05',
      '2026-03',
    ]);
  });
});

describe('fetchMonthMovements', () => {
  // Whatever moved on a separated account stays out of the month.
  it('leaves out a separated account, the reals of its prévisions included', async () => {
    const november = addBudget(2026, 11, null);
    const salary = addLine(november, {
      kind: 'income',
      amount: 'enc:6000',
      account_id: 'courant',
      checked_at: '2026-11-28T10:00:00Z',
    });
    addSeparatedMovements(november);
    addTransaction(november, {
      kind: 'expense',
      amount: UNREADABLE,
      account_id: 'chantier',
    });
    addTransaction(november, {
      kind: 'expense',
      amount: null,
      account_id: 'courant',
    });

    const movements = await repository().fetchMonthMovements({
      ids: [november],
    });

    const month = movements.get(november);
    expect(month?.budgetLines).toMatchObject([
      { id: salary, kind: 'income', amount: 6000, accountId: 'courant' },
    ]);
    expect(month?.transactions).toMatchObject([
      { kind: 'expense', amount: 0, budgetLineId: null },
    ]);
    expect(month?.hasUnreadableAmount).toBe(false);
    // Its only unchecked prévision is separated: the month still closes.
    expect(
      isClosedMonth(
        { month: 11, year: 2026, ...month! },
        1,
        new Date('2026-12-12T00:00:00Z'),
      ),
    ).toBe(true);
  });

  it.each([
    ['BUDGET', 'budget_line'],
    ['TRANSACTION', 'transaction'],
  ])(
    'answers %s_FETCH_FAILED instead of zeros when %s cannot be read',
    async (code, down) => {
      addMonths(1);
      isFailing = (table) => table === down;

      await expect(repository().fetchMonthMovements()).rejects.toMatchObject({
        code: `ERR_${code}_FETCH_FAILED`,
      });
    },
  );
});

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

  it('gives the same totals as the sparse list', async () => {
    addWinterMonths();
    addSeparatedMovements('2026-02');
    addLine('2026-01', { kind: 'saving', amount: 'enc:7' });
    const totals = (
      await sparseList({ fields: 'totalIncome,totalExpenses,totalSavings' })
    ).map(({ id: _id, ...month }) => month);

    expect(totals[0].totalSavings).toBe(7);
    expect(await fullList()).toMatchObject(totals);
  });

  it.each([
    ['prévision', addLine],
    ['movement', addTransaction],
  ])(
    'keeps the stored balance and counts 0 in the totals of the only month holding an unreadable %s',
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
      expect(
        budgets.map(({ totalIncome, totalExpenses, totalSavings }) => [
          cents(totalIncome),
          cents(totalExpenses),
          cents(totalSavings),
        ]),
      ).toEqual(Array(3).fill([10000, 4000, 0]));
    },
  );

  it.each([
    ['prévisions', 'budget_line', addLine],
    ['movements', 'transaction', addTransaction],
  ])('counts the %s past the first page', async (_case, table, add) => {
    const january = addBudget(2026, 1, 'enc:0');
    for (let i = 0; i < POSTGREST_PAGE_SIZE + 1; i++)
      add(january, { kind: 'expense', amount: 'enc:1' });
    const february = addBudget(2026, 2, 'enc:0');
    addTransaction(february, { kind: 'expense', amount: 'enc:25.50' });

    const budgets = await fullList();

    expect(budgets.map((b) => cents(b.remaining))).toEqual([
      -(POSTGREST_PAGE_SIZE + 1) * 100,
      -2550,
    ]);
    // Both months, then January again: page 1, and pages 2 to 5 at the same time.
    expect(reads.filter((read) => read === table)).toHaveLength(6);
  });

  it('answers every month with its stored balance when the movements cannot be read', async () => {
    addMonthsStoredAt10(3);
    isFailing = (table) => table === 'budget_line';

    const budgets = await fullList();

    expect(budgets.map((b) => cents(b.remaining))).toEqual([1000, 2000, 3000]);
    expect(budgets[0]).not.toHaveProperty('totalIncome');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ['full', fullList],
  ['sparse', sparseList],
])('refuses the %s list when the budgets cannot be read', async (_, list) => {
  addMonths(1);
  isFailing = (table) => table === 'monthly_budget';

  await expect(list()).rejects.toMatchObject({
    code: 'ERR_BUDGET_FETCH_FAILED',
  });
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
    let monthReads = 0;
    // The page itself is the first read of the months, the rollover the second.
    isFailing = (table) => table === 'monthly_budget' && ++monthReads === 2;

    const budgets = await sparseList();

    expect(budgets.map((b) => b.rollover)).toEqual([0, 0, 0]);
    expect(budgets.map((b) => cents(b.remaining))).toEqual([6000, 6000, 6000]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('keeps the last month’s amounts when a newer budget shifts the page', async () => {
    addMonths(36);
    const repo = repository();
    const read = repo.fetchMonthMovements.bind(repo);
    repo.fetchMonthMovements = (filter) => {
      addBudget(2029, 1, 'enc:0');
      return read(filter);
    };
    const months = await new FindAllSparseBudgetsUseCase(repo, logger).execute(
      user,
      ALL_FIELDS.split(','),
      { limit: 36, offset: 0 },
    );
    expect(months.at(-1)).toMatchObject({
      id: '2026-01',
      totalIncome: 100,
      totalExpenses: 40,
      remaining: 60,
    });
  });

  it('answers an empty page', async () => {
    addMonths(2);

    expect(await sparseList({ year: 2030 })).toEqual([]);
  });

  it.each([
    ['month,year', ['monthly_budget'], ['id', 'month', 'year']],
    ['rollover', ['monthly_budget', 'monthly_budget'], ['id', 'rollover']],
    [
      'totalExpenses',
      ['monthly_budget', 'budget_line', 'transaction', 'asset'],
      ['id', 'totalExpenses'],
    ],
  ])('reads and answers only what %s needs', async (fields, tables, answer) => {
    addMonths(1);

    const [month] = await sparseList({ fields });

    expect(reads).toEqual(tables as Table[]);
    expect(Object.keys(month)).toEqual(answer);
  });
});
