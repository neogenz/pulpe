# 0020 — The implementing class is the injection token

**Status:** Accepted
**Date:** 2026-12-24
**Deciders:** Pulpe team

## Context

ADR-0002 asked every module to publish a Symbol token and an interface for each class another
class may inject. The backend ended with 51 tokens, 48 of them with one implementation, and no
second implementation came since. Each new repository method was written twice, each
"go to definition" stopped on the interface, and a wrong token failed at start instead of at
compile time. The lint rule meant to protect module borders had a wrong pattern and never matched
anything, while the ESLint copy of the layer rules resolved no import without extension.

## Decision

- **A class is injected by its own type.** No Symbol and no interface for a class with one
  implementation. NestJS reads the parameter type, so the class is a value import, never
  `import type`.
- **A use case may import a repository or adapter class**, of its module or, for the few listed in
  `.dependency-cruiser.cjs`, of another module.
- **A module's front door is its use cases, its domain types and the services at its root**
  (`currency.service`, `supabase.service`, `authenticated-supabase.provider`). Another module
  imports and calls them directly, an MCP tool included. The rest of its `infrastructure/` is
  private, and what it shares is in the `exports` of its NestJS module.
- **A consumer that must see less asks for less.** It types the parameter with `Pick<Class, ...>`
  and injects it with `@Inject(Class)`.
- **A token stays when there is something to hide or no class to name:** `ENCRYPTION_PORT`,
  `ENCRYPTION_KEY_REPOSITORY` and `OAUTH_AUTHORIZATION_PORT` hide key and session primitives,
  `STATEMENT_PARSER` hides the bank file format, `CLOCK` is a function, `MCP_TOOLS` is a list.
  Those interfaces live in `domain/ports/`.
- **A use case exists for a rule, a composition or a log line.** One that only forwards a call goes,
  and its controller calls the repository or the service. One that writes a log line stays, because
  operators read it.
- **A route lives with the module that owns the use case it calls**, so a module made only to
  combine two others (`allocation`, ADR-0011) goes.
- **The caller gives the user.** A use case takes the signed-in user as an argument: a controller
  passes `@User()`, and `CallToolUseCase` reads the session once and hands the user to every MCP
  tool. What only an assistant needs (an id that must exist, a forecast marked as adjusted by hand,
  the name of a separated account) is written in the tool, not in a facade of the other module.
- **`dependency-cruiser` is the only enforcer of these import rules**, cycles included. ESLint keeps
  `no-restricted-imports` for the frameworks banned from `domain/`.

Still true: the three layers and a pure `domain/` (ADR-0001), one file per use case with a single
`execute()` (ADR-0003), repositories that return decrypted entities (ADR-0004), a signed-in user
that comes from the session.

## Consequences

- Positive: one file per concept, about 2,300 fewer lines, and a missing method is a compile error.
- Positive: `lint:arch` now fails on a crossed border or a cycle, and
  `src/test/dependency-rules.spec.ts` runs every rule on an import it must refuse.
- Negative: use cases name Supabase classes. Replacing Supabase would touch their constructors, an
  accepted cost since it would rewrite every repository anyway.
- Negative: a class with private members cannot be typed by an object literal, so a test double
  goes through `doubleOf<Class>({ ... })` of `src/test/test-mocks.ts`.
- Negative: the editor no longer shows layer violations; the commit hook and CI do.

## Alternatives considered

- Fix the broken rule and keep the ports: rejected. It protects a border nothing needs to cross.
- Abstract classes as tokens: rejected. One name fewer, but still two files per class.
- A TypeScript resolver for the ESLint rule: rejected. A second copy of the same rules.

## References

- Supersedes [ADR-0002](0002-cross-module-via-ports-and-tokens.md) and
  [ADR-0011](0011-allocation-read-side-boundary.md).
- Replaces the port and import rules of [ADR-0001](0001-three-layer-clean-architecture.md), the
  `@Inject(TOKEN)` and the forwarding use case of
  [ADR-0003](0003-use-case-single-execute-method.md), the list of eight use cases of
  [ADR-0008](0008-encryption-service-decomposition.md), and the ESLint half and the encryption
  exception of [ADR-0009](0009-dependency-cruiser-and-eslint-boundaries.md).
- `backend-nest/.dependency-cruiser.cjs`, `backend-nest/docs/ARCHITECTURE.md`
