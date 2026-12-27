---
description: BudgetDetails iOS feature architecture — Stores + Projector + Coordinator + Router. Apply to any feature with 5+ mutations / 3+ derivations / persisted filters.
paths:
  - "ios/Pulpe/Features/Budgets/BudgetDetails/**/*.swift"
---

# BudgetDetails feature architecture

This feature uses a layered split that other complex iOS features should adopt when they hit the same complexity ceiling (5+ mutations, 3+ derivations consumed by body, persisted filter state, soft-delete + undo).

## Layer responsibilities

| Layer | Type | Responsibility |
|---|---|---|
| **State stores** (`State/*Store.swift`) | `@Observable @MainActor final class` | One responsibility each: data, filters, sync, mutation queue. Source of truth. `private(set)` everywhere. |
| **Projector** (`Projection/BudgetDetailsProjector.swift`) | `@Observable @MainActor` | Reads stores, produces `BudgetDetailsScreenState` DTO via pure `static func project(...)`. Re-runs only on source change via `withObservationTracking`. |
| **ScreenState DTO** (`Projection/BudgetDetailsScreenState.swift`) | `struct Equatable` | Immutable, pre-shaped, indexed for O(1) lookup. **The only thing the view reads.** |
| **Coordinator** (`Coordinator/BudgetDetailsCoordinator.swift`) | `@MainActor final class` | `dispatch(_ action: BudgetDetailsAction) async` — single mutation entrypoint. Orchestrates optimistic local apply → API call → reconcile or rollback. Emits toast/haptic/router pushes. |
| **Action enum** (`Coordinator/BudgetDetailsAction.swift`) | `enum` | Typed mutations. No free-form Tasks in views. |
| **Router** (`Routing/BudgetDetailsRouter.swift`) | `@Observable @MainActor` | Owns `NavigationPath` + sheet state. `push(_:)`, `present(_:)`. Views never write `appState.budgetPath` directly. |
| **Views** (the files beside these folders) | `struct: View` | Read `screenState` only. Dispatch actions. Subscribe to router. **Zero `.filter`/`.sorted`/`.map`/`BudgetFormulas.*` in body.** Rows accept primitives (e.g. `currency: SupportedCurrency`), not stores. |
| **Helpers** (`Helpers/`) | small components | `AutoPopView`. Sole permitted location for `Task.sleep`. |

## Hard rules

SwiftLint refuses in this folder a `BudgetFormulas` calculation in a view, a `.filter` or a `.sorted` in a file named `*View`, `*Page`, `*Row`, `*Section` or `*Hero`, `UserSettingsStore` read by a row, `appState.budgetPath` written outside the router, `Task.sleep(for:)` outside `Helpers/AutoPopView.swift`, a delay of 150, 200 or 300 ms, and a `swiftlint:disable` of the length limits; `BudgetDetailsArchitectureTests` holds every file to 350 lines. No tool sees these:

- **No `.map` that shapes data in a view body, and no `.filter` or `.sorted` in the body of a sheet, a dialog or a `+Extension` file.** Pre-shape in the DTO.
- **No other form of sleep and no other literal delay.** Use `AutoPopView` and the `DesignTokens.Animation` values.
- **All mutations go through `BudgetDetailsCoordinator.dispatch(_:)`.** Views never call `*Service.shared.*` for a mutation.
- **No `BudgetDetailsViewModel`.** State lives in the stores, mutations in the coordinator.
- **Every mutation ends in `dataStore.syncCache()`**, the one place that recomputes the metrics, syncs `BudgetDetailCache` and fires `onMutation`, which invalidates the app-wide stores. Sole exception: deleting the month (`BudgetDetailsCoordinator+DeleteMonth.swift`) fires `onMutation` directly and wipes the cache, since there is no month left to sync. A new entry point that builds the coordinator calls `bind(...)` in its `.task`, or the other pages keep stale amounts on the way back.

## When to apply this pattern to a new feature

Apply when ALL of the following are true:

- The feature has 5+ distinct mutations (toggle, add, update, delete, undo, …).
- The feature consumes 3+ derived projections of source data (sections, counts, hero metrics, …) inside view bodies.
- The feature persists filter or selection state across launches.
- The feature has a soft-delete / undo flow with shared toast.
- The feature spans 3+ pushed pages with auto-pop on model removal.

If only 1-2 of these are true, simpler `@Observable` view model in the view file is fine. **Do not over-engineer.**

## Anti-patterns

| Anti-pattern | Why it's wrong | Replacement |
|---|---|---|
| `BudgetFormulas.calculateConsumption(...)` inside `ForEach` row builder | O(N×M) per body re-eval | Pre-compute `consumptionByLineId` in projector; row receives `Consumption` value via input |
| Computed `var displayedSections: [...]` in VM (recomputed per access) | Re-runs on every body re-eval | Projector caches the result; view reads `screenState.sections` |
| `@Environment(UserSettingsStore.self)` inside `BudgetLineMixedRow` | Broad observation fan-out — store changes invalidate every row | `let currency: SupportedCurrency` passed via init |
| `appState.budgetPath.append(...)` in `BudgetDetailsView` | Couples view to global state shape; deeplink writes race with view writes | `router.push(.lineDetail(lineId:page:))` |
| `Task.sleep(for: .milliseconds(150))` inline in view body | Magic timing, no respect for animation lifecycle | `AutoPopView(isStillEmpty: { … })` |
| `private extension BudgetLineDetailPage { @ViewBuilder func heroSection(...) }` | Blows up file size; sub-views can't be previewed independently | Its own `struct …: View`, with its own `#Preview` |
| `// swiftlint:disable file_length` | Hides the actual problem (file too large) | Split the file; use stores/projector/coordinator |
