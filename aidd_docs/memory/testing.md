# Testing

## Strategy

- Co-located unit tests cover pure logic/components; backend integration tests use local Supabase; Playwright and XCUITest cover user flows.

## Tools

- Vitest for Angular/shared, Bun Test for backend, `tsx --test` for landing, Swift Testing for iOS units, Playwright/XCUITest for web/iOS UI and Maestro for Android E2E.

## Conventions

- Frontend/shared use `*.spec.ts`; backend uses `*.spec.ts`, with `*.integration.spec.ts`/`*.e2e.spec.ts` for integration; landing uses `*.test.*`.
- iOS tests live in `PulpeTests` and `PulpeUITests`.
- Assert that something is absent at the moment it would otherwise show, never after a step that removes it anyway: such an assertion stays green whatever the code does. See each new test fail once before trusting it.
- A Playwright run asserting a non-French UI must pin the `pulpe-settings-language` snapshot; mock `GET /users/settings.locale` only when the scenario tests server-preference precedence. An absent server locale is intentional and must remain `undefined`: `UserSettingsStore` then preserves the startup resolution (snapshot, CTA, browser, French) instead of manufacturing and persisting a French preference.
- Browser fixtures that use `__E2E_AUTH_BYPASS__` must serve an Angular development build: `isE2EMode()` deliberately rejects the bypass outside dev mode. Production-build browser QA is limited to flows that do not need this fixture auth.
- Backend-free iOS visual QA should reuse the `UITEST_CONTEXTUAL_CREATION_HOME` harness through `PulpeUITests`; its launch environment already covers large text, color schemes, fresh-signup, chart, skeleton, and hidden-amount states.
- Keep tracked AIDD QA reports textual. Put screenshots and videos under the task's `evidence/` directory, which is intentionally ignored; `test:public-surface` rejects binary files tracked in `aidd_docs/tasks/`.

## Run

- `pnpm test`; `pnpm test:e2e`; `cd backend-nest && bun run test:integration`; package-scoped commands are in `CLAUDE.md`.
- Run backend integration specs through `bun run test:integration`: it sets `RUN_INTEGRATION_TESTS=true`, so a spec fails when the local stack does not answer. A plain `bun test` or `pnpm test` always skips those specs, which write to the database, and stays green. If the global Supabase CLI fails with « Expected 3 parts in JWT », it does not match the local stack's key format; run from `backend-nest/` with `SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase` to use the project's CLI.
- In a fresh worktree, install with scripts. After `pnpm install --ignore-scripts`, `pnpm quality` fails on `backend-nest#lint` with « Bun's postinstall script was not run »; `node node_modules/bun/install.js` repairs it.
- Android Maestro smoke runs the PR's app against the Preview backend, which serves `main`. A PR that adds a field to an API request stays red there until the backend side is merged and deployed; the check is not part of `✅ CI Success`.
- On the Android emulator, a blank `adb exec-out screencap` comes from host GPU mode; restart the emulator with `-gpu swiftshader_indirect`.
- Root pnpm commands do not include iOS; generate the Xcode project and run `xcodebuild test -scheme PulpeTests` separately. A wrong `-scheme` prints its error and still exits 0, so only `** TEST SUCCEEDED **` in the log proves the suite ran.
