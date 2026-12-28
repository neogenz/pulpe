---
description: NestJS backend module architecture, 3-layer Clean Architecture, dependency rule, and injection by class
paths:
  - "backend-nest/src/**/*.ts"
---

# NestJS Architecture

The backend uses a 3-layer Clean Architecture per module. See full details in `backend-nest/docs/ARCHITECTURE.md`.

## Module Structure

Each domain in `src/modules/[domain]/`:

```
[domain]/
├── domain/
│   ├── [domain].entity.ts         # The shared API type, plus Required<…> on fields always filled
│   ├── [domain].invariants.ts     # Pure validation (throws BusinessException)
│   └── [domain].formulas.ts       # Pure domain logic (optional)
├── application/
│   └── *.use-case.ts              # @Injectable, single execute() method
├── infrastructure/
│   ├── http/
│   │   ├── [domain].controller.ts
│   │   └── dto/
│   ├── persistence/
│   │   ├── supabase-[domain].repository.ts
│   │   └── schemas/               # Zod for RPC JSONB params
│   └── mappers/                   # Only for an answer that differs from the entity
│       └── [domain].mapper.ts
└── [domain].module.ts
```

## Layer Responsibilities

| Layer | Owns | May import | Must NOT import |
|-------|------|-----------|-----------------|
| **domain/** | Entities, invariants, formulas | `pulpe-shared`, `src/types/`, `src/common/exceptions`, `src/common/constants`, the helpers of `src/common/utils`, types of another module's `domain/` | `@nestjs/*`, `@supabase/*`, `zod`, other layers |
| **application/** | Use cases (`@Injectable`) | `domain/`, `src/common/`, the repositories and adapters of its module, use cases and root services of other modules | `infrastructure/http`, `mappers`, `tools`, `scheduler` |
| **infrastructure/** | Controllers, repos, mappers, Zod RPC schemas | All layers + frameworks | `infrastructure/` of another module, except the listed repositories |

## Dependency Rule

`domain/` imports no other layer, `application/` never imports an entry point, and no import
goes round in a circle. Enforced by `bun run lint:arch` (dependency-cruiser), part of
`bun run quality`, of the commit hook and of CI.

## Injection and Cross-module Communication

Inject a class by its own type, with a value import (`import type` breaks NestJS at start). No
Symbol token and no interface for a class with one implementation. See
[ADR-0020](../../../docs/adr/0020-class-as-injection-token.md).

Another module's use cases are its front door: import the class, call it, and add it to the
`exports` of its NestJS module. Its `infrastructure/` is private, except the repositories listed in
`backend-nest/.dependency-cruiser.cjs`. Import its domain types too, never a copy of them.

```typescript
constructor(
  private readonly budgetRecalculation: RecalculateBudgetBalancesUseCase,
  // Only when the consumer must see less than the class offers:
  @Inject(SupabaseBudgetRepository)
  private readonly horizon: Pick<SupabaseBudgetRepository, 'periodsOutsideInterval'>,
) {}
```

A token stays only to hide something (`ENCRYPTION_PORT`), or when there is no class to name (a
function like `CLOCK`, a list like `MCP_TOOLS`).

## Use Case Pattern

Write a use case for a rule, a composition or a log line. When the action is one repository or service
call with none of these, the controller makes the call. The user is an argument of `execute()`: a
controller passes `@User()`, and `CallToolUseCase`, the only use case that reads the session, passes it
to every MCP tool.

Use cases work with plain numbers — repositories own the encryption boundary (decrypt on read, encrypt on write). Use cases never inject `ENCRYPTION_PORT` for read paths. See [ADR-0004](../../../docs/adr/0004-repos-return-decrypted-entities.md).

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
    const entity = await this.repo.insert(dto);  // plain numbers in, decrypted entity out
    await this.budgetRecalculation.recalculate([entity.budgetId]);
    this.logger.info({ operation: 'budgetLine.create', userId: user.id }, 'Budget line created');
    return entity;
  }
}
```

## Module Pattern

`@InjectPinoLogger(X.name)` is all it takes: `nestjs-pino` registers the provider itself, so modules declare nothing.
`SupabaseModule` and `EncryptionModule` are global, imported once in `AppModule`: a feature module never imports them.

```typescript
@Module({
  imports: [BudgetModule],
  providers: [CreateBudgetLineUseCase, SupabaseBudgetLineRepository],
  controllers: [BudgetLineController],
  exports: [CreateBudgetLineUseCase],
})
export class BudgetLineModule {}
```

## AuthenticatedSupabaseClient

`AuthGuard` stores user + Supabase client in CLS. Repositories inject `AuthenticatedSupabaseProvider` and read `.client`. Use cases inject repositories, never the Supabase client.

## Rules

- Domain layer: pure TypeScript, zero framework imports
- Application layer: use cases only, no import of a controller, mapper, MCP tool or scheduled job
- An entity is the API type of `pulpe-shared` (`export type { Budget } from 'pulpe-shared'` in `domain/`, plus `Required<…>` on the fields a read always fills). A controller returns it as is: `{ success: true, data: entity }`
- One decoder per table turns a decrypted row into the entity: `src/common/utils/row-decoders.ts` for tables read by several repositories, the repository's `toEntity` otherwise. List every field by hand: there is no response filter, so a spread row would send its internal columns to the client
- The write side mirrors it: the input types of a repository derive from the shared `Create` and `Update` types (`ClearableFx<…>` when null clears a currency field), the use case spreads the DTO and replaces only what a rule decides, and the repository lists the columns once inside `definedOnly({ … })` (`src/common/utils/row-encoders.ts`)
- `infrastructure/mappers/` holds plain functions for the answers that differ from the entity (sparse list, month details, export). Controllers call them, never use cases
- A controller asks for a signed-in user with `@RequiresSignedInUser()` (`AuthGuard`, plus its 401 and 500 in the API doc). `app.module.spec.ts` lists the public ones
- Encryption columns (`amount`, `target_amount`, `ending_balance`) are stored as ciphertext text. Repositories decrypt on read and encrypt on write internally via `ENCRYPTION_PORT`. Use cases see plain numbers only.
- RPC calls with JSONB params containing ciphertexts: strict Zod schema in `infrastructure/persistence/schemas/`, consumed by the repository (not by use cases)
- Full architecture overview: [`backend-nest/docs/ARCHITECTURE.md`](../../../backend-nest/docs/ARCHITECTURE.md). Decisions and trade-offs: [`docs/adr/`](../../../docs/adr/README.md)
