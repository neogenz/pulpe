---
description: "Layout layer - App shell, navigation, structural components"
paths:
  - "frontend/**/layout/**/*"
---

# Layout Layer

**Scope**: App shell, navigation, structural components

**Bundling**: EAGER - part of initial bundle, displayed before lazy features load

## Quick Rules

- **Standalones ONLY** - components, directives, pipes (NO services here)
- Contains the two layouts and the dialogs they open
- Can import from `core/` for services (auth state, user info)
- Can import from `ui/` for generic UI widgets
- Can import from `pattern/` for reusable business components
- NEVER import from `feature/`

## Dependency Rules

```
layout/ ──✅──> core/    (inject services for auth, user state)
layout/ ──✅──> ui/      (use generic UI components)
layout/ ──✅──> pattern/ (use reusable business components)
layout/ ──❌──> feature/ (NEVER - layout is shared across features)
```

Enforced by `eslint-plugin-boundaries` in `frontend/eslint.config.js` (`default: "disallow"`) — an
illegal import fails lint. Read that config, not this block, when the two disagree.

## The Two Layouts

`auth-layout.ts` wraps the sign-in and vault code pages, `main-layout.ts` the app once the vault is open; `app.routes.ts` loads one or the other.
