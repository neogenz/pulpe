import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * PostgREST truncates any response past `max_rows` (1 000 on this project, see
 * `supabase/config.toml`) and says nothing about it — the reply is a short array,
 * not an error. A batched read that folds several parents into one
 * `.in('parent_id', ids)` call therefore returns a partial row set as soon as the
 * account grows, and whatever is computed from it is silently wrong.
 *
 * These helpers read until a page comes back short. Every paged query MUST carry a
 * total order (`.order('id', …)`); without one Postgres is free to reorder between
 * pages, and rows would be skipped or counted twice.
 */

export const POSTGREST_PAGE_SIZE = 1_000;
export const POSTGREST_FILTER_CHUNK_SIZE = 100;
const AUTH_USERS_MAX_PAGES = 100;

type PageResult<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Read one query page by page until a page comes back short. The first page is
 * always read alone; `nextPagesAtOnce` reads the following ones in parallel.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PageResult<T>,
  nextPagesAtOnce = 1,
): Promise<T[]> {
  const rows: T[] = [];
  for (
    let start = 0, pageCount = 1;
    ;
    start += pageCount * POSTGREST_PAGE_SIZE, pageCount = nextPagesAtOnce
  ) {
    const pages = await Promise.all(
      Array.from({ length: pageCount }, (_, i) => {
        const from = start + i * POSTGREST_PAGE_SIZE;
        return fetchPage(from, from + POSTGREST_PAGE_SIZE - 1);
      }),
    );
    for (const { data, error } of pages) {
      if (error) throw error;
      if (data === null) throw new Error('Ambiguous Supabase response');

      rows.push(...data);
      if (data.length < POSTGREST_PAGE_SIZE) return rows;
    }
  }
}

/**
 * Read the rows of many parents: the ids are chunked so the URL stays within
 * PostgREST's limits, and each chunk is then paged to the end.
 */
export async function fetchRowsByParentIds<T>(
  parentIds: string[],
  fetchPage: (ids: string[], from: number, to: number) => PageResult<T>,
  nextPagesAtOnce?: number,
): Promise<T[]> {
  const rows: T[] = [];
  for (
    let offset = 0;
    offset < parentIds.length;
    offset += POSTGREST_FILTER_CHUNK_SIZE
  ) {
    const ids = parentIds.slice(offset, offset + POSTGREST_FILTER_CHUNK_SIZE);
    rows.push(
      ...(await fetchAllPages(
        (from, to) => fetchPage(ids, from, to),
        nextPagesAtOnce,
      )),
    );
  }
  return rows;
}

/** Every account of the project, from the auth admin API, which has no filter. */
export async function listAllAuthUsers(
  admin: Pick<SupabaseClient['auth']['admin'], 'listUsers'>,
): Promise<User[]> {
  const users: User[] = [];
  for (let page = 1; page <= AUTH_USERS_MAX_PAGES; page++) {
    const { data, error } = await admin.listUsers({
      page,
      perPage: POSTGREST_PAGE_SIZE,
    });
    if (error) throw error;

    users.push(...data.users);
    if (data.users.length < POSTGREST_PAGE_SIZE) break;
  }
  return users;
}
