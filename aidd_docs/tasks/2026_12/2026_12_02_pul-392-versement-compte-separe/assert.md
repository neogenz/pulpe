# Assert: PUL-392 : noter un versement sur un compte séparé ou un revenu tiré de ce compte

## Round 1

- Head: `17300bff4`
- Uncommitted changes: no (this file only)
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `pnpm quality` (pinned Supabase CLI 2.113.0 first in `PATH`) | 0 | |
| `pnpm test` | 0 | (shared 1065, backend 2467 pass 0 fail, frontend 3920, android 1735) |
| `pnpm --filter pulpe-frontend build` | 0 | |
| `pnpm test:lexicon` | 0 | (12 pass) |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` | 0 | (2936 tests in 332 suites, 9 skipped by `CODE_SIGNING_ALLOWED=NO`) |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,id=<iPhone 17>' API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test` on `counterpart-accounts`, `separated-accounts`, `separated-accounts-effects`, `account-side-change`, `comparison-without-separated`, `savings-goal-withdrawal`, `budget-line-asset-link`, `create-budgets-from-template` integration specs | 0 | (59 pass, 0 fail) |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/<file>.sql` (each of the 36 files) | 0 | |
| `bun run lint:arch` | 0 | |
| `node --test .github/scripts/migration-contract.test.cjs` | 0 | |
| `node .github/scripts/check-migration-contract.cjs 7fe00ac02 HEAD` | 0 | |
| `node .github/scripts/check-migration-contract.cjs origin/main HEAD` | 0 | |
| `xcodebuild build -scheme PulpeLocal -configuration Local` at `v0.67.0` (`eecf79116`, scratchpad worktree) | 0 | |

Replayed by hand against the local Supabase and the API of this head (web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator, Android on the `pulpe_light` emulator with the Expo dev client 0.66.2 and the branch bundle), with the ticket's data set (pay day 10, so today falls in the November period):

- Web: CA1 (with and without an active separated account: « Dette remboursée » with Crédit auto only), CA2 (lists and the CA25 refusal for all three natures), CA3 (create and edit, Revenu « Pris sur · Chantier Dupont » kept), CA4 (4 500, Compte courant 3 500, Compte commun 5 500, Épargne 0, Loyer leaves 4 500 and Compte commun 3 100), CA5 (template lines, November and December copies, Compte commun 4 600), CA6, CA7, CA8 (imprévu form without the field), CA9, CA10, CA11, CA12, CA14 (confirm dialog, next month from the template, amount change keeps Compte commun, another choice drops it from the list).
- iOS: CA1, CA2 (lists, CA25 refusal), CA3 (create on Chantier Dupont, edit of a Revenu « Pris sur · Chantier Dupont » with a « Compte » list of Aucun, Compte courant, Livret, Crédit auto), CA4 (with Patrimoine values and the Compte commun section holding only Loyer), CA5 (template line sheet and December copy; lines created through the API since iOS only edits template lines), CA6, CA7, CA9 (Dépense → Épargne keeps, → Revenu clears and saves `asset_id = null`), CA10, CA11, CA12, CA14 (Compte commun back in the budget: the template line still shows it, the amount change to 1 600 keeps it in the template and in December). Imprévu sheet has no counterpart.
- Android (CA13): on the prévision sheet CA1 list, CA2 « Tiré de » list, CA3 (Revenu then Dépense on Chantier Dupont: no field, then « Dette remboursée »; edit of a Revenu « Pris sur · Chantier Dupont » with a « Compte » list of Aucun, Compte courant, Livret, Crédit auto), CA4/CA7/CA11 effect blocks in the order of the money, CA9 (Épargne keeps Compte commun, Revenu clears it), CA10; the imprévu sheet has no field in Dépense and Épargne; the template-line sheet shows « Versée sur » Compte commun on the stored line. Nothing saved from Android.
- `v0.67.0` iOS against this API: the CA4 Dépense shows « Dette remboursée » Compte commun with the debt hint; an amount change to 1 600 keeps `asset_id` (Compte courant 3 400, Compte commun 5 600, disponible 4 400); an Épargne « Versée sur » Livret on Chantier Dupont is refused with 400 `this counterpart cannot be chosen`, shown by the app as « Business rule violation: this counterpart cannot be chosen ».
- Not replayed: CA8 values on iOS and Android (web, integration spec and unit tests only), saving and pointing from Android (values come from the same API), the `v0.67.0` Android app (no counterpart field at the tag; the use-case specs cover its requests).

## Round 2

- Head: `38e726a1f` (review fixes `8ed00be78..38e726a1f`)
- Uncommitted changes: no code. `plan.md` and `planner-notes.md` were already modified when the round started; `docs/BUSINESS_RULES.md` (one line of wording, changed at 11:25) and `challenge.md` appeared during the round, not from this validation.
- Verdict: PASS

| Check | Exit | Result line |
| --- | --- | --- |
| `pnpm quality` (pinned Supabase CLI 2.113.0 first in `PATH`) | 0 | `Tasks: 19 successful, 19 total`, automation suites `pass 23, fail 0` |
| `pnpm test` (first run, load 770 to 860) | 1 | `backend-nest:test: 21 fail`, every one `a beforeEach/afterEach hook timed out` at about 5000 ms in local Supabase integration specs |
| `pnpm test` (rerun, load 30 to 260) | 0 | `Tasks: 6 successful, 6 total` (shared 1067, backend 2472 pass 0 fail 21 skip, frontend 3921, android 1735) |
| `pnpm --filter pulpe-frontend build` | 0 | `[csp-check] OK` |
| `pnpm test:lexicon` | 0 | `pass 12, fail 0` |
| `pnpm --filter pulpe-shared build` | 0 | |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` (first run) | stopped | stopped after 9 minutes on « deleteAccount success clears returning-user markers and logs out globally » |
| same command, rerun once | 0 | `Test run with 2937 tests in 332 suites passed after 654.224 seconds`, 9 skipped by `CODE_SIGNING_ALLOWED=NO`; the slow test passed after 617.6 s (209.7 s in round 1), its stack sampled waiting in `UNUserNotificationCenter removePendingNotificationRequests` from `NotificationScheduler.cancelWeeklyRecaps` |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,id=<iPhone 17>' API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | `** BUILD SUCCEEDED **` |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun --env-file=.env.local test` on the same 8 integration specs as round 1 | 0 | `59 pass, 0 fail` |
| pgTAP | not run | `git diff 17300bff4..HEAD -- backend-nest/supabase` is empty |

The « Pulpe Tests » simulator of round 1 no longer existed; this round created one from the iPhone 17 device type on iOS 27.0.

Replayed by hand against the local Supabase and the API of this head (API on `3102`, web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator with the Local build above), web on a new user with the ticket's data set:

1. Web, « Comparer avec mes comptes » then « Ajouter un compte »: the sheet shows « Nouveau compte · Juste pour comparer » and « Une somme que je dois · PayPal, Klarna, facture programmée ». The key is back in the fr, en, de and it catalogs.
2. Web, template line « Test Aucun » Dépense 100 on Chantier Dupont with « Dette remboursée » Crédit auto (created through the API). « Compte » set to « Aucun »: Crédit auto is kept and the label turns to « Versée sur »; the list offers Aucun, Crédit auto, then Chantier Dupont and Compte commun under « Séparés du budget ». Compte commun chosen, saved for the template only: `POST /budget-templates/:id/lines/bulk-operations` answers 201 with `accountId: null` and `assetId` Compte commun, and the line reads back the same. On the single-line route, `PATCH /budget-templates/:id/lines/:lineId` with `{ accountId: null, assetId: Compte commun }` on a line stored on Compte commun answers 200 with « Compte » null and Compte commun in face; with the code before the fix (read from the diff, not replayed), the stored « Compte » would have been checked instead of « Aucun », and the same-account rule refuses that pair.
3. Revenu « Tiré de » an archived account. Web: « Marge test » 300 on Compte courant, « Tiré de » Chantier Dupont, then Chantier Dupont archived (`PATCH /assets/:id { archived: true }`). The edit form shows « Pris sur · Chantier Dupont » and a « Compte » list of Aucun, Compte courant, Livret, Crédit auto; Livret chosen, the origin line stays, `PATCH /budget-lines/:id` answers 200 with `assetId` Chantier Dupont, and the database reads `Livret | Chantier Dupont | archived`. iOS: the same with « Marge iOS »; « Modifier le revenu » shows Compte courant and « Pris sur Chantier Dupont », the « Compte » menu offers Aucun, Compte courant, Livret, Crédit auto; Livret chosen, « Pris sur Chantier Dupont » stays, the effect block reads « Livret : 10’000.00 → 10’300.00 », « Prévision modifiée », and the database reads `Livret | Chantier Dupont | archived`. On each line, `PATCH /budget-lines/:id { accountId: Compte commun }` answers 400 `ERR_BUSINESS_RULE_VIOLATION` « Business rule violation: this counterpart cannot be chosen » and the line is unchanged.
4. Web in English: Savings 1’500 « Paid into » Compte commun, no goal, shows « If this 1’500 pays rent or groceries, it's an Expense. » and « Make it an Expense ».
5. CA4 on web: the Dépense's effect block reads « Ton disponible baisse de 1’500 », « 6’000 → 4’500 », « Compte courant : 5’000 → 3’500 », « Compte commun : 4’000 → 5’500 »; pointed, the budget shows 4’500 with Épargne 0 and the Dépense under Dépenses, Patrimoine shows Compte courant 3’500 and Compte commun 5’500; « Loyer » 2’400 on Compte commun pointed: Compte commun 3’100, disponible 4’500, Loyer alone in the Compte commun section. CA14 on web: template line « Ma part du compte commun » 1’500 Dépense on Compte courant « Versée sur » Compte commun; Compte commun brought back from Patrimoine (« Ton disponible de novembre passe de 4’500 à 2’100 », confirmed); December created from the template on web keeps Compte commun on the copy; its edit form shows « Versée sur = Compte commun », the amount changed to 1’600 is saved with Compte commun kept; choosing Chantier Dupont drops Compte commun from the list (Aucun, Crédit auto, Chantier Dupont); the template line form still shows Compte commun.

- Not replayed: Android (no Android change since round 1, its 1735 unit tests ran), the archived-origin case on a template line or through the bulk route (unit specs only), the « Aucun » template-line case from iOS or Android, the installed `v0.67.0` apps.
