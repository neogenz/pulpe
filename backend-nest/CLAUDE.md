# CLAUDE.md - Backend (NestJS)

3-layer Clean Architecture per module: `domain/` imports no other layer, and a use case injects repositories and other modules' use cases by class but never imports an entry point ([ADR-0020](../docs/adr/0020-class-as-injection-token.md)).
Full rationale in `docs/ARCHITECTURE.md`; the enforcing rules load automatically on `backend-nest/**/*.ts`.

## Commands

```bash
bun run dev                    # Start with local Supabase (port 3000)
bun run build                  # Production build
bun test path/to/file.spec.ts  # Single test file (without a path: all of them; the database specs are skipped either way)
RUN_INTEGRATION_TESTS=true bun --env-file=.env.local test path/to/file.integration.spec.ts  # One database spec (all: `bun run test:integration`)
bun run quality                # type-check + lint + lint:arch (depcruise) + format:check
bun run generate-types:local   # Generate types from local Supabase
```

`lint:arch` is the gate that enforces the layer rule — a use case importing a controller, or another module's `infrastructure/`, fails there, not in review.

## Testing

- How to write a spec, and which helper of `src/test/` to use: `.claude/rules/07-quality-assurance/testing-bun.md`
- Swagger docs: `http://localhost:3000/docs`

## Tables

Declared in `src/types/database.types.ts` — read them there rather than from a list that goes stale.
