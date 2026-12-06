# Challenge: PUL-395 fix d6005f48d, the comparison comes back after the PIN when the accounts read is slow

## Round 1

Aim: after the PIN, « Comparer avec mes comptes » comes back with the typed balance, slow or fast accounts read, from « Le calcul » and from « À pointer ».

### Deal breakers

- None

### To decide

- The request's "test red before, green after" exists only as the untracked `ios/PulpeUITests/PUL395ResumeReproUITests.swift`, which needs a local backend, the `:3101` holding proxy and a 33 s background wait; no committed test fails if the gate's new `.onDisappear` line is deleted, and CI runs a single UITest (`.github/workflows/ci.yml:732`, `-only-testing:PulpeUITests/BudgetOpensFromListUITests`). The scratch test does catch the regression (`test-mutation.log`: `slow resumed=false`), and the original resume (9740635f7) shipped without any UI test either, evidence `plan.md` Decisions row 2 → is the scratch replay accepted as the proof for PUL-395, or must the PR carry a committed guard (a UITest harness for the lock plus a held assets read, which does not exist today and would run locally only)?
  → Settled: the PR carries `ReconcileResumeAfterLockUITests`, on a harness screen with no backend, and the iOS CI job runs it next to `BudgetOpensFromListUITests`.

### Suggestions

- The fix only works if, during the lock teardown, the presenter that re-appears and takes the resume also gets its spinner on screen before being torn down. That ordering was seen only on the iOS 27.0 simulator (`applog2.txt`), while the app targets iOS 18.0 (`ios/project.yml:6`). The fix is never worse than main, but on a runtime that takes the resume without showing the spinner, the comparison is lost as before → take the resume only when unlocked in `CalculationSheet.swift:55` and `ToPointPage.swift:60` (`appState.authState != .needsPinEntry`), and keep the gate callback, still needed for a second lock while the resumed comparison loads; this also stops the `GET /api/v1/assets` the short-lived comparison sends under the lock (`backend.log` 23:33:44 in the mutation run).
  → Not taken: Maxime's call on 2026-12-06 (`plan.md` Decisions).
- Nothing replays fast « À pointer », one of the four cases the request names: `test-final.log` covers fast and slow « Le calcul », slow « À pointer » and the swipe, and the only fast « À pointer » attempt (`test-other-before.log`) died on the harness at line 161 → run `testResumeFromToPoint` once with `setAssetsDelay(0)`, and the slow « Le calcul » case once on an iOS 18 or 26 runtime, before the PR leaves draft.
- The phase-1 teardown is still open: backend pid 64349, proxy pid 76950 and log stream pid 81855 are alive, simulators `PUL395-iPhone17` (booted) and `PUL395-Tests-iPhone17` exist, and the scratch test sits untracked in a folder `ios/project.yml:255` includes whole, with a hard-coded scratchpad path and the local demo password → stop the three PIDs, delete both simulators, and trash the scratch test once the To decide is settled.

### Holds

- Face ID: a successful Face ID on return keeps `.authenticated` (`SessionLifecycleCoordinator.swift:110-114`, `AppState+SessionReset.swift:54-56`), so the sheet is never torn down and nothing needs resuming; after a failed attempt the PIN screen does not trigger Face ID by itself (`AppState+SessionReset.swift:59`, `PulpeApp.swift:438`), so no unlock lands inside the roughly one-second teardown and makes `keepDraftUnderLock` read `.authenticated`.
- Second lock while the resumed comparison still loads: the spinner is then the top sheet and leaves under `.needsPinEntry` with the draft still stored (a restore never clears it), so `keepDraftUnderLock` arms the resume again; whatever the order of the presenter's take and the spinner's leave, the last event under the lock is a leave (`CurrentMonthReconcileSheet.swift:50-53`, `ReconcileDraftStore.swift:23-31`, code reading, not replayed).
- Logout and session expiry: `resetSession` sets `.unauthenticated` before `resetStores` clears the draft (`AppState+SessionReset.swift:348`, `:355`, `SessionDataResetting.swift:53`), so the teardown callback stops at its guard and cannot hand a draft to the next account.
- Month change: the callback reads the live `store.budget?.id`, so after a rollover `draft(for:)` is nil and the old month's draft is dropped instead of resumed; the remaining case, an empty comparison reopened on the new month, comes from `onLeave` and behaves the same on main.
- The green replays could have passed because the presenter happened not to re-appear: the mutation at the same 8 s hold is red (`test-mutation.log`), main is red at 10 s from both entry points (`test-slow-before2.log`, `test-topoint-before.log`), and every slow run with the fix is green (2 in `test-after.log` at 10 s, 2 in `test-after8.log`, 3 in `test-final.log`); `fix2.diff` matches the committed diff, `test-final.log` started after the last edit, and `swiftlint lint --strict` on both files exits 0 on this HEAD.
- Unlocked, a swipe of the loading comparison keeps the typed balances (`testSpinnerSwipedAwayUnlockedKeepsDraft` green), and budget details passes no callback, so its sheet behaves as before (`BudgetDetailsRealizedBalanceSheet.swift:25`).
- Android needs no mirror: it keeps the resume pending until the sheet is left (`reconcile-draft.ts:32-34`, `home.tsx:233-237`) instead of a one-shot take, and `keepUnderLock` skips while the accounts load (`reconcile-accounts-sheet.tsx:283`) without clearing that flag, so the iOS race has no Android counterpart (code reading, not run).
