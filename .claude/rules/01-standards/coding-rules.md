---
description: "Class members and import paths of the web app"
paths:
  - "frontend/**/*.ts"
---

# Coding Rules

## Class Members

### Private Members

Use JavaScript private class fields (`#`) for all private members:

```typescript
// Good
readonly #count = signal(0);
readonly #http = inject(HttpClient);

// Bad
private readonly _count = signal(0);
private readonly http = inject(HttpClient);
```

> ⚠️ **Exception NG1053** — the Angular compiler rejects `#` on `viewChild` / `viewChildren` / `contentChild` / `contentChildren` / `input` / `output` / `model`. A query takes TS `private` (or `protected` when the template reads it); an input or output is `readonly`, implicitly public, because the parent binds it. See `.claude/rules/03-frameworks-and-libraries/angular-signals.md`.

### Readonly Properties

Mark properties as `readonly` when they should not be reassigned after initialization:

```typescript
// Good
readonly #items = signal<Item[]>([]);
readonly doubled = computed(() => this.#count() * 2);

// Bad
#items = signal<Item[]>([]);
doubled = computed(() => this.#count() * 2);
```

### Component View Bindings

Use `protected` for component members only the template reads. Inputs and outputs stay public, the parent binds them:

```typescript
@Component({
  template: `<button (click)="onClick()">{{ label() }}</button>`
})
export class ButtonComponent {
  readonly label = input.required<string>();

  // Good - protected for template access
  protected onClick() { /* ... */ }

  // Bad - public for template access
  public onClick() { /* ... */ }
}
```

### Summary

| Context | Modifier |
|---------|----------|
| Private members | `#member` — except `viewChild`/`viewChildren`/`contentChild`/`contentChildren`/`input`/`output`/`model`, see NG1053 above |
| Template bindings | `protected` |
| Public API (inputs/outputs for parent components) | `readonly` (implicit public) |
| Immutable after init | `readonly` |

### Import Paths

Use path aliases between architectural layers and relative imports inside one feature or
component folder. Barrels are pure re-exports; never import a folder's own barrel from a file
inside that folder, because that creates a circular dependency.
