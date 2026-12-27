import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type { AuthenticatedSupabaseClient } from '@modules/supabase/supabase.service';
import type { AuthenticatedSupabaseProvider } from '@modules/supabase/authenticated-supabase.provider';
import { createMockAuthenticatedUser } from './test-mocks';

type Answer = { data: unknown; error: unknown; count?: number };
type Call = [method: string, args: unknown[]];

/** Answers with this data. */
export const row = (data: unknown) => (): Answer => ({ data, error: null });

/** Answers with this Postgres or PostgREST error. */
export const pgError =
  (code: string, message: string = code) =>
  (): Answer => ({ data: null, error: { code, message } });

/**
 * One PostgREST query: every method returns the builder and records its call;
 * awaiting it answers `respond`, given the calls so far. It accepts any chain,
 * so a test must check the calls it relies on: a forgotten filter shows nowhere else.
 */
export function query(respond: (calls: Call[]) => Answer = row([])) {
  const calls: Call[] = [];
  const builder: unknown = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === 'then'
          ? (resolve: (value: Answer) => void) => {
              const answer = respond(calls);
              // As PostgREST does: a read that may find nothing needs `maybeSingle`.
              const refused =
                answer.data === null &&
                !answer.error &&
                calls.some(([name]) => name === 'single');
              resolve(refused ? pgError('PGRST116')() : answer);
            }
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

/**
 * A client answering the queries prepared for each table, in order. An RPC is
 * prepared under `rpc:<name>`, its arguments recorded as an `rpc` call.
 */
export function fakeSupabase(
  prepared: Record<string, ReturnType<typeof query>[]>,
  user: AuthenticatedUser = createMockAuthenticatedUser(),
) {
  const queues = new Map(
    Object.entries(prepared).map(([name, queries]) => [name, [...queries]]),
  );
  const next = (name: string) => {
    const nextQuery = queues.get(name)?.shift();
    if (!nextQuery) throw new Error(`Unexpected query on ${name}`);
    return nextQuery;
  };
  const client = {
    from: (table: string) => next(table).builder,
    rpc: (name: string, args: unknown) => {
      const rpc = next(`rpc:${name}`);
      rpc.calls.push(['rpc', [args]]);
      return rpc.builder;
    },
  } as unknown as AuthenticatedSupabaseClient;
  const provider = { client, user } as AuthenticatedSupabaseProvider;
  return { client, provider };
}
