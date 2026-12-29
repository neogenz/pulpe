---
description: "Backend test patterns with Bun and the helpers of src/test/"
paths:
  - "backend-nest/src/**/*.spec.ts"
---

# Backend tests

`bun:test`, spec files next to the code they test, titles in **English**. The set-up lives in
`backend-nest/src/test/`: use the helper below instead of a copy in the spec.

| The spec needs | Use |
|----------------|-----|
| A use case or a service | A `build()` in the spec that calls `new` with typed doubles (`repo as unknown as TheRepository`, never `as never`, which hides a wrong argument order). ESLint refuses a Nest module there; `app.module.spec.ts` proves the wiring |
| Entities and database rows | `builders.ts`: `aBudgetLine({ amount: 300 })`, `aBudgetLineRow()`. Pass every field that the assertions read |
| A repository | `fakeSupabase({ budget_line: [query(row(data))] })` of `fake-postgrest.ts`. It accepts any chain, so assert the calls (`argsOf('eq')`): nothing else shows a forgotten filter |
| A controller over HTTP | `httpApp()` of `http-app.ts`: the pipe, the error filter and a signed-in user |
| The real database (`*.integration.spec.ts`) | `describeWithDatabase()` of `integration-harness.ts`: `db.user()` creates a signed-in user, deleted with its rows afterwards; `db.insert('budget_line', rows)` seeds as the service role and throws when a row is refused; `ok()` does the same for any other query. Leave out a value that equals the column default, unless the test is about it. Without `RUN_INTEGRATION_TESTS=true` the spec is skipped and the run stays green |
| The figures of a month in that database | `budgetSide(budgets, budgetId)` of `budget-side.ts`: « Disponible », checked balance, rollover, separated accounts. `storedEndingBalance(db, budgetId)` reads the balance a recalculation wrote, still encrypted |
| The whole API on that database | `startLocalApp(db.env)` of `local-app.ts` |
| Amounts it can read | `fakeEncryption()`: 42 is stored as `enc:42`. `writeKeyEncryption()` also fails the test when an amount is encrypted with the key of `getDekFor`, the read one. The specs of the encryption itself keep the real one |
| A logger, a signed-in user, a configuration, a currency service | the `createMock*` of `test-mocks.ts` |
| A class with private members | `doubleOf<TheClass>({ ...members })` |

- A refusal test names the reason: the `'ERR_...'` code the apps read, and the `details` when several
  refusals share a code. `toThrow()` alone passes on any other error. One `it.each` table per rule.
- An original error is checked by its message, `cause: { message: 'decrypt failed' }`: given a plain
  `Error`, Bun's `toMatchObject` accepts any other object in its place.
- A few fakes stay by hand because they hold a state: the auth admin of the user repository, the
  paging of `budget-list-reads.spec.ts` and of the rekey, the write order of the demo repository.

How to run the database specs: `backend-nest/CLAUDE.md` for the commands, `aidd_docs/memory/testing.md` when the stack
does not answer.
