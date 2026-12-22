# Assert: A comparison the lock takes while loading still hands its draft back (PUL-395)

## Round 1

- Head: `fd7cd0dc2`
- Uncommitted changes: yes
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `xcodebuild test -project Pulpe.xcodeproj -scheme PulpeLocal -destination "id=D16B826C-1EF4-48E9-9606-39CA4777D718" -derivedDataPath <scratchpad>/dd-tests CODE_SIGNING_ALLOWED=NO` | 0 | |
| `swiftlint lint --strict Pulpe/Features/CurrentMonth/Reconciliation/CurrentMonthReconcileSheet.swift Pulpe/Features/CurrentMonth/Reconciliation/ReconcileLinkedAccountsGate.swift` | 0 | |

## Round 2

- Head: `fd7cd0dc2`
- Uncommitted changes: yes
- Verdict: PASS

| Check | Exit | Failure |
| --- | --- | --- |
| `xcodebuild test -project Pulpe.xcodeproj -scheme PulpeLocal -destination "id=D16B826C-1EF4-48E9-9606-39CA4777D718" -derivedDataPath <scratchpad>/dd-tests CODE_SIGNING_ALLOWED=NO` (2790 tests in 318 suites) | 0 | |
| `swiftlint lint --strict Pulpe/Features/CurrentMonth/Reconciliation/CurrentMonthReconcileSheet.swift Pulpe/Features/CurrentMonth/Reconciliation/ReconcileLinkedAccountsGate.swift` | 0 | |
