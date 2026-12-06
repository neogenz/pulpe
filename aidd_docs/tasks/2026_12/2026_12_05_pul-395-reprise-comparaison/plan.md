---
objective: "After the PIN, « Comparer avec mes comptes » comes back with the typed balance whether the accounts read is slow or fast, from « Le calcul » and from « À pointer »."
status: implemented
---

# Plan: A comparison the lock takes while loading still hands its draft back (PUL-395)

Source: PUL-395 (https://linear.app/pulpe/issue/PUL-395)

## Phases

| #   | Phase                                              | File                         | Depends on |
| --- | -------------------------------------------------- | ---------------------------- | ---------- |
| 1   | The loading comparison reports leaving under the lock | [`phase-1.md`](./phase-1.md) | none |

## External sources

| URL  | What it settled |
| ---- | --------------- |
| none | none            |

## Impact

| Category      | Verdict and evidence | Handled in |
| ------------- | -------------------- | ---------- |
| runtime       | Observed with NSLog on `main` (fd7cd0dc2), accounts read held 10 s by a local proxy, from « Le calcul » and from « À pointer »: the lock takes the sheet (`keep` → pending). During the lock's teardown the presenter re-appears ~0.8 s and its `onAppear` takes the resume. Its new comparison is still on the gate's spinner when the teardown removes it, so `ReconcileAccountsSheet` never appears nor leaves and nothing hands the draft back. After the PIN, `CurrentMonthView.task` and `ToPointPage.onAppear` find nothing pending. Fast read: the comparison shows, then leaves under the lock, and `onLeave` re-arms the resume. | 1 |
| regression    | `ReconcileLinkedAccountsGate` is shared with `BudgetDetailsRealizedBalanceSheet`, which passes no new callback and keeps today's behaviour. Unlocked, the new callback does nothing: the spinner has no close button and no swipe guard, so swiping it away is its only exit, and it must not throw typed balances away (the loaded comparison refuses that swipe once a balance is typed). The store is unchanged, so its tests stay as they are. Risk low; the simulator replay covers the three cases, a hand close after a resume, and an unlocked swipe of the resumed spinner. | 1 |
| architecture  | `onLeave` was the only path that handed a draft back, and it only ran once the comparison had shown. The gate gains one optional callback for leaving while loading; `CurrentMonthReconcileSheet` keeps the draft from it only under the PIN lock. `onLeave` and the one-shot take by the presenters are unchanged. | 1 |
| documentation | Doc comment of the gate's new callback and the comment of the lock-only rule in `CurrentMonthReconcileSheet`. No doc under `docs/` or `aidd_docs/memory/` describes the resume (grep `ReconcileDraftStore`, `takeResume`). | 1 |

## Rules

| Rule | Why it applies |
| ---- | -------------- |
| `.claude/rules/02-programming-languages/swift.md`, `swiftui.md` | Swift 6 `@MainActor` closures, `onDisappear` instead of guessed delays |
| `.claude/rules/07-quality-assurance/testing-swift-testing.md` | Read the executed count of every `-only-testing:` run |
| Root `CLAUDE.md` Scope Discipline | One bug, no neighbouring changes; follow-ups only in the final report |

## Decisions

| Decision | Why |
| -------- | --- |
| Hand the draft back when the lock takes the comparison while loading, instead of keeping the resume pending until the sheet is left | A pending flag that only the comparison leaving can clear stays stuck when the spinner is swiped away or the month has no budget, and every return to « À pointer » or « Le calcul » would then reopen the comparison. Reporting the missing leave keeps the one-shot take and fixes the cause: one way of leaving under the lock did not hand the draft back. |
| No committed unit test for this fix | The store does not change. The defect is in SwiftUI appear and disappear ordering during the lock teardown. A unit test that fails on `main` would have to host the views on `ReconcileDraftStore.shared`, which `SessionDataResetterTests` resets in parallel. The guard is the UI test `ReconcileResumeAfterLockUITests` instead: a harness screen locks on each return from the background and reads the accounts in 3 s, the iOS CI job runs it, and it goes red when the gate's `.onDisappear` call is removed. |
| Leaving while loading keeps the draft only under the lock, and does nothing unlocked | Review round 1: dropping the draft unlocked (like a hand close) threw typed balances away when the user swiped the resumed spinner, which the loaded comparison never allows. |
| Keep taking the resume under the lock in `CalculationSheet.swift` and `ToPointPage.swift` (no `authState` guard there) | Maxime's call on 2026-12-06, after the challenge suggested the guard: the PR stays on the gate callback, which is never worse than `main`. Open risk: a runtime that removes the presenter before its comparison shows the spinner still loses the comparison, as on `main`. |
| Hold the accounts read 8 s in the replay, not 10 s | The app's request timeout is 10 s (`AppConfiguration.requestTimeout`): a 10 s hold makes the read time out and retry, so the comparison came back without the accounts ever being read. 8 s lets the held read succeed after the PIN. |
