---
status: pending
---

# Instruction: Contrat partagé, table `user_suggestion` et route `POST /suggestions`

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
├── shared/
│   ├── index.ts                                     ✏️ export suggestion schemas and types
│   ├── schemas.ts                                   ✏️ suggestionCreateSchema, suggestionCategorySchema
│   └── src/
│       ├── error-codes.ts                           ✏️ SUGGESTION_* codes
│       ├── feature-flags.ts                         ✏️ ANALYTICS_EVENTS.SUGGESTION_SENT + JSDoc
│       └── suggestion-schema.spec.ts                ✅ AC4, AC5
├── backend-nest/
│   ├── .env.example                                 ✏️ commented empty LINEAR_API_KEY=
│   ├── src/
│   │   ├── app.module.ts                            ✏️ register SuggestionModule
│   │   ├── config/environment.ts                    ✏️ LINEAR_API_KEY optional (+ POSTHOG_PROJECT_TOKEN, decision D1)
│   │   ├── common/constants/error-definitions.ts    ✏️ SUGGESTION_DEMO_FORBIDDEN 403, SUGGESTION_DAILY_LIMIT 429, SUGGESTION_SUBMIT_FAILED 500
│   │   ├── types/database.types.ts                  ✏️ regenerated (generate-types:local + format)
│   │   └── modules/suggestion/
│   │       ├── suggestion.module.ts                 ✅
│   │       ├── domain/
│   │       │   ├── suggestion-rules.ts              ✅ isDemoEmail, startOfZurichDay, issueTitle, issueDescription, LINEAR_* constants
│   │       │   ├── suggestion-rules.spec.ts         ✅ AC8, AC6 (day boundary), description order
│   │       │   └── ports/
│   │       │       ├── suggestion-repository.port.ts ✅ insert, countSince, setLinearIssueId
│   │       │       ├── linear-issue.port.ts          ✅ createIssue → identifier | null when disabled
│   │       │       └── error-reporter.port.ts        ✅ captureException
│   │       ├── application/
│   │       │   ├── submit-suggestion.use-case.ts    ✅
│   │       │   └── submit-suggestion.use-case.spec.ts ✅ AC1, AC3, AC6, AC7, AC9, AC10
│   │       └── infrastructure/
│   │           ├── http/suggestion.controller.ts    ✅ POST /api/v1/suggestions, 201
│   │           ├── http/suggestion.controller.spec.ts ✅ AC1, AC2, AC4, AC5
│   │           ├── http/dto/suggestion-swagger.dto.ts ✅
│   │           ├── persistence/supabase-suggestion.repository.ts ✅ insert as user, count + update as service role
│   │           ├── linear/http-linear-issue.adapter.ts ✅ fetch api.linear.app/graphql, 5 s timeout
│   │           ├── linear/http-linear-issue.adapter.spec.ts ✅
│   │           └── error-reporting/<adapter per decision D1>.ts ✅
│   └── supabase/
│       ├── migrations/<ts>_create_user_suggestion.sql ✅ contract, safe-after v0.67.0
│       └── tests/
│           ├── user_suggestion_rls.sql              ✅ AC11
│           └── README.md                            ✏️ row for the new suite
└── ios/
    ├── Pulpe/Core/Analytics/AnalyticsEvent.swift    ✏️ suggestionSent mirror (rule posthog-events)
    └── PulpeTests/Core/Analytics/AnalyticsServiceTests.swift ✏️ "suggestion_sent" in the expected names
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `pnpm build:shared`; in-memory repository, fake Linear port, fake error reporter, injected clock | ready | system |
| Happy path | valid body from a logged-in account | 201, one row (user id, category or null, trimmed message, platform, version, screen, `linear_issue_id` null), then `issueCreate` once with team, Triage, label, title, description, identifier written | api |
| Edge case  | no bearer token | 401, no row | api |
| Edge case  | email `demo-<uuid>@pulpe.app` | 403, no row, Linear not called | api |
| Edge case  | message `"   "`, 2001 code points, unknown category, unknown field | 400 | api |
| Edge case  | 2000 code points with emoji | 201 | api |
| Edge case  | 6th message the same Zurich day; 23:59 then 00:01 Zurich | 429 and no row; two different days | api |
| Edge case  | Linear error or timeout | 201, row kept with `linear_issue_id` null, error logged once and `captureException` once | api |
| Edge case  | no `LINEAR_API_KEY` | 201, row, Linear not called, nothing captured, app boots | api |
| Edge case  | authenticated client SELECT / UPDATE / DELETE, even own row; foreign insert; anon | denied | system |
| Teardown   | SQL suite in `BEGIN … ROLLBACK` | local DB unchanged | system |

## Tasks to do

### `1)` Shared contract

> One Zod schema all clients and the backend validate against.

1. `suggestionCategorySchema = z.enum(['idea','problem','question'])`.
2. `suggestionCreateSchema = z.strictObject({ category: optional, message: trim, 1..2000 code points via Array.from, platform: enum web|ios|android, appVersion: trim 1..32, screen: trim 1..200 })`.
3. Add `SUGGESTION_SENT: 'suggestion_sent'` with JSDoc (property `category`, absent when none; never the text), mirror it in `AnalyticsEvent.swift` and in the name list of `AnalyticsServiceTests`.
4. Error codes `SUGGESTION_DEMO_FORBIDDEN`, `SUGGESTION_DAILY_LIMIT`, `SUGGESTION_SUBMIT_FAILED`.
5. Export schemas and types from `shared/index.ts`.

### `2)` Migration `user_suggestion`

> Write-only table for clients, like `user_feedback`.

1. Columns: `id uuid pk`, `user_id` FK `auth.users` on delete cascade, `category` (check in idea/problem/question or null), `message` (`char_length` 1..2000), `platform` (web/ios/android), `app_version` (1..32), `screen` (1..200), `linear_issue_id text null`, `created_at timestamptz default now()`; index `(user_id, created_at desc)`.
2. RLS on, `REVOKE ALL` from anon/authenticated, `GRANT INSERT` to authenticated, policy insert `auth.uid() = user_id`. No SELECT grant: the backend counts and writes the ticket number with the service role.
3. Header `pulpe:migration-phase contract` + `pulpe:safe-after v0.67.0`, like `user_feedback`: expand forbids `REVOKE`, and Supabase grants every new public table to `anon` and `authenticated` by default.
4. Migration header comment gives the query that finds messages without ticket: `select id, created_at from public.user_suggestion where linear_issue_id is null order by created_at;` (run from the Supabase SQL editor).
5. `user_suggestion_rls.sql` + README row; apply locally, `bun run generate-types:local`, `bun run format`.

### `3)` Domain rules

> Pure functions for section 7 of the ticket.

1. `isDemoEmail`: `^demo-[0-9a-f-]{36}@pulpe\.app$`.
2. `startOfZurichDay(now)` with `@date-fns/tz` (already a dependency).
3. `issueTitle(message)`: first non-empty line, spaces collapsed, cut at the last space before 60 + `…`, hard cut at 60 without space.
4. `issueDescription(...)`: exact order of section 7, label names, message id.
5. Constants: team PUL `0555f61b-9e68-4d5b-bc75-11b5b8a7c3d0`, Triage `b13e9a95-abec-421d-967d-30bb5d7bc04b`, labels « Une idée » `b34fc073-37c2-4602-b2f3-671816831b60`, « Un problème » `9d52ff4a-6bd2-4c77-b9da-0332c12973fb`, « Une question » `d43e8f07-3603-4c22-a4ce-d476c8a065f1`, « Non classé » `d3e1ca84-a992-424a-a51b-7ce4a19d5444`.

### `4)` Use case, ports, adapters, controller

> 403 → 429 → insert → Linear (best effort) → ticket number.

1. Use case: demo → `SUGGESTION_DEMO_FORBIDDEN`; `countSince(userId, startOfZurichDay(clock()))` ≥ 5 → `SUGGESTION_DAILY_LIMIT`; id from `randomUUID()`; insert; if Linear enabled, `createIssue` then `setLinearIssueId`; any Linear failure → error log + `captureException`, still 201.
2. Clock injected through a provider token (default `() => new Date()`).
3. `HttpLinearIssueAdapter`: disabled (returns `null`, no HTTP) without `LINEAR_API_KEY`; `Authorization: <key>` without `Bearer`; mutation `issueCreate(input: {teamId, stateId, labelIds, title, description}) { success issue { identifier } }`; throws on non-2xx, GraphQL `errors`, `success: false`, timeout.
4. Error reporter adapter per decision D1.
5. Controller `POST /suggestions`, `AuthGuard`, `@SkipClientKey()`, `HttpCode 201`, Swagger DTO; register module.
6. `LINEAR_API_KEY` optional in `environment.ts`; `.env.example` commented empty line; `.env.ci` untouched.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `cd shared && pnpm test`: AC4 (empty, spaces, 2000/2001 code points, emoji = 1), AC5 (bad category, unknown field) |
| 2 | `psql -v ON_ERROR_STOP=1 -f supabase/tests/user_suggestion_rls.sql` prints PASSED (AC11); `pnpm test:migration-contract` green; `database.types.ts` diff only adds `user_suggestion`, `pnpm type-check` green (AC12) |
| 3 | `bun test suggestion-rules.spec.ts`: AC8 three cases, Zurich 23:59 / 00:01 on two days, description lines equal section 7 |
| 4 | `bun test src/modules/suggestion`: AC1, AC2, AC3, AC6, AC7 (strict equality on the `issueCreate` input), AC9, AC10; `cd backend-nest && bun run test:ci` and `bun run quality` green; each new rule removed once makes its test fail |
