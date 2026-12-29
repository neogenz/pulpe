import type { User } from '@supabase/supabase-js';
import { describe, it, expect, mock } from 'bun:test';
import {
  POSTGREST_FILTER_CHUNK_SIZE,
  POSTGREST_PAGE_SIZE,
  fetchAllPages,
  fetchRowsByParentIds,
  listAllAuthUsers,
} from './postgrest-pagination';

/** A source of `total` rows that answers `.range(from, to)` the way PostgREST does. */
function pagedSource(total: number) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: `row-${i}` }));
  const ranges: Array<[number, number]> = [];
  return {
    ranges,
    page: (from: number, to: number) => {
      ranges.push([from, to]);
      return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
    },
  };
}

describe('fetchAllPages', () => {
  it('returns the rows a single truncated page would have dropped', async () => {
    const source = pagedSource(POSTGREST_PAGE_SIZE + 1);

    const rows = await fetchAllPages(source.page);

    expect(rows).toHaveLength(POSTGREST_PAGE_SIZE + 1);
    expect(source.ranges).toEqual([
      [0, POSTGREST_PAGE_SIZE - 1],
      [POSTGREST_PAGE_SIZE, POSTGREST_PAGE_SIZE * 2 - 1],
    ]);
  });

  it('stops on the first short page', async () => {
    const source = pagedSource(3);

    const rows = await fetchAllPages(source.page);

    expect(rows).toHaveLength(3);
    expect(source.ranges).toEqual([[0, POSTGREST_PAGE_SIZE - 1]]);
  });

  it('asks for one more page when the count is an exact multiple of the page size', async () => {
    const source = pagedSource(POSTGREST_PAGE_SIZE);

    const rows = await fetchAllPages(source.page);

    expect(rows).toHaveLength(POSTGREST_PAGE_SIZE);
    expect(source.ranges).toHaveLength(2);
  });

  it('reads the pages after the first one together when asked to', async () => {
    const source = pagedSource(POSTGREST_PAGE_SIZE * 4 + 800);
    let inFlight = 0;
    const inFlightByCall: number[] = [];

    const rows = await fetchAllPages(async (from, to) => {
      inFlightByCall.push(++inFlight);
      const page = await source.page(from, to);
      inFlight--;
      return page;
    }, 4);

    expect(inFlightByCall).toEqual([1, 1, 2, 3, 4]);
    expect(rows.map((row) => row.id)).toEqual(
      Array.from({ length: 4800 }, (_, i) => `row-${i}`),
    );
  });

  it('raises the query error instead of returning a partial set', async () => {
    const boom = new Error('connection reset');

    await expect(
      fetchAllPages(() => Promise.resolve({ data: null, error: boom })),
    ).rejects.toBe(boom);
  });

  it('refuses an ambiguous reply with neither rows nor error', async () => {
    await expect(
      fetchAllPages(() => Promise.resolve({ data: null, error: null })),
    ).rejects.toThrow('Ambiguous Supabase response');
  });
});

describe('fetchRowsByParentIds', () => {
  it('splits the ids into chunks and keeps the rows of every chunk', async () => {
    const parentIds = Array.from(
      { length: POSTGREST_FILTER_CHUNK_SIZE + 1 },
      (_, i) => `parent-${i}`,
    );
    const seenChunks: string[][] = [];

    const rows = await fetchRowsByParentIds(parentIds, (ids) => {
      seenChunks.push(ids);
      return Promise.resolve({
        data: ids.map((id) => ({ id })),
        error: null,
      });
    });

    expect(seenChunks.map((c) => c.length)).toEqual([
      POSTGREST_FILTER_CHUNK_SIZE,
      1,
    ]);
    expect(rows).toHaveLength(POSTGREST_FILTER_CHUNK_SIZE + 1);
  });

  it('pages inside a chunk as well as across chunks', async () => {
    const source = pagedSource(POSTGREST_PAGE_SIZE + 5);

    const rows = await fetchRowsByParentIds(['parent-1'], (_ids, from, to) =>
      source.page(from, to),
    );

    expect(rows).toHaveLength(POSTGREST_PAGE_SIZE + 5);
  });

  it('reads nothing when there is no parent', async () => {
    let called = false;

    const rows = await fetchRowsByParentIds([], () => {
      called = true;
      return Promise.resolve({ data: [], error: null });
    });

    expect(rows).toEqual([]);
    expect(called).toBe(false);
  });
});

describe('listAllAuthUsers', () => {
  const accounts = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `user-${i}` }) as User);
  const adminAnswering = (pageSizes: number[], error?: Error) => ({
    listUsers: mock(async ({ page = 1 } = {}) =>
      pageSizes[page - 1] === undefined && error
        ? { data: { users: [] }, error }
        : { data: { users: accounts(pageSizes[page - 1] ?? 0) }, error: null },
    ),
  });

  it('reads every page up to the first short one', async () => {
    const admin = adminAnswering([POSTGREST_PAGE_SIZE, 2, 5]);

    const users = await listAllAuthUsers(admin as never);

    expect(users).toHaveLength(POSTGREST_PAGE_SIZE + 2);
    expect(admin.listUsers.mock.calls).toEqual([
      [{ page: 1, perPage: POSTGREST_PAGE_SIZE }],
      [{ page: 2, perPage: POSTGREST_PAGE_SIZE }],
    ]);
  });

  it('fails instead of answering a partial list', async () => {
    const admin = adminAnswering([POSTGREST_PAGE_SIZE], new Error('down'));

    await expect(listAllAuthUsers(admin as never)).rejects.toThrow('down');
  });

  it('stops when the service never answers a short page', async () => {
    const admin = adminAnswering(Array(200).fill(POSTGREST_PAGE_SIZE));

    await listAllAuthUsers(admin as never);

    expect(admin.listUsers).toHaveBeenCalledTimes(100);
  });
});
