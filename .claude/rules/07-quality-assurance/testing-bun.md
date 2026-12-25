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
| The real database (`*.integration.spec.ts`) | `describeWithDatabase()` of `integration-harness.ts`: `db.user()` creates a signed-in user, deleted with its rows afterwards; `ok()` throws the error of a refused seed |
| The whole API on that database | `startLocalApp(db.env)` of `local-app.ts` |
| Amounts it can read | `fakeEncryption()`: 42 is stored as `enc:42`. The specs of the encryption itself keep the real one |
| A logger, a signed-in user, a currency service | the `createMock*` of `test-mocks.ts` |
| A class with private members | `doubleOf<TheClass>({ ...members })` |

How to run the database specs: `aidd_docs/memory/testing.md`.
