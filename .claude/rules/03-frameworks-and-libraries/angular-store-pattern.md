---
description: "How a web store reads the server through the shared cache, and how it writes"
paths:
  - "frontend/**/*-store.ts"
  - "frontend/**/*-api.ts"
  - "frontend/**/*-resources.ts"
  - "frontend/**/*state*.ts"
  - "frontend/**/*cache*.ts"
  - "frontend/**/*preload*.ts"
---

# Stores, cache and writes

> `ngx-ziflux` adds a stale-while-revalidate cache to Angular `resource()`. Its API: `/ziflux-expert`.
> Signals and resources: `angular-signals.md`.

```
Component → Store → Feature API → ApiClient → HTTP
              └────→ MoneyCache
```

| Layer | Responsibility | Returns |
|-------|----------------|---------|
| `ApiClient` (core) | HTTP, Zod parse, error normalization to `ApiError` | `Observable<T>` |
| Feature API (`@Service()`) | One method per endpoint over `ApiClient`, never `HttpClient`, always with its schema | `Observable<T>` |
| Store | Resources, `computed()` selectors, writes | Signals, promises |

## Where the cache lives

`MoneyCache` (`core/cache/money-cache.ts`) holds months, templates, goals and accounts: the server
computes each from the others, so one write ages them all. Data nothing else depends on (tags,
settings, exchange rates, connections) keeps a `DataCache` in its own root API. A store never creates one.

Keys: `['domain', 'scope', ...ids]`. One key has one resource function, next to its API
(`core/budget/budget-resources.ts`), so two pages cannot store two shapes under it. `invalidate(['budget'])`
reaches every key that starts with `'budget'`, never `['budgets']`; `invalidate([])` does nothing.

## Read

```typescript
readonly #progress = cachedResource({
  cache: inject(MoneyCache),
  cacheKey: ({ goalId }: { goalId: string }) => ['savings-goals', 'progress', goalId],
  // `undefined` = not ready: nothing is asked.
  params: () => {
    const goalId = this.#goalId();
    return goalId ? { goalId } : undefined;
  },
  // Hand over the Observable: awaited, a request the page left can no longer be cancelled.
  loader: ({ params }) => this.#api.getProgress$(params.goalId),
});
```

- Spinner on `isInitialLoading()` only. With a value on screen, a refresh shows on the page's top bar.
- A list page calls `cache.opened(LIST_KEY)` in its constructor: another device may have written since the list was read. One read less than a second ago, by the preload, is not asked for twice.
- `error` means one thing: could not be loaded. Pages replace the whole screen with it, so a refused write never goes there.
- `resource()` and `rxResource()` are for data one component reads and drops.

Three things the library does that surprise:

- An invalidation reruns the loader of **every** mounted resource of that cache. It refetches only what is stale.
- An entry older than `expireTime` is dropped, even while a page shows it.
- `cache.get()` also returns stale entries. An answer that allows a deletion is asked to the server each time (`BudgetTemplatesStore.checkUsage`).

## Write

An `async` method that throws. The page says why, where the user is looking.

```typescript
// Store
async deleteTemplate(id: string): Promise<void> {
  await firstValueFrom(this.#api.delete$(id));
  this.budgetTemplates.update((templates) => (templates ?? []).filter((template) => template.id !== id));
  this.#cache.written();
}

// Page: `attempt` shows the refusal in a toast and tells whether the write went through
const isArchived = await this.#toasts.attempt(() => this.store.setArchived(asset.id, true));
if (!isArchived) return;
```

- `cache.written()` after any accepted write, and after a failure the server may have committed (`*_RECALCULATION_FAILED`, a plan apply). `cache.checked()` after a check: no amount moves, so lists and charts stay.
- What only runs after a success stays out of the `try`: a failure there must not read as a refusal.
- A form shows the refusal inside: it catches and calls `ApiErrorLocalizer.localizeApiError(error)`.
- A check answers with a `CheckOutcome` instead: "nothing to do" is an answer, not an error.
- Leave a page before invalidating what it shows, or it refetches the row it just deleted.

### Shown before the answer

A month (`core/budget/budget-month.ts`): pass `edit` to `write()`. The edit is applied over what the
server last sent and dropped with the answer, so there is nothing to roll back and a refetch cannot erase it.

Elsewhere, `update()` the resource and put back only the row you touched
(`SavingsGoalStore.editGoal`), or reload (`TemplateDetailsStore`).

**Temporary id.** When the server chooses the id, replace the temporary one **before** any
invalidation or dependent call: others would reload with `temp-…`, or send an id the server never knew.
When it accepts one, send a client uuid and skip the problem.

## Scope

`@Service({ autoProvided: false })` in the route's `providers`: the store lives as long as its route
(`withAutoCleanupInjectors`). `@Service()` for APIs, caches and stores several features share.

A routed page, and the components in its `imports`, must not import `MatDialogModule` or
`MatSnackBarModule`: the route then gets its own `MatDialog`, destroyed with it, and opening a dialog
after leaving fails with NG0205. A component opened as a dialog may.

## Good examples

| Case | File |
|------|------|
| Read, write, refusal | `core/tag/tag-store.ts` |
| One month, optimistic | `core/budget/budget-month.ts`, `feature/current-month/services/dashboard-store.ts` |
| Optimistic row, one goal put back | `feature/savings-goals/services/savings-goals-store.ts` |
| One write at a time | `feature/net-worth/services/net-worth-store.ts` |
