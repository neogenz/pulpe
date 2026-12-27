# SQL Integration Tests

Plain `.sql` files that exercise PostgreSQL functions end-to-end against a real local Supabase instance. Each script wraps its setup in `BEGIN; ... ROLLBACK;` so DB state is unaffected; the two `*_concurrency.sql` suites run real parallel sessions, so they commit their rows and delete them at the end.

The first lines of a suite say what it covers. `lib/` holds what several suites include with `\ir`; the loop below does not run it.

These complement the Bun unit tests (which mock Supabase). The unit tests cover the TypeScript layer; these cover the SQL layer.

## Run

```bash
# from backend-nest/
export PGHOST=127.0.0.1 PGPORT=54322 PGUSER=postgres PGPASSWORD=postgres PGDATABASE=postgres

for f in supabase/tests/*.sql; do
  echo "▶ $f"
  psql -v ON_ERROR_STOP=1 -q -f "$f"
done
```

Each script prints a `NOTICE: ... ASSERTIONS PASSED` line on success, or raises an exception on failure. `ON_ERROR_STOP` is what turns that exception into a non-zero exit — without it `psql` prints the error and still exits `0`.

The same loop runs in CI, in the `backend-db` job of `.github/workflows/ci.yml`, against the ephemeral local instance. Both sides glob the directory, so a new suite is picked up by simply existing.

## Why SQL files (not Bun specs)

The tests need real Postgres semantics: `auth.uid()` resolution, JSONB operators, enum casts, transaction rollback. Mocking these in JS would just re-test the mock. Plain SQL against a live database is the simplest way to prove the function actually works.

## Authenticated SECURITY DEFINER allowlist

Only these five user-executable functions intentionally bypass RLS:

- `apply_savings_goal_plan_with_destinations`
- `create_savings_goal_withdrawal`
- `update_savings_goal_withdrawal`
- `delete_savings_goal_withdrawal` and `reconcile_savings_goal_target_date`, which
  only v0.67.0 calls: they go once it can no longer be put back in production

The plan and the withdrawals share the revoked
`lock_savings_goal_for_withdrawal` helper, which checks `auth.uid()` and the
expected revision under a goal row lock. The privilege
suite pins their empty `search_path`, authenticated ACL, helper isolation and
exact allowlist size.
