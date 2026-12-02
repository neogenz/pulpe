# Assert: PUL-391 : ne pas compter l'argent séparé dans une comparaison

## Round 1

- Head: `731165479`
- Uncommitted changes: yes
- Verdict: FAIL

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm quality` | 0 | |
| `pnpm test` | 0 | |
| `pnpm --filter pulpe-frontend build` | 0 | |
| `pnpm test:lexicon` | 0 | |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` | 65 | `Test "CA44: the gap noted by the reconciliation is sent with an explicit null account" recorded an issue at AccountLinkTests.swift:229:9: Expectation failed: body["accountId"] is NSNull` (2899 tests in 329 suites, 1 issue) |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,name=iPhone 17' API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test` | 1 | `a beforeEach/afterEach hook timed out for this test.` (2447 pass, 3 fail: budget-line-spread, atomic-tagged-entity-updates, tag-history) |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test src/modules/budget-line/budget-line-spread.integration.spec.ts src/modules/tag/atomic-tagged-entity-updates.integration.spec.ts src/modules/tag/tag-history.integration.spec.ts` | 1 | `a beforeEach/afterEach hook timed out for this test.` (7 pass, 1 fail: tag-history) |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test src/modules/tag/tag-history.integration.spec.ts` | 0 | |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/<file>.sql` (each of the 36 files) | 0 | |
| `node --test .github/scripts/migration-contract.test.cjs` | 0 | |
| `node .github/scripts/check-migration-contract.cjs 6f6678a04 HEAD` | 0 | |
| `node .github/scripts/check-migration-contract.cjs $(git merge-base HEAD origin/main) HEAD` | 0 | |
