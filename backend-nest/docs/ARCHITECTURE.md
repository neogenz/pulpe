# Backend Architecture

The backend follows a 3-layer Clean Architecture per module: `domain`, `application`, `infrastructure`. `domain` imports no other layer, and `application` never imports an entry point. The why behind every decision lives in [ADRs](../../docs/adr/README.md).

## Layers at a glance

```
┌──────────────────────────────────────────────────────────┐
│                  infrastructure/                          │
│  controllers, repositories, mappers, Zod RPC schemas      │
│  (NestJS, Supabase, zod allowed)                          │
└───────────────────────────┬──────────────────────────────┘
                            │ depends on
                            ▼
┌──────────────────────────────────────────────────────────┐
│                  application/                             │
│  *.use-case.ts — @Injectable, single execute()            │
│  (NestJS and repository classes; no Supabase client)      │
└───────────────────────────┬──────────────────────────────┘
                            │ depends on
                            ▼
┌──────────────────────────────────────────────────────────┐
│                  domain/                                  │
│  entity types, invariants, formulas                       │
│  (pure TS — no NestJS, no Supabase, no zod)               │
└──────────────────────────────────────────────────────────┘
```

Cross-module: a module's front door is its use cases, its domain types and the services at its root (`currency.service`, `supabase.service`, `authenticated-supabase.provider`). Another module imports and calls them directly. Its `infrastructure/` is private, except the repositories listed in `.dependency-cruiser.cjs`. See [ADR-0020](../../docs/adr/0020-class-as-injection-token.md).

## Folder layout per module

```
backend-nest/src/modules/<domain>/
├── domain/
│   ├── <domain>.entity.ts              # The shared API type, plus Required<…> on fields always filled
│   ├── <domain>.invariants.ts          # Pure validation, throws BusinessException
│   └── <domain>.formulas.ts            # Pure domain logic (optional)
├── application/
│   └── *.use-case.ts                   # @Injectable, single execute()
├── infrastructure/
│   ├── http/
│   │   ├── <domain>.controller.ts
│   │   └── dto/
│   ├── persistence/
│   │   ├── supabase-<domain>.repository.ts
│   │   └── schemas/                    # Zod schemas for RPC JSONB params
│   └── mappers/
│       └── <domain>.mapper.ts          # Only for an answer that differs from the entity
└── <domain>.module.ts
```

## Layer rules

| Layer | Owns | May import | Must NOT import |
|-------|------|-----------|-----------------|
| `domain/` | Entities, invariants, formulas | `pulpe-shared`, `src/types/`, `src/common/exceptions`, `src/common/constants`, types of another module's `domain/` | `@nestjs/*`, `@supabase/*`, `zod`, sibling layers |
| `application/` | Use cases | `domain/`, `src/common/`, the repositories and adapters of its module, use cases and root services of other modules | `infrastructure/http`, `mappers`, `tools`, `scheduler` |
| `infrastructure/` | Controllers, repositories, mappers, RPC Zod schemas | All layers + frameworks | `infrastructure/` of another module, except the listed repositories |

`dependency-cruiser` enforces it (`bun run lint:arch`, in `quality`, the commit hook and CI), import cycles included. `src/test/dependency-rules.spec.ts` proves that each rule refuses what it must: extend it with the rule you add. ESLint only bans the frameworks from `domain/`.

The encryption module is stricter: everything outside it goes through `ENCRYPTION_PORT`, which hides the wrap, unwrap and recovery primitives. See [ADR-0008](../../docs/adr/0008-encryption-service-decomposition.md).

## Use case pattern

One `@Injectable` class per file, with a single `execute()` method, for an action that has a rule, a composition or a log line. When there is none, the controller calls the repository or the service. The user is an argument of `execute()`: a controller passes `@User()`, `CallToolUseCase` passes it to every MCP tool. See [ADR-0003](../../docs/adr/0003-use-case-single-execute-method.md) and [ADR-0020](../../docs/adr/0020-class-as-injection-token.md).

```typescript
@Injectable()
export class CreateBudgetLineUseCase {
  constructor(
    private readonly repo: SupabaseBudgetLineRepository,
    private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
    @InjectPinoLogger(CreateBudgetLineUseCase.name)
    private readonly logger: InfoLogger,
  ) {}

  async execute(dto: BudgetLineCreate, user: AuthenticatedUser): Promise<BudgetLine> {
    assertNameNotBlank(dto.name);
    const entity = await this.repo.insert(/* plain numbers, no encryption here */);
    await this.budgetRecalculation.recalculate([entity.budgetId]);
    this.logger.info({ operation: 'budgetLine.create', userId: user.id }, 'Budget line created');
    return entity;
  }
}
```

Use cases work with plain numbers; repositories own the encryption boundary. See [ADR-0004](../../docs/adr/0004-repos-return-decrypted-entities.md).

## Injection

A class is injected by its own type, as above: no Symbol token, no interface for a class with one implementation. Import it as a value, because NestJS reads the parameter type at start and `import type` erases it.

- A consumer that must see less than the class offers types the parameter with `Pick<Class, 'method'>` and adds `@Inject(Class)`.
- A token stays only to hide something (`ENCRYPTION_PORT`, `OAUTH_AUTHORIZATION_PORT`, and `STATEMENT_PARSER`, which hides the bank file format) or when there is no class to name (`CLOCK` is a function, `MCP_TOOLS` is a list). Those interfaces live in `domain/ports/`.

A repository lives in `infrastructure/persistence/supabase-<domain>.repository.ts`, injects `AuthenticatedSupabaseProvider` + `ENCRYPTION_PORT`, decrypts on read, encrypts on write — use cases never see ciphertext.

## Module registration

`@InjectPinoLogger(X.name)` is all it takes: `nestjs-pino` registers the provider itself, so modules declare nothing. `SupabaseModule` and `EncryptionModule` are global, imported once in `AppModule`: a feature module never imports them.

```typescript
@Module({
  imports: [BudgetModule],
  providers: [CreateBudgetLineUseCase, SupabaseBudgetLineRepository],
  controllers: [BudgetLineController],
  exports: [CreateBudgetLineUseCase],
})
export class BudgetLineModule {}
```

The authenticated Supabase client is read lazily from CLS by `AuthenticatedSupabaseProvider` (set by `AuthGuard`). Use cases never inject the client. See [ADR-0006](../../docs/adr/0006-cls-authenticated-supabase-provider.md).

## How to add a new module

1. Create the folder structure above. Mirror an existing module like `backend-nest/src/modules/budget-line/`.
2. Define entities + invariants in `domain/` (pure TS, no framework imports). An entity is the API type of `pulpe-shared`, re-exported.
3. Write the repository in `infrastructure/persistence/`. If it touches encrypted columns, inject `ENCRYPTION_PORT` and decrypt before returning entities.
4. Write use cases in `application/` (one verb per file, single `execute()`) for the actions that have a rule, a composition or a log line. Throw `BusinessException` with `ERROR_DEFINITIONS` on invariant failures. See [ADR-0005](../../docs/adr/0005-error-handling-business-exception.md).
5. Add controller(s) in `infrastructure/http/`. Use `createZodDto()` from shared schemas for request DTOs. Return the entity as is; write a function in `infrastructure/mappers/` only for an answer that differs from it.
6. If a controller calls an RPC with JSONB ciphertexts, add a strict Zod schema in `infrastructure/persistence/schemas/`. See [ADR-0007](../../docs/adr/0007-zod-rpc-payload-schemas.md).
7. Wire the module: list the use cases and the repository in `providers`, and in `exports` the use cases other modules call.
8. Run `bun run quality` (it includes `lint:arch`).

## Common layer

```
backend-nest/src/common/
├── guards/          # AuthGuard — stores user + supabase in CLS
├── decorators/      # @User(), @RequiresSignedInUser(), and the guard switches (@SkipClientKey(), ...)
├── interceptors/    # Client-key cleanup
├── middleware/      # IP blacklist, maintenance mode, response logging
├── filters/         # GlobalExceptionFilter — only place logger.error is called
├── exceptions/      # BusinessException
├── constants/       # ERROR_DEFINITIONS
├── dto/             # Error and delete responses
├── services/        # TurnstileService
├── utils/           # Functions shared by several modules
└── logger.ts        # InfoLogger type
```

## ADR index

Decisions and trade-offs live in [`docs/adr/`](../../docs/adr/README.md). Read those when changing architecture, not the rules.
