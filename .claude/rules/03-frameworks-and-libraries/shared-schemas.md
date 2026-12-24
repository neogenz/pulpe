---
description: Shared Zod schemas — single source of truth for API contracts
paths:
  - "shared/**/*.ts"
  - "backend-nest/**/dto/**/*.ts"
  - "frontend/**/api/**/*.ts"
  - "frontend/**/*-api.ts"
---

# Shared Schemas (pulpe-shared)

## Purpose

`shared/` is the single source of truth for HTTP contracts shared by clients and the backend.
Persistence-only RPC schemas stay module-local in the backend.

## Stack

- **Zod 4** (`4.6.6`) — top-level validators
- **ESM** with `moduleResolution: "NodeNext"`
- Consumed locally as the `pulpe-shared` workspace package; it is not published

## Zod 4 Syntax (CRITICAL)

```typescript
// ALWAYS: Zod 4 top-level validators
z.uuid();
z.email();
z.url();
z.iso.datetime({ offset: true });
z.iso.date();

// NEVER: deprecated method chaining
z.string().uuid(); // Zod 3 — DO NOT USE
z.string().email(); // Zod 3 — DO NOT USE
```

## Schema Naming

```typescript
// Entity schema (DB read)
export const budgetSchema = z.object({ ... });
export type Budget = z.infer<typeof budgetSchema>;

// Create schema (user input)
export const budgetCreateSchema = z.object({ ... });
export type BudgetCreate = z.infer<typeof budgetCreateSchema>;

// Update schema (partial)
export const budgetUpdateSchema = budgetCreateSchema.partial();
export type BudgetUpdate = z.infer<typeof budgetUpdateSchema>;

// Response wrapper
export const budgetResponseSchema = z.object({
  success: z.literal(true),
  data: budgetSchema,
});
```

## Numeric Types from Supabase

Supabase return `numeric` columns as strings. Pick coercion by column role:

### Standard amounts — `z.coerce.number()`

Amount columns where malformed input fail elsewhere (encryption, domain checks):

```typescript
// Supabase numeric(12,2) comes as string "1234.56"
amount: z.coerce.number();
target_amount: z.coerce.number();
ending_balance: z.coerce.number();
```

### High-precision FX / sensitive numeric wire — narrow union (NEVER `z.coerce.number()`)

For `exchange_rate` + columns where wire value must be exactly `string | number` (PUL-114). `z.coerce.number()` apply JS `Number(...)` semantics — `true` coerce to `1`, `["1.2"]` coerce to `1.2`. Both pass `.positive()` + persist as valid financial values.

Use canonical helpers in `shared/schemas.ts`:

```typescript
exchangeRate: exchangeRateWire.nullable().optional(); // read path
exchangeRate: exchangeRateWirePositive.optional(); // create path
```

An amount that carries FX metadata spreads `...fxReadShape` or `...fxWriteShape` (currencies and rate) instead of repeating these fields.

Defined as `z.union([z.number(), z.string().transform(...)])` — boolean + array inputs rejected at schema boundary. Tests: `shared/src/exchange-rate-coercion.spec.ts`.

**Rule of thumb:** column stores multiplier/rate/ratio (FX, yield, coefficient) → narrow wire pattern. Column stores amount (validated downstream) → `z.coerce.number()` fine.

## ESM Import Rule

```typescript
// CORRECT — .js extension required for ESM
import { BudgetFormulas } from "./budget-formulas.js";

// WRONG — causes ERR_MODULE_NOT_FOUND in production
import { BudgetFormulas } from "./budget-formulas";
```

## Backend Usage (createZodDto)

```typescript
import { createZodDto } from 'nestjs-zod';
import { budgetCreateSchema } from 'pulpe-shared';

export class BudgetCreateDto extends createZodDto(budgetCreateSchema) {}

// In controller — auto-validated by ZodValidationPipe
@Post()
async create(@Body() dto: BudgetCreateDto) { ... }
```

## Frontend Usage (ApiClient)

```typescript
import { budgetSchema, type Budget } from "pulpe-shared";

// ApiClient validates responses with Zod schema
this.apiClient.get<Budget>("/budgets/123", budgetSchema);
```

## Build Order

```bash
pnpm build:shared    # MUST run before frontend or backend
```

Turborepo handle auto with `pnpm dev` or `pnpm build`.

## Rules

- **Always** use Zod 4 top-level validators (`z.uuid()`, not `z.string().uuid()`)
- **Always** infer types with `z.infer<>` — never write manual TypeScript interfaces
- **Always** use `z.coerce.number()` for amount columns (`amount`, `ending_balance`, `target_amount`)
- **Never** use `z.coerce.number()` for `exchange_rate` or high-precision FX wire fields — use `exchangeRateWire` / `exchangeRateWirePositive` from `schemas.ts` (PUL-114)
- **Always** use `.js` extension in imports (ESM requirement)
- **Always** build shared before other packages after schema changes
- **Always** add JSDoc comments for business rules on schemas
- **Never** import from frontend or backend (shared is dependency-free)
- **Never** create duplicate type definitions — schema IS the type
- A RESPONSE field that is optional only because of deploy order becomes required once production sends it (never a request field: installed apps omit it)

## Frontend form usage

See `frontend-form-schemas.md` for how a form builds the shared type, the strict rule, and ApiClient requestSchema.
