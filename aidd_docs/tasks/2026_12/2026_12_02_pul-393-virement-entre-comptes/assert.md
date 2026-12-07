# Assert: PUL-393 : noter un virement entre mes comptes, ou créer un compte séparé avec l'argent d'un compte du budget

## Round 1

- Head: `48dcd5ed5`
- Uncommitted changes: no (this file only). `plan.md` and `planner-notes.md` were not touched (phase 7 task 4 is left to the conductor).
- Verdict: PASS, with one check that never ran fully green in one go: the whole backend integration suite timed out under load (2 tests, then 1 other test on the single rerun), and each failing file passed when run alone.

| Check | Exit | Result line |
| --- | --- | --- |
| `pnpm --filter pulpe-shared build` | 0 | |
| `pnpm quality` (pinned Supabase CLI 2.113.0 first in `PATH`, includes `pulpe-android:quality`) | 0 | `Tasks: 19 successful, 19 total`, automation suites `pass 23, fail 0` |
| `pnpm test` | 0 | `Tasks: 6 successful, 6 total` (shared 1116, backend 2588 pass 0 fail 21 skip, frontend 3987, android 1824) |
| `pnpm --filter pulpe-frontend build` | 0 | `[csp-check] OK` |
| `pnpm test:lexicon` | 0 | `pass 12, fail 0` |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO` | 0 | `Test run with 3012 tests in 338 suites passed after 217.354 seconds`, `** TEST SUCCEEDED **`, 9 skipped by `CODE_SIGNING_ALLOWED=NO` |
| `xcodebuild build -scheme PulpeLocal -configuration Local -destination 'platform=iOS Simulator,id=<iPhone 17>' API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | `** BUILD SUCCEEDED **` |
| `SUPABASE_CLI_PATH=$PWD/node_modules/.bin/supabase bun run test:integration` (load average 70 to 80) | 1 | `200 pass, 2 fail`: « Encryption E2E (local Supabase) » `a beforeEach/afterEach hook timed out` (5007 ms), « MCP isolated OAuth … executes all 28 tools … » `this test timed out after 30000ms` |
| same command, rerun once | 1 | `199 pass, 1 fail`: « Reconciliation E2E (local Supabase) » hook timed out (5006 ms) |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=… bun --env-file=.env.local test` on `reconciliation.e2e`, `encryption.e2e`, `mcp-oauth.integration` and `asset-transfer.integration` specs | 0 | `51 pass, 0 fail`, `Ran 51 tests across 4 files` |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/<file>.sql` (each of the 38 files) | 0 | every file prints `ASSERTIONS PASSED` |
| `bun run lint:arch` | 0 | `no dependency violations found (766 modules, 4537 dependencies cruised)` |
| `node --test .github/scripts/migration-contract.test.cjs` | 0 | `pass 10, fail 0` |
| `node .github/scripts/check-migration-contract.cjs 7c4c6763a HEAD` | 0 | `Migration contract valid (1 new file(s)).` |
| `node .github/scripts/check-migration-contract.cjs origin/main HEAD` | 0 | `Migration contract valid (5 new file(s)).` |
| `xcodebuild build -scheme PulpeLocal -configuration Local` at `v0.67.0` (`eecf79116`, scratchpad worktree, API on `3102`) | 0 | `** BUILD SUCCEEDED **` |
| Six-argument call of the `v0.67.0` API, `create_asset_with_first_snapshot(p_category_id, p_name, p_currency, p_direction, p_in_pulpe, p_value)` as an authenticated user, in a transaction rolled back | 0 | one row returned (`separated_from_budget = f`); the base holds a single signature, the nine-argument one with defaults |

Replayed by hand against the local Supabase and the API of this head (API on `3102`, web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator with the Local build above, Android on the `pulpe_light` emulator with the Expo dev client 0.66.2 and the branch bundle from Metro), each on its own user with the ticket's data set (Compte courant 5 000 entered on 21 November, Revolut 200 on 1 December, Chantier Dupont 20 000 separated, Salaire 6 000, plus Crédit auto 12 000 and an archived account for CA1, CA4 and CA13). Today (2 December) stands for the ticket's 12 November, 1 December for its 11 November. Values, net worth and the month's « Disponible à dépenser » were read back through the API after each write.

- CA1. Tests: `transfer-draft.spec.ts`, `asset-detail-screen.spec.tsx`, `net-worth-asset-row.spec.ts`, `asset-detail-page.spec.ts`, `NetWorthAssetRowTests`. Web, iOS, Android: « Noter un virement » right after « Modifier » in the Compte courant menu and next to « Modifier » on its page, form opens on « De : Compte courant »; absent from Crédit auto, from the archived account, and from Chantier Lyon (only EUR account); present on Chantier Dupont.
- CA2. Tests: `account-sides-transfer.spec.ts`, `movement-effect-block.spec.ts`, `MovementEffectTransferTests`, `transfer-sheet.spec.tsx`, `asset-transfer.integration.spec.ts`. Web, iOS, Android: « Vers » already on Revolut, its only option; block « Ton disponible ne bouge pas », « Compte courant : 5’000 → 4’400 », « Revolut : 200 → 800 »; saved: 4 400 and 800, net worth and disponible 6 000 unchanged, nothing in the budget, « À pointer » or the iOS « Derniers mouvements ».
- CA3. Tests: `asset-history-row.spec.tsx`, `AssetHistoryTransferTests`, `transfer-form-dialog.spec.ts`, `get-asset-history.use-case.spec.ts`. Web, iOS, Android: « Virement vers Revolut », 2 décembre, −600 and « Virement de Compte courant », +600. « Épargne »: « Virement d'Épargne » / « Virement vers Compte courant » on web and iOS (Android not driven for the elision). English: web « Transfer to Revolut », « Transfer from Épargne », « Opening of Atelier »; iOS « Transfer from Épargne » after switching the app language, the server's French `name` never shown. Web: after renaming Revolut to « Revolut Pro » the line reads « Virement vers Revolut Pro »; after deleting Épargne, « Virement d'un compte supprimé ».
- CA4. Tests: `account-sides-transfer.spec.ts`, `transfer-draft.spec.ts`, `TransferFormDraftTests`. Web, iOS, Android: « Vers » offers Revolut only with the separated-accounts sentence; « De » offers Compte courant, Revolut and Chantier Dupont, never a debt or the archived account; choosing Revolut in « De » swaps the two (Android block then shows « Revolut : 200.00 → -400.00 » in ochre, saving still allowed).
- CA5. Tests: `transfer-sheet.spec.tsx` (« CA5 offers no account … »), `TransferFormDraftTests`, `transfer-form-dialog.spec.ts`. Web and iOS (Revolut archived, then restored): action still there, « Vers » « Aucun compte possible » with the CA4 sentence, « Noter le virement » disabled even with 100 typed. Android: not driven.
- CA6. Tests: `transfer-sheet.spec.tsx` (« CA6 names the account … »), `TransferFormDraftTests`. Web and iOS: from Chantier Dupont « Vers » offers only Chantier Martin with « Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, ajoute un revenu tiré de Chantier Dupont. »; 2 000 saved: Chantier Dupont 18 000, Chantier Martin 5 000, disponible 6 000. Android: « Noter un virement » present on Chantier Dupont; the transfer itself not driven.
- CA7. Tests: `transfer-sheet.spec.tsx` (« CA7 says there is no other account in the currency »), `transfer-draft.spec.ts`. Web and iOS: Chantier Lyon (EUR, separated) never in « Vers » from a CHF account; chosen in « De »: « Aucun compte possible », « Aucun autre compte en EUR. », save disabled. Android: not driven.
- CA8. Tests: `transfer-form-dialog.spec.ts`, `TransferFormDraftTests`, `update-asset-transfer.use-case.spec.ts`. Web, iOS, Android: « Modifier le virement » opens filled, amount, date, « De » and « Vers » editable; 700 gives « 4’400 → 4’300 » and « 800 → 900 »; both histories then show 700.
- CA9. Tests: `remove-asset-transfer.use-case.spec.ts`, `transfer-form-dialog.spec.ts`, `transfer-sheet.spec.tsx`. Web, iOS, Android: « Supprimer ce virement ? » with « 4’300 → 5’000 » and « 900 → 200 »; confirmed, the line leaves both histories.
- CA10. Tests: `asset.formulas.spec.ts`, `asset-detail-page.spec.ts`, `asset-transfer.integration.spec.ts`, `AccountSidesTransferTests` (`entry-date.spec.ts` only covers the « 1er » wording). Web and Android dated 30 November: block « Compte courant : 5’000 → 4’400 » and « Revolut : déjà compris dans ta saisie du 1er décembre »; saved, Revolut stays 200 and its line is muted with « Déjà compris dans ta saisie du 1er décembre » (Android mutes the icon and amount, as for pointed movements). Web dated 1 December: same result. Web: a new Revolut entry of 850 mutes a transfer noted earlier the same day. Tomorrow is disabled in the web and Android pickers. iOS: dated before the entry, same block and muted line.
- CA11. Tests: `asset-form-dialog.spec.ts`, `asset-form-sheet.spec.tsx`, `AssetFormDraftTests`, `create-asset.use-case.spec.ts`, `asset-transfer.integration.spec.ts`. Web, iOS, Android: « Cet argent est sur un de tes comptes ? » on « Non », Compte courant chosen, « Compte courant passera de 5’000 à 2’000 »; saved: Compte courant 2 000, Chantier Martin 3 000, net worth and disponible unchanged; both histories show « Création de Chantier Martin », 2 décembre, −3 000 / +3 000, nothing else on Chantier Martin.
- CA12. Tests: `asset-form-draft.spec.ts` (« sends nothing for « Non » »), `asset-form-dialog.spec.ts`, `AssetFormDraftTests`. Web and iOS: kept on « Non », Compte courant stays 5 000, the new account starts with its 3 000 entry, net worth +3 000 (web 13’850 → 16’850, iOS 17’119.30 → 20’119.30). Android: not driven.
- CA13. Tests: `asset-form-dialog.schema.spec.ts`, `asset-form-draft.spec.ts`, `AssetFormDraftTests`. Web: no question in the budget, at 0, for a debt, in EUR, on edit or when separating Revolut; options Non, Compte courant, Revolut. iOS: absent in EUR and on edit. Android: shown for a CHF separated account, gone for EUR and « Ce que je dois », back on CHF.
- CA14. Tests: `transfer-form-dialog.spec.ts`, `TransferFormDraftTests`, `update-asset-transfer.use-case.spec.ts`. Web, iOS, Android: only the amount is editable (date, « De », « Vers » locked); 3 500 gives « Compte courant : 2’000 → 1’500 » and « Chantier Martin : 3’000 → 3’500 »; saved, both accounts follow.
- CA15. Tests: `transfer-form-dialog.spec.ts`, `transfer-sheet.spec.tsx`, `remove-asset-transfer.use-case.spec.ts`. Web, iOS, Android: « Supprimer cette ligne ? » with Compte courant back to 5 000 and Chantier Martin to 0; confirmed, the line leaves both histories and Chantier Martin stays at 0.
- PIN change on the web for a user with a noted transfer: `POST /encryption/change-pin` 200, « All user data re-encrypted », the transfer reads back with the same values.

Installed `v0.67.0` apps against this API:

- iOS (marketing version 1.14.2 at the tag, flag set before launch): after CA2 noted from the branch API, Patrimoine shows Compte courant 4 400 (« −600.00 CHF depuis ta saisie du 21 novembre »), Revolut 800, net worth 25 200; Compte courant's history shows a plain « Virement vers Revolut », 2 décembre, −600 above its entry, the line does not react to a tap, the page has no transfer action; Revolut shows « Virement de Compte courant » +600. Creating « Chantier Martin » 3 000 from the app asks nothing (the tag has no separation toggle), `POST /assets` answers 201, Compte courant stays 4 400.
- Android: not driven (no `v0.67.0` Expo client available). Proof by reading: the tag's `assetHistoryEntrySchema` and `assetSchema` are plain `z.object`, so the extra `transfer` field is dropped, not refused.

Findings (none blocks a CA):

1. iOS transfer sheet: the « De » and « Vers » rows are squeezed under the Date row, « Vers » touching the card's bottom border (seen on every transfer sheet).
2. A funded new account cites its hidden starting entry: detail « Ta dernière saisie : 0.00 CHF, le 2 décembre » and row « +3’000.00 CHF depuis ta saisie du 2 décembre », on web, iOS and Android, while the history hides that entry. After CA15 the 0 entry appears in the history as « Valeur enregistrée ».
3. iOS add sheet: « Cet argent est sur un de tes comptes ? » wraps on two centred lines.
4. Two `GET /assets` calls of the replay scripts answered 500 under peak load (`Failed to fetch user` in `#findLocale`, then `Failed to fetch assets`, Supabase `UnknownError`), the next call succeeded; code paths not changed by this story.
5. Pre-existing, web: entering the value an account already has writes no entry.

Not replayed: the PUL-391 comparison after CA2 and CA11 (only its first step was opened: « Une partie de cet argent est à un compte séparé ? Choisir » is there); on Android CA5, CA6's transfer, CA7, CA12 and the « Épargne » elision (specs listed above only); iOS CA10 with the date equal to the entry day and the new-entry case (web and specs only); the `v0.67.0` Android app; the `v0.67.0` web app.

## Round 2

- Head: `b032cdb8f` (round 1 fixes `0abf7a440..b032cdb8f`: shared `nameStartsWithVowel` and its Swift twin, API labels on it, column-level `UPDATE` grant on `asset_transfer`, web funding sentence and « Vers » hint, Android save with a deleted account, iOS hint, rows and question title).
- Uncommitted changes: none in the code. `plan.md` and `planner-notes.md` were already modified before this round and were not touched; `challenge.md` appeared during the round and is not from this validation.
- The grant change was already on the local database (column privileges read back: `UPDATE` only on `amount, from_asset_id, to_asset_id, transferred_at`, no table-level `UPDATE`); the migration was not re-applied.
- Verdict: PASS. Every check below ran on this head and ended green; the first full iOS run stalled on a known auth test and passed on its single rerun.

| Check | Exit | Result line |
| --- | --- | --- |
| `pnpm --filter pulpe-shared build` | 0 | |
| `pnpm quality` (pinned Supabase CLI first in `PATH`) | 0 | `Tasks: 19 successful, 19 total` (13 cached), automation suites `pass 23, fail 0` |
| `pnpm exec turbo quality --force` (same tasks, no cache) | 0 | `Tasks: 19 successful, 19 total`, `Cached: 0 cached, 19 total` |
| `pnpm test` | 0 | `Tasks: 6 successful, 6 total` (shared 1123, backend 2589 pass 0 fail 21 skip, frontend 3992, android 1827) |
| `pnpm --filter pulpe-frontend build` | 0 | `[csp-check] OK` |
| `pnpm test:lexicon` | 0 | `pass 12, fail 0` |
| `xcodegen generate --use-cache` | 0 | |
| `xcodebuild test -scheme PulpeLocal -destination 'platform=iOS Simulator,name=Pulpe Tests' -derivedDataPath <scratchpad>/ios-dd CODE_SIGNING_ALLOWED=NO`, first run | 143 | stopped by hand after 4 minutes without output on « deleteAccount success clears returning-user markers and logs out globally » (451 passed, none failed until then), machine load above 500 from another project's render |
| same command, rerun once | 0 | `Test run with 3014 tests in 338 suites passed after 33.625 seconds`, `** TEST SUCCEEDED **`; xcresult: 3005 passed, 9 skipped, 0 failed |
| `xcodebuild build -scheme PulpeLocal -configuration Local … API_BASE_URL=http://127.0.0.1:3102/api/v1` | 0 | `** BUILD SUCCEEDED **` |
| `psql -v ON_ERROR_STOP=1 -q -f supabase/tests/<file>.sql` (each of the 38 files) | 0 | every file prints `ASSERTIONS PASSED` |
| `asset_transfer_tenant_integrity.sql` with `GRANT UPDATE ON public.asset_transfer TO authenticated` added inside its transaction (rule broken once) | 3 | `ERROR: FAIL: changing the owner must be refused`; grants unchanged afterwards (rolled back) |
| `RUN_INTEGRATION_TESTS=true SUPABASE_CLI_PATH=… bun --env-file=.env.local test` on `asset-transfer.integration`, `reconciliation.e2e`, `encryption.e2e` and `mcp-oauth.integration` specs | 0 | `51 pass, 0 fail`, `Ran 51 tests across 4 files` |
| `bun run lint:arch` | 0 | `no dependency violations found (766 modules, 4537 dependencies cruised)` |
| `node --test .github/scripts/migration-contract.test.cjs` | 0 | `pass 10, fail 0` |
| `node .github/scripts/check-migration-contract.cjs 7c4c6763a HEAD` | 0 | `Migration contract valid (1 new file(s)).` |
| `node .github/scripts/check-migration-contract.cjs origin/main HEAD` (`origin/main` = `1eb3a94d2`) | 0 | `Migration contract valid (5 new file(s)).` |

Replayed by hand against the local Supabase and the API of this head (API on `3102`, web headless on `127.0.0.1:4202`, iOS on the iPhone 17 simulator with the Local build above, Android on the `pulpe_light` emulator with the Expo dev client 0.66.2 and the branch bundle from Metro), three new users with the ticket's data set (Compte courant 5 000 on 21 November, Revolut 200 on 1 December, Chantier Dupont 20 000 separated, Salaire 6 000), plus « Épargne » 1 000 and « Yuh » 300 in the budget and « Épargne projet » 4 000 separated for the elision. Values read back through the API after each write.

- Change 1, API: transfers Épargne → Compte courant and Yuh → Compte courant; Compte courant's history reads « Virement d'Épargne » (`nameStartsWithVowel: true`) and « Virement de Yuh » (`false`), Épargne's « Virement vers Compte courant ». Web, iOS and Android show the same two lines on Compte courant's page.
- Change 2, database: as the authenticated owner, PostgREST `PATCH /rest/v1/asset_transfer?id=eq.…` with `user_id` (another user's id, then the owner's own) and with `is_creation: true` all answer `403`, code `42501`; the row keeps its owner and `is_creation = f`. The API then edits the same transfer: amount 100 → 120 (Compte courant 5 150 → 5 170, Épargne 900 → 880), and on a fresh transfer « Vers » plus date, then « De », then deletion all answer 2xx.
- Change 3, web, funding sentence: new account « Chantier Martin », 3 000, separated, Compte courant chosen: « Compte courant passera de 5’000 à 2’000 ». Back in the budget: sentence and question gone; separated again: both back with Compte courant still chosen. EUR: gone; CHF: back. « Solde négatif (découvert) » ticked: gone; unticked: back.
- Change 3, web, « Vers » hint: from Épargne projet « … ajoute un revenu tiré d'Épargne projet. », from Chantier Dupont « … tiré de Chantier Dupont. ».
- Change 4, Android: transfer Compte courant → Revolut 600, Revolut then deleted. Compte courant's line « Virement vers un compte supprimé » opens « Modifier le virement » with « Vers, Compte supprimé » locked; amount 700 gives « Compte courant : 4’400.00 → 4’300.00 » and « Enregistrer » enabled; saved: Compte courant 4 300, the line reads −700, its time unchanged. Tomorrow and later are greyed in the date picker.
- Change 4, Android hint: from Épargne projet « … ajoute un revenu tiré d'Épargne projet. ».
- Change 5, iOS: from Épargne projet the sheet shows « De : Épargne projet », « Vers : Chantier Dupont » and « … tiré d'Épargne projet. »; the Date, « De » and « Vers » rows now have the same height with even dividers (screenshots `ios-transfer-sheet-cc.png`, `ios-transfer-sheet-epp.png`); on the add sheet, separated from the budget, « Cet argent est sur un de tes comptes ? » wraps on two lines aligned left (`ios-add-question-full.png`).
- CA2, web: « Vers » preselected on Revolut, block « Ton disponible ne bouge pas », « Compte courant : 5’000 → 4’400 », « Revolut : 200 → 800 »; saved: 4 400 and 800, net worth 25 200 unchanged, the December budget still `endingBalance` 6 000 with no transaction.
- CA10, web: dated 30 November through the calendar (3 December and later disabled): block « Compte courant : 5’000 → 4’400 » and « Revolut : déjà compris dans ta saisie du 1er décembre »; saved: Revolut stays 200, its page shows « Virement de Compte courant », 30 novembre, « Déjà compris dans ta saisie du 1er décembre », +600.
- CA11, web: options « Non », Compte courant, Revolut; saved with Compte courant: Compte courant 2 000, Chantier Martin 3 000 (separated), net worth 25 200 unchanged, budget unchanged; both histories « Création de Chantier Martin », −3 000 / +3 000, nothing else on Chantier Martin.

Round 1 findings: 1 (squeezed iOS rows) and 3 (centred iOS question) are fixed, as above. 2 (hidden starting entry cited), 4 and 5 were not re-checked.

Not checked in this round: the English and other locales of the new hint strings (catalog entries read only); iOS and Android CA2, CA10, CA11 (only the changes above were driven there); the funding sentence on iOS and Android; the `v0.67.0` apps against this head; the full backend integration suite (only the four files above).
