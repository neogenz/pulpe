---
description: "iOS app architecture - layers, stores, services, dependency flow"
paths:
  - "ios/**/*.swift"
---

# iOS Architecture

## Application Structure

```
ios/Pulpe/
├── App/                    # Entry point, global state, tab navigation
│   ├── PulpeApp.swift      # @main entry, deep linking
│   ├── AppState.swift      # Global state machine (@Observable @MainActor)
│   └── MainTabView.swift   # Root tab navigation
├── Core/                   # Infrastructure (actors, singletons)
│   ├── Analytics/          # AnalyticsEvent, AnalyticsService
│   ├── Auth/               # AuthService, KeychainManager, BiometricService
│   ├── Network/            # APIClient, Endpoints, APIError
│   ├── Config/             # AppConfiguration
│   ├── Encryption/         # Key derived from the PIN, EncryptionAPI
│   └── Background/         # BackgroundTaskService
├── Domain/                 # Business logic
│   ├── Models/             # Sendable structs (Budget, Transaction, BudgetLine)
│   ├── Store/              # Feature stores, CachedLoader
│   ├── Services/           # Actor-based services (BudgetService, etc.)
│   └── Formulas/           # Pure calculation functions
├── Features/               # UI organized by feature
│   ├── Auth/               # Login flow
│   ├── CurrentMonth/       # Dashboard views
│   ├── Budgets/            # Budget list, month detail
│   ├── SavingsGoals/       # Goals and their plan
│   ├── NetWorth/           # Accounts and transfers
│   ├── Templates/          # Template management
│   ├── Onboarding/         # First-run experience
│   └── Account/            # User settings
├── Shared/                 # Reusable building blocks
│   ├── Components/         # ToastManager, FormCard
│   ├── Design/             # Design tokens, button styles
│   ├── Extensions/         # Colors; Date, Decimal, String extensions
│   ├── Formatters/         # Currency, date formatters
│   ├── Localization/       # AppLocale, the language chosen in the app
│   └── Styles/             # Typography, glass
└── Resources/              # Assets, string catalog, fonts
```

## Dependency Flow

```
Features/ ──────┬──▶ Domain/ (stores, models, formulas)
                ├──▶ Shared/ (components, extensions, styles)
                └──▶ Core/   (via stores that inject services)

Domain/  ───────┬──▶ Core/   (services use APIClient, Auth)
                └──▶ Models are standalone (Sendable structs)

Core/    ───────▶ Domain/ (shared models and app stores where the current code requires them)

Shared/  ───────▶ Domain/ (display components may consume domain models)
```

**FORBIDDEN Dependencies**:
- `Core/` → `Features/`
- `Domain/` → `Features/` (never depend on UI)
- `Shared/` → `Features/`
- `Features/X` → `Features/Y` (feature isolation)

## Store Pattern (Global State)

Global stores in `Domain/Store/`, with the same four cache functions (`reset()` runs at sign-out):

```swift
@Observable @MainActor
final class CurrentMonthStore {
    private(set) var contentState: ContentState = .idle
    private(set) var budget: Budget?
    private(set) var month = MonthMovements()
    private(set) var error: APIError?

    private let budgetService: BudgetService

    func loadIfNeeded() async   // Smart cache (30s TTL)
    func forceRefresh() async   // Bypass cache
    func invalidateCache()      // Mark stale → next loadIfNeeded() refetches
    func reset()                // Forget everything at sign-out
}
```

**Key rules:**
- Always `@Observable @MainActor final class`
- `private(set)` all published state
- A store whose load is one plain read delegates freshness, cancellation, `isLoading` and `error` to a `CachedLoader` (`TagStore`, `AssetStore`, `SavingsGoalStore`)
- Reset it in `LiveSessionDataResetter`, or the next account signed in on the device sees its data
- Constructor injection, `.shared` defaults
- Inject via `.environment()` in views

**Cross-store invalidation:**
- Any mutation surface whose data overlaps an app-scoped store MUST call that store's `invalidateCache()` after the mutation — otherwise the TTL silently serves stale aggregates on the next screen.
- A surface states ONE fact ("I mutated budget data") through a single `onMutation: (@MainActor () -> Void)?` seam fired by its mutation choke point — never a hand-enumerated store list at each mutation site. Wiring lives at app level (`PulpeApp.init`) or in the view's `.task` (`coordinator.bind(...)`).
- Existing seams: `BudgetDataStore.onMutation` (fired by `syncCache()`), `CurrentMonthStore.onMutation` (fired by `addTransaction`; toggles change no aggregate).

## ViewModel Pattern (Feature-Level State)

Feature ViewModels **co-located in view file**:

```swift
// TemplateDetailsView.swift

struct TemplateDetailsView: View {
    @State private var viewModel: TemplateDetailsViewModel

    var body: some View { /* ... */ }
}

// ViewModel defined in same file
@Observable @MainActor
final class TemplateDetailsViewModel {
    private(set) var template: BudgetTemplate?
    private(set) var error: Error?
    private let templateService: any TemplateServicing

    init(templateId: String, templateService: any TemplateServicing = TemplateService.shared) { /* ... */ }
}
```

**Key rules:**
- Feature ViewModels in **same file** as view
- Same `@Observable @MainActor final class` pattern as stores
- Owned by view via `@State private var viewModel`
- Use when feature needs local state beyond global store
- A page body renders exactly one of loading / failed / loaded through a `switch` on a content enum (`CurrentMonthStore.ContentState`, `BudgetDetailsScreenState.Content`, `TemplateDetailsViewModel.Content`), never through `if` chains on booleans: a container that renders nothing never runs its modifiers, `.task` included, so the load never starts.
- **Ceiling**: a single ViewModel stops holding once **all five** criteria in `budget-details-feature-architecture.md` are met at once — then split into Stores + Projector + Coordinator + Router. Meeting one or two is not enough; that rule says so and warns against over-engineering. `Features/Budgets/BudgetDetails` went through that split, so its rule forbids a monolithic `BudgetDetailsViewModel` — leaf-sheet ViewModels still live in the folder.

## Service Pattern (Data Access)

Services = **actors** for thread safety:

```swift
actor BudgetService {
    static let shared = BudgetService()
    private let apiClient: APIClient

    func getCurrentMonthBudget(payDayOfMonth: Int?) async throws -> BudgetSparse?
    func getBudgetWithDetails(id: String) async throws -> BudgetDetails
}
```

**Key rules:**
- Always `actor` (not class)
- `static let shared` singleton
- All methods `async throws`
- Services wrap APIClient calls
- No UI logic in services

## Model Pattern

Models = **Sendable structs**:

```swift
struct Budget: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let month: Int
    let year: Int
    let templateId: String
    let rollover: Decimal?
}
```

**Key rules:**
- Always `struct` (value type)
- Always `Sendable` (thread-safe)
- Always `Codable` (API serialization)
- `Identifiable` when used in lists
- Only the fields the app reads: a field declared and required makes the app refuse an answer without it
- No business logic in models (use Formulas/)

## Navigation Pattern

```swift
// App/MainTabView.swift — the path of each tab lives in AppState
NavigationStack(path: $state.budgetPath) {
    BudgetListView()
        .navigationDestination(for: BudgetDestination.self) { destination in
            switch destination {
            case .details(let budgetId): BudgetDetailsView(budgetId: budgetId)
            }
        }
}
```

- Use `NavigationStack(path:)` with typed destinations
- One destination enum per feature, in `App/AppState+Navigation.swift`
- Sheet-based forms with completion callbacks

## Dependency Injection

```swift
// App level: provide stores
MainTabView()
    .environment(appState)
    .environment(currentMonthStore)
    .environment(budgetListStore)

// View level: consume stores
struct BudgetListView: View {
    @Environment(BudgetListStore.self) private var store
}
```

- Use `.environment()` for store injection
- `@Environment(Type.self)` for consumption
- Constructor injection for services into stores

## Anti-Patterns

| Don't | Do |
|-------|-----|
| `class` for services | `actor` for thread safety |
| Public mutable state in stores | `private(set)` for all state |
| Models as classes | Models as `Sendable` structs |
| ViewModel in separate file | Co-locate ViewModel in view file (split out past SwiftLint's `file_length` warning at 500 lines; inside `Features/Budgets/BudgetDetails` the cap is 350 lines per file, asserted by `PulpeTests/Architecture/BudgetDetailsArchitectureTests.swift`) |
| Deeply nested NavigationLink | `NavigationStack(path:)` + typed destinations |
