---
description: "Swift language conventions, concurrency, types, and access control"
paths:
  - "ios/**/*.swift"
---

# Swift

Apple's API Design Guidelines apply as written — naming, argument labels, boolean
assertions. `.swiftlint.yml` enforces `sorted_imports`, `force_cast`, `force_unwrapping`,
`implicitly_unwrapped_optional`, `identifier_name` and the length limits; what follows is
only what neither the guidelines nor the linter cover.

## Value Types vs Reference Types

**Default `struct`**, `enum` for typed destinations, error cases and variants. The shape of
stores, services and models lives in `ios-architecture.md`.

## Access Control

| Context | Modifier |
|---------|----------|
| Implementation details | `private` |
| Internal to module | No modifier (implicit `internal`) |
| Injected dependencies | `private let` |

## Swift 6 & 6.2+ Features

### Language Mode

Project uses **Swift 6** (`SWIFT_VERSION: "6"`). Concurrency violations = compile errors, not warnings.

### Task Naming (Swift 6.2 — SE-0469)

Name stored/cancellable tasks for Instruments visibility:

```swift
// Good — named tasks visible in Instruments' Swift Concurrency instrument
let task = Task(name: "BudgetList.load") { await loadBudgets() }
backgroundRefreshTask = Task(name: "AppState.backgroundRefresh") { ... }
Task.detached(name: "BudgetList.widgetSync", priority: .utility) { ... }

// OK — fire-and-forget UI bridge tasks don't need names
Task { appState.send(.someEvent) }
```

### nonisolated(unsafe) — a test pattern

Swift 6: captured `var` in `@Sendable` closures = compile error. Tests where closures run sequentially on `@MainActor`, use `nonisolated(unsafe)`:

```swift
// Good — test pattern, safe because closure runs on @MainActor
nonisolated(unsafe) var callCount = 0
let vm = ViewModel(dependencies: .init(fetch: { callCount += 1 }))
await vm.submit()
#expect(callCount == 1)
```

In production, use an actor or `@MainActor` isolation. The few `nonisolated(unsafe)` left are safe
for a reason the compiler cannot see: a thread-safe `NSCache` or `UserDefaults`, an immutable regex,
a system callback that only runs on the main actor. A new one gives that reason in a comment.

### TaskGroup + @MainActor (Swift 6 Limitation)

`TaskGroup.addTask` requires `sending` closures — incompatible with `@MainActor` captured state in Swift 6. Use `Task.init` (inherits caller isolation):

```swift
// Bad — Swift 6 error: sending parameter risks data races
await withTaskGroup(of: Void.self) { group in
    group.addTask { @MainActor in await store.forceRefresh() }
}

// Good — Task.init inherits @MainActor isolation from caller
let tasks = (0..<5).map { _ in Task { await store.forceRefresh() } }
for task in tasks { await task.value }
```

## Anti-Patterns

| Don't | Do |
|-------|-----|
| `Any` / `AnyObject` | Concrete types or generics |
| `Task {` for stored tasks | `Task(name: "Context.action") {` |
| `nonisolated(unsafe)` for mutable state in prod | `actor` or `@MainActor` isolation |

## Analytics

Never attach a financial amount or a user-entered text to an analytics event or its properties.
