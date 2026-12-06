# Review: 2026_12_05_pul-395-reprise-comparaison

## Round 1

- Diff: `fd7cd0dc2...fd7cd0dc2`
- Uncommitted changes: yes
- Axes: code, functional, relevancy
- Verdict: changes-requested, because one major finding: an unlocked swipe on the loading comparison now throws away the typed balances

### Criteria

- [x] Task 1: torn down while loading, the gate calls the callback once; resolved, it never does — `ReconcileLinkedAccountsGate.swift:26` reads the live `isResolved`, set at `:35` before the spinner leaves
- [x] Task 2: under the PIN lock, a comparison taken while loading leaves its draft and the resume pending — `CurrentMonthReconcileSheet.swift:16`, `:50`, `:55`, `ReconcileDraftStore.swift:23-25`
- [x] Task 2: unlocked, it drops the draft like a hand close — `CurrentMonthReconcileSheet.swift:55` (see the major finding: the premise is not met)
- [x] Task 3: build and unit suite green, lint clean — `assert.md` round 1 (xcodebuild test exit 0, `swiftlint --strict` exit 0)
- [x] Task 3: slow cases red on `main`, green after; fast and hand close green after — scratchpad `test-slow-before.log`, `test-topoint-before.log`, `test-other-before.log` red; `test-after.log` 3/3 passed; `test-after8.log` slow + hand close passed
- Unverified at runtime: Task 3 mutation (callback call dropped, slow case red) — no run log of the mutation in the scratchpad at review time

### Assumptions

- `isResolved` read inside `onDisappear` is the live value, not the one captured at render — holds, `@State` reads its storage, checked at `ReconcileLinkedAccountsGate.swift:26` and `:35`
- The lock teardown keeps `authState == .needsPinEntry` while the spinner leaves — holds on the recorded runs, checked at `PulpeApp.swift:410` (root switches on `.needsPinEntry`)
- The only unlocked way to remove the spinner with a draft present is a hand swipe — holds, `CurrentMonthStore.budget` only goes nil on a period change, a reset or no budget, checked at `CurrentMonthStore.swift:179`, `:286`, `:338`; the privacy shield is an overlay, checked at `PulpeApp.swift:287`
- `BudgetDetailsRealizedBalanceSheet` keeps today's behaviour — holds, it passes no callback, checked at `BudgetDetailsRealizedBalanceSheet.swift:25`
- Flag off never shows the spinner — holds, checked at `ReconcileLinkedAccountsGate.swift:18-19`

### Findings

- `CurrentMonthReconcileSheet.swift:16` : unlocked, swiping away the comparison while it loads now calls `keep(nil)` and throws away the balances restored from the lock; before the diff the swipe left the draft for the next opening, and the loaded sheet refuses that same swipe once a balance is typed, proof `ReconcileAccountsSheet.swift:143-144` and `ReconcileLinkedAccountsGate.swift:23-26` (the spinner has no close button and no swipe guard) → keep the draft only under the lock on this path and leave the store alone otherwise: `onDismissedUnresolved: { if appState.authState == .needsPinEntry { drafts.keep(drafts.draft(for: budget.id)) } }`, or keep the drop and correct the plan's regression row, whose "as a hand close already does" premise is wrong — 🟡 major
- `CurrentMonthReconcileSheet.swift:49` : `keepRestoredDraft(for:)` has no side effect but reads as an imperative verb, so `onDismissedUnresolved: keepRestoredDraft(for: budget.id)` looks like it keeps the draft on every render; the draft was also never restored, proof `.claude/rules/02-programming-languages/swift.md` (Apple API Design Guidelines apply as written) → inline the closure at the call site and delete the helper — 🟢 minor
- `ReconcileLinkedAccountsGate.swift:8` : `onDismissedUnresolved` names the mechanism: nothing is dismissed in the bug path (the lock tears the hierarchy down) and "Unresolved" echoes the private `isResolved`, proof `ReconcileLinkedAccountsGate.swift:15` → `onLeaveWhileLoading`, which pairs with `ReconcileAccountsSheet.onLeave` — 🟢 minor
- `CurrentMonthReconcileSheet.swift:15` : the new comment restates the gate's doc comment and the rule comment at `:53`, and it is stacked under the unrelated `addTransaction` comment, proof `ReconcileLinkedAccountsGate.swift:7`, `CurrentMonthReconcileSheet.swift:13-14` → drop it — 🟢 minor

### Limits

- The fix relies on the teardown presenting the comparison far enough for its spinner to appear; a presenter that takes the resume and is torn down before its sheet appears would lose it again — an NSLog run showing `takeResume` always followed by the gate's appear during teardown
- If the accounts read resolves in the same update the teardown removes the gate, neither the gate callback nor `onLeave` fires — a one-frame window, not worth code without a reproduction
- A Face ID unlock that lands before the teardown spinner's `onDisappear` would see `.authenticated` and drop the draft, as `onLeave` already would on `main` — an NSLog run with Face ID enrolled
- `test-after8.log` fast case failed on the harness, not the app: the PIN screen stayed at 3 of 4 digits after a tap with hit point {-1, -1} — rerun the fast case
- The scratch `ios/PulpeUITests/PUL395ResumeReproUITests.swift` is untracked in the worktree — check it is not staged with the fix

## Round 2

- Diff: `fd7cd0dc2...fd7cd0dc2`
- Uncommitted changes: yes
- Axes: code, functional, relevancy
- Verdict: approve, because no finding holds against the current diff; lint, the unit suite and two replay cases are still unverified on this head

### Criteria

- [x] Caller: an unlocked swipe of the loading comparison keeps the draft — `CurrentMonthReconcileSheet.swift:51` returns before any write unless `authState == .needsPinEntry`
- [x] Caller: the helper that read like it ran on every render is gone — `CurrentMonthReconcileSheet.swift:15` passes the method `keepDraftUnderLock` uncalled; grep for `keepRestoredDraft` in `ios/Pulpe` is empty
- [x] Caller: the callback is named by intention — `ReconcileLinkedAccountsGate.swift:8` `onLeaveWhileLoading`; grep for `onDismissedUnresolved` in `ios/Pulpe` and the plan files is empty
- [x] Caller: the comment stacked under the `addTransaction` comment is gone — `CurrentMonthReconcileSheet.swift:13-14` match base `fd7cd0dc2` line for line
- [x] Task 1: torn down while loading, the gate calls the callback once; resolved, it never does — `ReconcileLinkedAccountsGate.swift:26` reads the live `isResolved`, set at `:35` before the spinner leaves
- [x] Task 2: under the PIN lock, a comparison taken while loading leaves its draft and the resume pending — `CurrentMonthReconcileSheet.swift:52`, `ReconcileDraftStore.swift:23-26`
- [x] Task 2: unlocked, the store is left as it was — `CurrentMonthReconcileSheet.swift:51`
- [x] Task 3: build green — scratchpad `test-final.log`, started 00:35:09 after the last source edit at 00:34:59, recompiles target `Pulpe` (line 293) and runs the replay
- [x] Task 3: slow cases red on `main` — scratchpad `test-slow-before.log`, `test-topoint-before.log`; `main` is unchanged
- [x] Task 3: slow « Le calcul » case and hand close green after — `test-final.log:3171`
- [x] Task 3: fast case green after — `test-final.log:1542`
- [x] Task 3: the slow case fails again under the mutation — scratchpad `test-mutation.log:2327-2329`; the mutation removes the gate's call, so the consumer's later edit cannot change that outcome
- Unverified at runtime: Task 3 slow « À pointer » case and unlocked spinner swipe — `testResumeFromToPoint` and `testSpinnerSwipedAwayUnlockedKeepsDraft` were still running in `test-final.log` at review time
- Unverified at runtime: Task 3 unit suite and `swiftlint lint --strict` on this head — `unit-tests-assert.log` (00:15:49) and `lint.log` (00:12:56) predate the edits; the two comment lines over 120 columns pass, `line_length.ignores_comments: true` at `ios/.swiftlint.yml:37`

### Assumptions

- The method reference captures a copy of the view whose `@Environment` already holds the installed `AppState` and `CurrentMonthStore`, so reading them at teardown reads live state — holds: both are `@Observable` classes and the `onLeave` literal at `CurrentMonthReconcileSheet.swift:39` relies on the same capture, proven under the lock by the earlier replays; checked at `:6`, `:8`, `:39`
- `store.budget` read at teardown is the budget the comparison opened on — holds: the lock only sets `authState` (`AppState+SessionReset.swift:58-60`), stores are reset on logout only (`SessionDataResetting.swift:41-53`), and `budget` goes nil only on a period rollover, a reset or no budget (`CurrentMonthStore.swift:179`, `:286`, `:338`); in those cases the guard keeps nothing, where a captured id would have resumed an empty comparison on the new month, since `draft(for:)` matches on the budget id (`ReconcileDraftStore.swift:16-18`)
- `drafts.keep(drafts.draft(for:))` cannot drop a draft kept from budget details — holds: budget details only compares the current period (`BudgetDetailsRealizedBalanceSheet.swift:20-21`), so its draft has the Accueil's budget id; a different id needs a period rollover
- The sibling caller still compiles with only a trailing closure — holds: the optional `var` defaults to nil in the memberwise init and the trailing closure binds to the required `content`, checked at `BudgetDetailsRealizedBalanceSheet.swift:25` and by the `test-final.log` build
- The unlocked no-op leaves the draft for the next opening without reopening it by itself — holds: the presenter's `takeResume` already cleared the pending flag (`ReconcileDraftStore.swift:29-31`) and the next sheet restores from `drafts.draft(for: budget.id)` at `CurrentMonthReconcileSheet.swift:36`

### Limits

- The round 1 limits on teardown ordering (a presenter torn down before its spinner appears, a read resolving in the same update as the teardown) and on a Face ID unlock landing before the spinner's `onDisappear` are untouched by this round — the NSLog runs named in round 1
- `ios/PulpeUITests/PUL395ResumeReproUITests.swift` is still untracked in the worktree — check it is not staged with the fix
