---
status: done
---

# Instruction: The loading comparison reports leaving under the lock

## Architecture projection

```txt
.
└── ios/
    └── Pulpe/
        └── Features/
            └── CurrentMonth/
                └── Reconciliation/
                    ├── CurrentMonthReconcileSheet.swift ✏️
                    └── ReconcileLinkedAccountsGate.swift ✏️
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | Shared local Supabase running (never restarted). Backend from this worktree on :3100, proxy on :3101 holding `GET /api/v1/assets` for the delay set at `/__delay/<ms>` (scratchpad `slow-proxy.mjs`). PulpeUITests built with `API_BASE_URL=http://127.0.0.1:3101/api/v1` (Local.xcconfig defaults to :3000). Dedicated iPhone 17 simulator (iOS 27.0). Driver: scratch XCUITest `PUL395ResumeReproUITests` (never committed), launched with `-pulpe.feature_flags.net_worth YES`, demo account `demo@pulpe.test`, PIN 1234 | Accueil loaded on December 2026 | system |
| Happy path | « Le calcul » → « Comparer avec mes comptes », type 4321 as a balance, Home, accounts read held 8 s, wait 33 s, reopen, PIN | The comparison comes back with 4321 after the spinner | system |
| Edge case  | Same with the accounts read answering at once | The comparison comes back with 4321 | system |
| Edge case  | From « À pointer » → « Comparer », same lock with the read held 8 s | The comparison comes back over « À pointer » with 4321 | system |
| Edge case  | After the slow resume, close the comparison by hand, close « Le calcul », open it again | The comparison does not reopen by itself | system |
| Edge case  | After the slow resume, swipe the spinner away while the read is held, then open « Comparer avec mes comptes » again | The comparison opens with 4321 | system |
| Teardown   | Proxy delay back to 0; stop backend, proxy and log stream by PID; delete the simulator; trash the scratch UITest; revert any demo row touched | Shared local stack and worktree as before | system |

## Tasks to do

### `1)` Report leaving while loading

> The gate tells its owner when the sheet goes away before the accounts were read.

1. `ReconcileLinkedAccountsGate.swift`: add an optional `@MainActor` callback, called from the spinner's `onDisappear` when the read has not resolved.

### `2)` Keep the draft when the lock takes the loading comparison

> Every way the lock takes the comparison keeps its draft for the next unlock.

1. `CurrentMonthReconcileSheet.swift`: pass the gate's new callback a function that, under the PIN lock only, keeps the draft the comparison was to reopen on (`drafts.draft(for: budget.id)`). Unlocked, it does nothing. `onLeave` is unchanged.

### `3)` Prove it

> Red before, green after, on the real app.

1. Build `PulpeLocal`; full `PulpeTests` run with its executed count; `swiftlint lint --strict` from `ios/`.
2. Simulator replay of the cases of the Test Scope, on `main` (slow « Le calcul » and slow « À pointer » red) and after the fix (all green).
3. Mutation: drop the gate's callback call, replay the slow case, see it fail, restore.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1    | Torn down while loading, the gate calls the callback once; resolved, it never does |
| 2    | Under the PIN lock, a comparison taken while loading leaves its draft and the resume pending; unlocked, the store is left as it was |
| 3    | Build and unit suites green with a non-zero executed count, lint clean; slow cases red on `main` and green after; fast case, hand close and unlocked spinner swipe green after; the slow case fails again under the mutation |
