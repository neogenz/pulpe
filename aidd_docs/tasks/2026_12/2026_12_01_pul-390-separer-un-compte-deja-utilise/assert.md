# Assert: PUL-390 : séparer un compte déjà utilisé dans le budget

## Round 1

- Head: `6ff9b2db8`
- Uncommitted changes: no
- Verdict: FAIL

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm quality` | 0 |  |
| `pnpm test` | 1 | `pulpe-android:test: FAIL src/features/savings-goals/goal-draft.spec.ts` at `goal-draft.spec.ts:277:42` (1 failed, 1672 passed) |
| `pnpm --filter pulpe-frontend build` | 0 |  |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -resultBundlePath <scratchpad>/v390/ios-test.xcresult CODE_SIGNING_ALLOWED=NO` | 0 |  |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test src/modules/asset/account-side-change.integration.spec.ts` | 0 |  |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test src/modules/budget/separated-accounts.integration.spec.ts src/modules/budget/separated-accounts-effects.integration.spec.ts` | 0 |  |
| `npx jest src/features/savings-goals/goal-draft.spec.ts` (android, before 01:00 CET) | 1 | `goal-draft.spec.ts:277:42` `expect(accepts(shift(earliest, -1))).toBe(false)` |
| `TZ=UTC npx jest src/features/savings-goals/goal-draft.spec.ts` (android, 00:36 CET) | 0 |  |

## Round 2

- Head: `96a6a3c0b`
- Uncommitted changes: no
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm test` | 0 |  |
| `pnpm quality` | 0 |  |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd -resultBundlePath <scratchpad>/v390/r2-ios-test.xcresult CODE_SIGNING_ALLOWED=NO` | 0 |  |
| `xcodebuild test -scheme PulpeUITests -destination 'platform=iOS Simulator,name=Pulpe Tests' -only-testing:PulpeUITests/NetWorthAccountsAccessibilityUITests/testDeletingAnAccountAsksForConfirmation -derivedDataPath <scratchpad>/ios-ui-dd -resultBundlePath <scratchpad>/v390/r2-ios-ui.xcresult CODE_SIGNING_ALLOWED=NO` | 0 |  |
