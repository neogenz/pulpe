---
description: Where a web file goes, what each layer may import, and how a feature provides its services
paths:
  - "frontend/projects/webapp/src/app/**/*.ts"
---

# Web app layers

| Layer | May import | Holds |
|---|---|---|
| `core/` | core | What the whole app or several features share, without a template: session, API access, caches, stores, guards, domain computations |
| `ui/` | ui | Presentation: inputs in, outputs out |
| `pattern/` | core, ui | A business component or flow used by several features (`tag-picker`, `reconcile-accounts`) |
| `layout/` | core, ui, pattern, layout | The two shells (`auth-layout`, `main-layout`) and the dialogs they open |
| `feature/<name>/` | core, ui, pattern, itself | One lazy-loaded business area |

Every layer may also import `pulpe-shared` and `environments/`. `boundaries/dependencies` in `frontend/eslint.config.js` refuses everything else, so an illegal import fails lint.

## What lint cannot see

- **Move up one level** when a second feature needs the same thing: a service or state goes to `core/<domain>/`, a component without a service to `ui/`, a component with one to `pattern/`. A pattern cannot import a pattern: what two of them share goes to `core/` or `ui/`.
- `core/` has no component and is grouped by domain (`core/budget/`, `core/auth/`), never by kind (`services/`, `guards/`).
- `ui/` injects framework services only (`MatDialogRef`, `ElementRef`, `TranslocoService`, `LOCALE_ID`…). A component that needs an app service belongs to `pattern/` or to its feature.
- `layout/` declares no service: its state lives in `core/`.

## A feature is lazy

One page: `loadComponent` in `app.routes.ts`. Several pages, or a store to provide: a `<name>.routes.ts` loaded with `loadChildren`.

```typescript
// feature/savings-goals/savings-goals.routes.ts
export default [
  {
    path: '',
    providers: [SavingsGoalStore, SavingsGoalsDialogService],
    children: [
      {
        path: '',
        title: PAGE_TITLES.SAVINGS_GOALS,
        loadComponent: () => import('./list/savings-goals-list-page'),
      },
      {
        path: ':id',
        title: PAGE_TITLES.SAVINGS_GOAL_DETAILS,
        loadComponent: () => import('./detail/savings-goal-detail-page'),
      },
    ],
  },
] satisfies Routes;
```

A new page needs its path in `ROUTES` (`core/routing/routes-constants.ts`) and its title in `PAGE_TITLES`.

## A feature service is not global

```typescript
@Service({ autoProvided: false })
export class SavingsGoalStore {}
```

- Its route provides it when several pages use it, as above. The page or the dialog that owns it provides it otherwise (`AssetHistoryStore` in `asset-detail-page.ts`).
- Plain `@Service()` registers in the root injector: the instance outlives the page, so the next visit, or the next person who signs in, finds the state the last one left. It is for `core/`, and for a service that keeps no state.
- Dialogs: `feature-dialog-services.md`. Stores and caches: `angular-store-pattern.md`.
