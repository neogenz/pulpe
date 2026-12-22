# Review: 2026_12_12_pul-402-suggestions

## Round 1

- Diff: `d8707afdf...685af3d07`
- Uncommitted changes: no
- Axes: code, functional, relevancy
- Verdict: changes-requested, because a Linear ticket created while our side gave up stays linked to nothing, so account deletion never deletes it nor warns about it (AC36)

### Criteria

- [x] AC1 message stored, 201 — `backend-nest/src/modules/suggestion/application/submit-suggestion.use-case.ts:73`, `submit-suggestion.use-case.spec.ts:52`, `suggestion.controller.spec.ts:124`
- [x] AC2 unauthenticated refused — `suggestion.controller.ts:34`, `suggestion.controller.spec.ts:149`
- [x] AC3 demo account refused, nothing stored, Linear not called — `submit-suggestion.use-case.ts:49`, `submit-suggestion.use-case.spec.ts:106`
- [x] AC4 message length in code points — `shared/schemas.ts:3112`, `shared/src/suggestion-schema.spec.ts:31`
- [x] AC5 bad category or unknown field refused — `shared/src/suggestion-schema.spec.ts:58`, `suggestion.controller.spec.ts:165`
- [x] AC6 5 per Zurich day, 6th gets 429 — `suggestion-rules.ts:35`, `submit-suggestion.use-case.spec.ts:122`
- [x] AC7 Linear issue input and identifier written back — `suggestion-rules.ts:71`, `submit-suggestion.use-case.spec.ts:59`, `http-linear-issue.adapter.spec.ts:49`; real call in the AC35 run of 2026-12-14
- [x] AC8 title per category — `suggestion-rules.ts:38`, `suggestion-rules.spec.ts:47`
- [x] AC9 Linear failure keeps the message and reports it — `submit-suggestion.use-case.ts:92`, `submit-suggestion.use-case.spec.ts:155`, `http-posthog-error-reporter.adapter.spec.ts:30`
- [x] AC10 no key, no Linear call — `http-linear-issue.adapter.ts:41`, `http-linear-issue.adapter.spec.ts:41`
- [x] AC11 RLS, insert grant per column without `linear_issue_id` — `20261215120000_user_suggestion_insert_columns.sql`, `supabase/tests/user_suggestion_rls.sql:20`
- [x] AC12 generated types only add `user_suggestion` — `backend-nest/src/types/database.types.ts`
- [x] AC13 web menu entry between settings and about — `main-layout.ts:436`, e2e `suggestion.spec.ts:6`
- [x] AC14 entry absent in demo mode — `main-layout.ts:451`, e2e `suggestion.spec.ts:30`, green in CI run 49622915159 (304 passed)
- [x] AC15 to AC19 web dialog rules, success, errors — `suggestion-dialog.spec.ts:90`, `:107`, `:128`, `:139`, `:192`
- [x] AC20 platform, version and screen without query — `suggestion-api.ts:22`, `main-layout.ts:945`
- [x] AC21 event carries the category only, dropped when diagnostics are off — `suggestion-dialog.spec.ts:139`, gate `posthog.ts:439` tested in `posthog.spec.ts:647`
- [x] AC22 iOS row in « Aide » — `AccountView.swift:210`, `AccountHelpOrderUITests.swift`
- [x] AC23 iOS sheet rules and send — `SuggestionSheet.swift:138`, `SuggestionViewModelTests.swift:8`, `SuggestionUITests.swift:5`
- [x] AC24 Android row in support — `settings/index.tsx:165`, `settings-support.spec.tsx:68`
- [x] AC25 Android body — `suggestion-sheet.tsx:43`, `suggestion-sheet.spec.tsx:144`
- [x] AC26 strings in fr, en, de, it on the three apps — the 4 web catalogs, `Localizable.xcstrings`, `android/src/core/i18n/catalogs/*.json`
- [x] AC27 wording — the catalogs; dialog and sheet strings asserted in `suggestion-dialog.spec.ts:93`, `SuggestionViewModelTests.swift:89`, `suggestion-sheet.spec.tsx:80`
- [x] AC29 privacy notice, Linear copy erased within 30 days, archive after a month — `privacy-policy.ts`, `privacy-policy.spec.ts:30`, `landing/app/(fr)/privacy/page.tsx:116`; PUL `autoArchivePeriod` is 1 month in Linear
- [x] AC30 no Linear key in the repo — `git grep lin_api_` empty, `backend-nest/.env.example:66`
- [x] AC31 feedback module untouched — empty diff on the feedback paths
- [x] AC32 existing support rows unchanged — `settings-support.spec.tsx:87`
- [x] AC33 migrations only on `user_suggestion` — `20261212120000_create_user_suggestion.sql`, `20261215120000_user_suggestion_insert_columns.sql`
- [x] AC34 checks green — PR CI on `7c0610649` (19 of 19, Maestro smoke included)
- [x] AC35 real Linear end to end — local run of 2026-12-14 (PUL-403, PUL-404, PUL-405 created in Triage, then trashed by account deletion)
- [ ] AC36 every Linear issue opened from the account deleted — issues whose identifier never reached `user_suggestion` are missed, see the first finding
- Unverified at runtime: AC28 « Nouveautés » entry — written at `/release`
- Unverified at runtime: iOS close button during a send — a tap mid-send on the simulator would show whether a failure is lost

### Assumptions

- A user scheduled for deletion cannot send between the id read and the delete — holds, checked at `backend-nest/src/common/guards/auth.guard.ts:140`
- Demo accounts are recognised by their email, not by `user_metadata` — holds, checked at `supabase-demo-credentials.adapter.ts:27`
- Linear input cannot reach the query text — holds, sent as `variables`, checked at `http-linear-issue.adapter.ts:51`
- Message length counts the same in Postgres, web, iOS and Android — holds, checked at `shared/schemas.ts:3114`, `suggestion-dialog.ts:160`
- No automatic retry of the POST on iOS or Android — holds, checked at `ios/Pulpe/Core/Network/APIClient.swift:372`, `android/src/core/api/api-client.ts:170`
- The web entry never goes live before the backend route — holds, migrations, Railway and Vercel ship in one release, checked at `.github/workflows/production.yml:106`
- `issueDelete` accepts the short identifier such as `PUL-403` — holds, the AC35 run trashed PUL-403 to PUL-405
- Linear accepts a caller-chosen issue id — holds, `IssueCreateInput.id` is « The identifier in UUID v4 format » in the live schema, and `user_suggestion.id` is `gen_random_uuid()`

### Findings

- `backend-nest/src/modules/suggestion/infrastructure/linear/http-linear-issue.adapter.ts:54` : when the 5 s timeout fires after Linear created the issue, or Linear answers 200 with `errors` next to a created issue, or `setLinearIssueId` fails, the row keeps `linear_issue_id = null`; account deletion reads only non-null ids and returns without a warning, so the issue with the user's email and message outlives the account, proof `supabase-account-deletion.repository.ts:62` and `cleanup-expired-deletions.use-case.ts:145` → at deletion, when `LINEAR_API_KEY` is set and the user has rows with a null `linear_issue_id`, log the critical warning with those message ids (the issue description carries `Message : <id>`, `suggestion-rules.ts:67`) — 🟡 major
- `frontend/projects/webapp/src/app/layout/suggestion-dialog.ts:185` : the 10 per hour throttle 429 shows « Tu as déjà envoyé 5 messages aujourd'hui », proof `suggestion.controller.ts:49` answers 429 without the daily-limit code → show `suggestion.limit` only for `ERR_SUGGESTION_DAILY_LIMIT`, `apiError.rateLimited` for any other 429 — 🟢 minor
- `ios/Pulpe/Features/Account/SuggestionSheet.swift:176` : the throttle 429 (`HTTP_429`) becomes `.serverError` and asks to retry a request refused for up to an hour, proof `backend-nest/src/common/filters/global-exception.filter.ts:251` and `ios/Pulpe/Core/Network/APIError.swift:231` → add `"HTTP_429": .rateLimited` to `codeMapping` — 🟢 minor
- `frontend/projects/webapp/src/app/layout/suggestion-dialog.ts:160` : typing or pasting in the middle of a 2000 code point message cuts the end of the existing text and moves the caret to the end, proof the slice keeps the head → refuse the insertion by restoring `this.message()` and the caret — 🟢 minor
- `shared/schemas.ts:3114` : a message containing `\u0000` passes the schema, Postgres refuses it in `text`, the user gets a 500 instead of a 400, proof `supabase-suggestion.repository.ts:20` → refine out NUL — 🟢 minor
- `backend-nest/src/modules/suggestion/infrastructure/persistence/supabase-suggestion.repository.ts:48` : the daily count filters (`user_id`, `created_at`) have no test, the specs run on the in-memory fake, so dropping `.eq('user_id')` would make the limit global and keep every test green, proof `suggestion-test-fakes.ts` → one repository spec on a mocked client asserting both filters — 🟢 minor
- `ios/Pulpe/Features/Account/SuggestionSheet.swift:139` : the double-send guard has no test on iOS nor on Android (`suggestion-sheet.tsx:41`), proof removing it keeps every test green → one test that sends twice while the first is pending and expects one submission — 🟢 minor
- `frontend/projects/webapp/src/app/layout/suggestion-dialog.spec.ts:183` : `diagnosticSharingEnabled.set(false)` changes nothing in the code under test, proof the mocked `captureEvent` never reads it → drop the line or name the test after the POST only — 🟢 minor
- `android/src/features/suggestion/components/suggestion-sheet.tsx:22` : `CATEGORIES` repeats `suggestionCategorySchema.options`, proof `shared/schemas.ts:3107` → map over the shared options — 🟢 minor

### Limits

- The 10 per hour throttle is held in memory per instance — one replica today (`railway.json` `numReplicas: 1`); more replicas would multiply the burst
- `issueDelete` on an issue already trashed by hand may come back as a failure and raise a false critical warning — one real call on a trashed test issue would settle it
- Markdown image links in a message render in Linear — a test issue would show whether Linear fetches remote images
- A flag or ZWJ emoji can be cut mid-sequence at the 2000 cap on the three apps — the backend contract accepts it
