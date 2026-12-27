---
description: "Pattern layer - Reusable business components (drop-in, can use services)"
paths:
  - "frontend/**/pattern/**/*"
---

# Pattern Layer

**Scope**: Reusable business components shared across features (can use services)

## Quick Rules

- Shared business logic patterns
- Used by multiple features
- **CAN inject services** from `core/`
- **CAN import UI components** from `ui/`
- NEVER import from `feature/` (would create circular dependency)

## Dependency Rules

```
pattern/ ──✅──> core/
pattern/ ──✅──> ui/
pattern/ ──❌──> feature/
pattern/ ──❌──> layout/
pattern/ ──❌──> pattern/  (no pattern-to-pattern imports)
```

Enforced by `eslint-plugin-boundaries` in `frontend/eslint.config.js` (`default: "disallow"`) — an
illegal import fails lint. Read that config, not this block, when the two disagree.

## When to Extract to Pattern

Extract a component to `pattern/` when:
- ✅ Used by 2+ features
- ✅ Contains reusable business logic
- ✅ Represents a domain concept (account, tag, movement)
- ✅ Needs to inject services from `core/`

Keep in `feature/` when:
- ❌ Used by only one feature
- ❌ Highly specific to one use case
- ❌ Would require too many inputs to be generic

## Pattern vs UI

| Aspect | UI Layer | Pattern Layer |
|--------|----------|---------------|
| **Services** | ❌ NEVER inject | ✅ Can inject from `core/` |
| **Dependencies** | ❌ NONE (self-contained) | ✅ `core/`, `ui/` |
| **Domain knowledge** | ❌ Generic widgets | ✅ Business concepts |
| **State** | ❌ Stateless (inputs only) | ✅ Can have local state, signals |
| **Reusability** | ✅ ANY application | ✅ THIS application only |
| **Examples** | Button, Card, Input | TagPicker, FinancialLineCard, CurrencyConverterWidget |

## Anti-Patterns

❌ **Pattern importing from Feature**:
```typescript
// WRONG - Creates circular dependency
import { UserFeatureService } from '@feature/users';
```

❌ **Pattern importing from another Pattern**:
```typescript
// WRONG - Patterns should not depend on each other
import { TagPicker } from '@pattern/tag-picker/tag-picker';
```

If two patterns need shared logic:
- ✅ Extract shared logic to `core/`
- ✅ Extract shared UI to `ui/`
