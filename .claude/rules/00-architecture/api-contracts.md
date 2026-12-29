---
description: API contracts — shared Zod schemas, NestJS DTOs, and what a change breaks for installed clients
paths:
  - "shared/**/*.ts"
  - "backend-nest/src/**/*.controller.ts"
  - "backend-nest/src/**/dto/**/*.ts"
  - "frontend/**/api/**/*.ts"
  - "frontend/**/*-api.ts"
---

# API contracts

`shared/schemas.ts` is the single source of every HTTP contract: the backend validates with it, the web and Android read answers with it, iOS mirrors it by hand. Persistence-only RPC schemas stay in the module that owns them (`infrastructure/persistence/schemas/`).

## Add an endpoint

```
shared/schemas.ts → createZodDto → @Body() dto → use case or repository
```

```typescript
// shared/schemas.ts — index.ts re-exports the whole file
export const tagCreateSchema = z.strictObject({
  name: z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH), // trim first, or « » passes min(1)
});
export type TagCreate = z.infer<typeof tagCreateSchema>;
export const tagResponseSchema = createSuccessResponse(tagSchema);

// modules/tag/infrastructure/http/dto/tag-swagger.dto.ts
export class TagCreateDto extends createZodDto(tagCreateSchema) {}
export class TagResponseDto extends createZodDto(tagResponseSchema) {}

// tag.controller.ts — @Controller({ path: 'tags', version: '1' })
@ApiResponse({ status: 201, type: TagResponseDto })
async create(@Body() dto: TagCreateDto): Promise<TagResponseDto> { ... }
```

- A body is always a DTO class, never an inline `body: { ... }` type: `ZodValidationPipe` (global) validates only a DTO, and the API doc is built from it.
- Name the response DTO twice, in `@ApiResponse` and in `Promise<…>`. Nothing checks an answer at run time: the return type is the only check of what the controller sends.
- A deletion answers `DeleteResponseDto` (`common/dto/response.dto.ts`), whatever the domain.
- No `@ApiParam` for a plain path parameter: Nest already lists every `@Param('x')`.
- On the web, `this.#api.get$(url, tagResponseSchema)` checks the answer and infers its type. What a form sends: `frontend-form-schemas.md`.
- Types come from `z.infer<>`, never written by hand. A response gets no `XResponse` type unless code outside a controller names the envelope (a mapper, a store, a fixture).

## Add a field

To an account, a goal, a forecast… The example to copy is `holdingAccountId`, a field of an account (`asset`):

1. Stored: a migration (`20261203120000_holding_account.sql`; `supabase.md`), then `bun run generate-types:local`. Only `asset` and `asset_transfer` grant `UPDATE` column by column: without its `GRANT UPDATE (<column>)`, the database refuses every later change of the field.
2. `shared/schemas.ts`: the read schema, and the create and update schemas when a client sends it.
3. The API: the use cases and the mapping in the repository. An amount is encrypted there (`encryption-backend.md`). A field optional only for deploy order is `Required<Pick<…>>` in the module's entity (`asset.entity.ts`), or a mapping that forgets it compiles.
4. Each app that shows it: the form and its texts (`frontend-form-schemas.md`, `transloco-i18n.md`), `android/src`, and on iOS the model in `Domain/Models`.

## Write a schema

- Zod 4 top-level validators: `z.uuid()`, `z.email()`, `z.iso.datetime({ offset: true })`, never `z.string().uuid()`.
- **Request schemas are strict** (`z.strictObject`), so an unknown key answers 400. **Read schemas are loose**: a server can add a field without breaking an installed app.
- A number in a body or an answer is `z.number()`. `z.coerce.number()` is for query parameters, which are text: it turns `true` into 1, `["1.2"]` into 1.2 and `null` into 0, all accepted as amounts. Older read schemas still coerce their amounts: leave them, do not copy them.
- An amount in a foreign currency spreads `...fxReadShape` or `...fxWriteShape` instead of repeating the currencies and the rate (tests: `shared/src/exchange-rate-coercion.spec.ts`).
- A response field that is optional only because of deploy order becomes required once production sends it. A request field never does: installed apps omit it.
- A business rule on a schema gets a JSDoc line.
- `shared` imports nothing from the apps, and its relative imports end in `.js`: Node refuses them without it.
- After a schema change, `pnpm build:shared` before running a package's own script; Turborepo does it for the root scripts.

## Change a contract

| Change | Breaks installed clients? |
|---|---|
| Add an optional request field, add a response field | No |
| Loosen a validator, required → optional in a request | No |
| Rename a field | **Yes** |
| Remove a response field, or make it optional or null | **Yes** |
| Remove a request field | **Yes** when the schema is strict: older clients still send it |
| `z.object` → `z.strictObject`, tighter validator, optional → required in a request | **Yes** |
| Change a type, a URL or a verb | **Yes** |
| Change a status or an error code | Risk: clients match on them |

For every **Yes** and every risk:

1. **Look at each deployed client**, field by field.

   | Client | Where its contract is |
   |---|---|
   | Web | `git grep 'inject(ApiClient)' -- frontend/projects/webapp/src/app` |
   | iOS, App Store | `ios/Pulpe/Domain/Models` **at the tag** of each version still accepted (floor `MIN_IOS_VERSION`) |
   | iOS, TestFlight | the same files, at the commit of the build |
   | Android, closed test | `android/src`; an installed version keeps the copy of `pulpe-shared` it was built with |
   | Connected assistants | the tools of `backend-nest/src/modules/mcp` |

   ```bash
   # the last release that carries an iOS version: iosVersion in landing/data/releases.json (1.14.2 → v0.67.0)
   git grep -nw "<field>" v0.67.0 -- ios/Pulpe
   ```

   The current iOS models declare only the fields the app reads, so a field absent today can still be required by an installed version.

2. **Choose a strategy.**
   - **Compatible** (preferred): add the new field beside the old one, read both, mark the old one `@deprecated`, remove it once no accepted version needs it.
   - **New version of the endpoint**: `/v2/...`, while `/v1/...` keeps answering.
   - **Released together**: only when no installed client has the feature. Check it with `git branch -r --contains <sha>`, do not assume it.

3. **After the merge, watch for 7 days**: PostHog errors and backend logs for `ZodValidationException`, `unrecognized_keys` and unusual 400 answers.

Making a schema strict, or a validator tighter, also needs a check that no server code adds a key before the validation.
