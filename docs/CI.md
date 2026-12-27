# Continuous Integration

`.github/workflows/ci.yml` is the executable source of truth. It runs once for pull
requests targeting `main`, with one active run per ref. There is no push trigger: the
staging proof and the release path reuse that immutable evidence instead of rebuilding
the same tree.

The token is read-only (`contents: read` is the only workflow permission), Node comes
from `.nvmrc`, the Bun version from the root `package.json` and the Supabase CLI
version from `backend-nest/package.json`. E2E failures are diagnosed through the
native Playwright reporters — GitHub annotations, JUnit and blob — plus the report
and test-results artifacts uploaded on every outcome; no job writes checks or PR
comments.

## Required jobs

```mermaid
flowchart LR
    Classify[Classify] --> Automation[Automation gates]
    Classify --> Workspace[Workspace]
    Classify --> BackendDB[Backend & Database]
    Classify --> IOS[iOS tests]
    Workspace --> E2E[E2E]
    Classify --> Success[CI Success]
    Automation --> Success
    Workspace --> Success
    BackendDB --> Success
    E2E --> Success
    IOS --> Success
    Actionlint[actionlint] --> Success
    Migration[Migration contract] --> Success
```

### Routing

`classify` decides which units a PR must prove, from the ordered prefix table
in `.github/scripts/classify-ci-changes.mjs`. Any error or unknown surface
degrades to a full run with its reason, and `✅ CI Success` accepts a skipped
unit only when the decision explicitly declares it not required — the decision
is printed in the log of the classify job. `on.pull_request` keeps no
`paths` filter, so the required check exists (and can never hang Pending) on
every PR.

| Change surface                                                                                               | Units that run                           |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| `.github/**` (static automation)                                                                             | Automation gates                         |
| `aidd_docs/**` (plans, reviews, project memory)                                                              | Automation gates                         |
| `.github/actions/**`, `.github/scripts/start-supabase.sh` (executed inside runtime jobs)                     | Full run (all units)                     |
| `.github/scripts/run-xcode-tests.sh` (only the iOS job runs it)                                              | Automation gates, iOS tests              |
| `ios/**`                                                                                                     | Automation gates, iOS tests              |
| `frontend/**`                                                                                                | Workspace (affected), E2E                |
| `backend-nest/**`                                                                                            | Workspace (affected), Backend & Database |
| `landing/data/releases.json` (the backend serves it to the phone apps)                                       | Full run (all units)                     |
| `landing/**`, `android/**`                                                                                   | Workspace (affected)                     |
| `shared/**`, `ios/Pulpe/Domain/Formulas/**`, `android/app.json`, release branches, self-edits, anything else | Full run (all units)                     |

`classify`, `actionlint` and `migration-contract` run on every PR. Self-edits
are `ci.yml`, the classifier and its test, and the CI security test. When the
decision is routed, the workspace runs `build` and unit tests with
`turbo --affected` against the PR base; full runs execute everything.

- `workspace` is the single Node unit: one checkout, one frozen pnpm install,
  then build, unit tests, the root quality gate (types, lint and format of every
  package, repository security and vocabulary tests), `deps:check` (the frontend and
  Android circularity graphs) and the critical audit as
  separate steps sharing the local Turbo cache. There is no separate install prewarm job:
  every job that needs the packages installs them through
  `.github/actions/setup-workspace`, and the jobs that import `pulpe-shared` build it
  themselves.
- `backend-db` is the single database runner, parallel to `workspace`: it
  starts local Supabase exactly once, runs every SQL suite with
  `ON_ERROR_STOP`, verifies the committed TypeScript types, then runs the Bun
  integration and E2E specs against the same stack — no Supabase state
  artifact crosses runners. Stack images resolve from the GHCR mirror
  (`SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io`, exported by the
  setup-supabase-cli action) so Public ECR throttling stays off the critical
  path. `postgres-meta` only serves type generation, so both it and the types
  check run only when the PR touches the DB contract (migrations,
  `supabase/config.toml`, `database.types.ts`) — detection fails closed to
  checking. Types are generated into a temporary file and compared to the
  committed `database.types.ts`: a drift fails the job with a readable diff
  and the tracked file is never rewritten.
- `test-e2e` runs the two mocked Playwright projects (`Critical User Journeys`,
  `Feature Tests`) explicitly in one runner — Playwright parallelizes internally
  with a single checkout, pnpm install, Chromium and Angular `webServer`. One
  artifact set (report, JUnit, traces, screenshots, videos) is uploaded on
  every outcome.
- `automation` runs the root gate that lives outside the packages
  (`pnpm quality:automation`: automation formatting plus the CI, release,
  routing, and lexicon invariant tests) when the workspace does not run — the
  workspace quality gate is a strict superset of it.
- `actionlint` validates workflow syntax and shell fragments; every actionlint
  finding and ShellCheck warning is blocking.
- `test-ios` uses one macOS runner and one generated Xcode project. It first runs
  `xcodebuild test -scheme PulpeLocal` to compile the app and widget and execute
  the Swift tests, then reuses the simulator and DerivedData for two targeted UI tests,
  `BudgetOpensFromListUITests` and `ReconcileResumeAfterLockUITests`. Either proof
  failing or stopping before its last test fails the same job; there is no second iOS runner.
- `migration-contract` validates new migration metadata, additive SQL and immutable history.
- `ci-success` is the single protected status and fails unless every required
  job succeeded — a unit may be skipped only when the routing decision
  declares it not required. It also fails when `main` moved while the PR was
  tested (`main advanced from tested base …`): no code is at fault, merging
  `main` into the PR branch and pushing reruns CI on the current base.

There is no performance-test job: the former job selected a deleted test file, so Bun ran
zero tests while reporting success.

## Release automation

PR CI stays read-only and emits the tested-tree evidence used by staging. Native auto-merge lands two kinds of PR once `✅ CI Success` is green: the approved release PR, and the Expo patch PR that the daily `expo-drift.yml` opens when the SDK versions drift. Never enable it on a PR that changes the release infrastructure. The `main` push of a release PR sequences staging, production, GitHub publication and optional iOS submission with reusable workflows and `needs`. See [DEPLOYMENT.md](./DEPLOYMENT.md#release-process) for the canonical setup and stop-on-failure contract.

## Quality boundary

```bash
pnpm quality
```

This runs package quality tasks through Turbo, checks automation formatting, and executes every
test of `.github/scripts`. Angular templates are compiled by the `Build all projects` step of the
`workspace` job; `tsc` alone does not validate them.

Before an ordinary commit, Lefthook runs the quality tasks of the changed packages and their
dependents, plus the public-surface and lexicon tests; a commit that touches `.github/` also
runs `pnpm quality:automation`, and one that touches Swift files runs `swiftlint --strict` on them.
It skips merges and rebases. CI always runs the complete gate.

## Local equivalents

```bash
pnpm build
pnpm test
pnpm test:e2e
pnpm quality

cd backend-nest
bun run test:integration
```

Run Supabase commands from `backend-nest/`.
