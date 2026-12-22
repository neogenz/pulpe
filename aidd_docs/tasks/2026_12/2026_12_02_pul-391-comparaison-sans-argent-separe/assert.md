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

## Round 2

- Head: `59e9770b6`
- Uncommitted changes: no
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm quality` | 0 | |
| `pnpm test` (global Supabase CLI 3.0.0 first in `PATH`) | 1 | `Failed to create test user: invalid JWT: unable to parse or verify signature, token is malformed` (67 backend integration specs: `supabase status` fails with CLI 3.0.0, the specs fall back to the placeholder keys of `src/test/setup.ts`; environment, not the change) |
| `pnpm test` (pinned CLI 2.113.0 first in `PATH`) | 0 | |
| `pnpm --filter pulpe-frontend build` | 0 | |
| `pnpm test:lexicon` | 0 | |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` | 0 | (2905 tests in 330 suites, 9 skipped by `CODE_SIGNING_ALLOWED=NO`) |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,id=<iPhone 17>' API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test src/modules/asset/comparison-without-separated.integration.spec.ts` | 0 | |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/separated_account.sql` | 0 | |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/default_account_backfill.sql` | 0 | |
| `node --test .github/scripts/migration-contract.test.cjs` | 0 | |
| `node .github/scripts/check-migration-contract.cjs 6f6678a04 HEAD` | 0 | |

Replayed by hand against the local Supabase and the API of this head (web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator):

- Web: CA2, CA3, CA4, CA5, CA6, CA7, CA8 (« Carreleur » pointed: Chantier Dupont 17 000, « Pour ton budget » 5 000, no gap), CA9 (no asset write on « Terminer », toast « Comparaison faite, mais je n'ai pas pu retenir tes comptes. » when the follow write fails), CA10 with a default account (gap on Compte pro, −60) and without one (gap without account, Compte pro stays 5 000).
- Web, re-read: `GET /assets` forced to 500 after pointing « Peintre » shows « Je n'ai pas pu mettre à jour la valeur des comptes choisis. » with « Noter l'écart » disabled; « Réessayer » clears it and enables « Oui, noter une dépense de 100.00 CHF ». A pointing with no account chosen sends no re-read from the dialog; one `GET /assets` remains, sent by the dashboard's net-worth resource (`injectNetWorthResource`, there before the story) when the asset cache is invalidated.
- iOS: CA2, CA3, CA4, CA6, CA7, CA8 (pointing re-reads `GET /assets`, Chantier Dupont −13 000, no gap), CA9 (no request on « Terminer »), « Voir les autres raisons » › « Noter un revenu de 100.00 CHF » with Chantier Dupont chosen writes the income on Compte pro (4 850 → 4 950).
- Not replayed: Android, CA11 by hand (pgTAP and integration spec only), the iOS re-read failure (unit tests only).

## Round 4

- Head: `2c9c67a29`
- Uncommitted changes: no
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm quality` | 0 | |
| `pnpm test` (pinned CLI 2.113.0 first in `PATH`) | 0 | (shared 1045, backend 2435 pass 0 fail, frontend 3904, android 1697) |
| `pnpm --filter pulpe-frontend build` | 0 | |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` | 65 | `Failed to install or launch the test runner. (Underlying Error: ... (Mach error -308 - (ipc/mig) server died))` (no test ran, load average ~170; environment) |
| same `xcodebuild test`, rerun | 0 | (2909 tests in 330 suites, 9 skipped by `CODE_SIGNING_ALLOWED=NO`) |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,id=<iPhone 17>' API_BASE_URL=http://127.0.0.1:3104/api/v1` | 0 | |

Replayed by hand against the local Supabase and the API of this head on `3102`, behind a proxy on `3104` that can answer 500 to `GET /api/v1/assets` (web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator):

- iOS, CA8: 22 000 typed, Chantier Dupont chosen: « À la banque » 22 000, « Dont Chantier Dupont » −20 000, « Pour ton budget » 2 000, gap −3 000, « Carreleur » proposed. Pointed: one `GET /assets`, Chantier Dupont −17 000, « Pour ton budget » 5 000, « Pareil des deux côtés ».
- iOS, choose re-read: comparison open with nothing chosen, Chantier Dupont set to 18 000 through the API; « Choisir » still lists 20 000, closing it sends one `GET /assets`, and step 2 shows « Dont Chantier Dupont » −18 000, « Pour ton budget » 5 000, no gap.
- iOS, failed re-read: 21 940 typed, Chantier Dupont chosen, `GET /assets` blocked, « Carreleur » pointed: « Je n'ai pas pu mettre à jour la valeur des comptes choisis. » with « Réessayer », the deduction stays −20 000 and « Oui, noter une dépense de 3’060.00 CHF » is disabled (a tap sends nothing). Unblocked, « Réessayer »: one `GET /assets`, −17 000, « Pour ton budget » 4 940, « Oui, noter une dépense de 60.00 CHF » enabled; tapped, it writes « Écart avec mes comptes » 60 on Compte pro (5 000 → 4 940).
- Web, CA8: same numbers as iOS before and after pointing « Carreleur » (Chantier Dupont 17 000 in « Mon patrimoine »).
- Web, CA10 with a default account: 24 940 typed, Chantier Dupont chosen, gap −60; « Oui, noter une dépense de 60.00 CHF » writes the gap on Compte pro (4 940), « Disponible à dépenser » 5 000 → 4 940.
- Web, choose re-read: each « Choisir » close sends one `GET /assets`. With it failing, the API client's existing transient retry makes it three requests (400 ms, 1.2 s apart).
- Web, failure message: it sits at the top of step 2, before « Étape 2 sur 2 » and the compare step (DOM order and 120 px vs 176 px), with « Oui, noter une dépense de 60.00 CHF » disabled; unblocked, « Réessayer » clears it and enables the button.
- Not replayed: Android, un-choosing then choosing again with a failing read (unit tests on all three apps), « Noter l'écart » waiting while a read is out (unit tests only).
