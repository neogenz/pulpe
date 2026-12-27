---
description: Mandatory Zod-based API contracts for all NestJS endpoints
paths:
  - "backend-nest/src/modules/**/*.controller.ts"
---

# API Contracts — Zod DTOs (Mandatory)

## Rule

**Every** controller endpoint **MUST** use Zod-based DTOs for request bodies and response types. Inline `body: { ... }` type annotations are **forbidden**.

## How It Works

```
shared/schemas.ts → createZodDto (nestjs-zod) → Controller @Body() dto
```

1. **Define schemas** in `shared/schemas.ts` (single source of truth)
2. **Export** the schema from `shared/schemas.ts`, and its inferred type for a request; `shared/index.ts` re-exports whole modules (`export *`)
3. **Create DTO class** in `backend-nest/src/modules/[domain]/infrastructure/http/dto/[domain]-swagger.dto.ts`
4. **Use DTO** in controller with `@Body() dto: MyRequestDto`
5. **Name the response DTO twice**: in `@ApiResponse({ type: MyResponseDto })` and in the return type `Promise<MyResponseDto>`. Nothing checks a response at run time, so the return type is the only check of what the controller answers

## Schema Naming Convention

```typescript
// Request: [domain][Action]RequestSchema
export const encryptionValidateKeyRequestSchema = z.object({ ... });
export type EncryptionValidateKeyRequest = z.infer<typeof encryptionValidateKeyRequestSchema>; // only when code names it

// Response: [domain][Action]ResponseSchema
export const encryptionChangePinResponseSchema = z.object({ ... });
```

A response gets no `XResponse` type by default: controllers use the DTO class, and the web and Android `ApiClient` infer the type from the schema they are given. Add one only when code outside a controller names the envelope (a mapper, a use case, a store, a fixture).

## DTO Naming Convention

```typescript
// Request DTO: [Domain][Action]RequestDto
export class EncryptionChangePinRequestDto extends createZodDto(encryptionChangePinRequestSchema) {}

// Response DTO: [Domain][Action]ResponseDto
export class EncryptionChangePinResponseDto extends createZodDto(encryptionChangePinResponseSchema) {}
```

A deletion answers `DeleteResponseDto` (`common/dto/response.dto.ts`), whatever the domain.

## Controller Usage

```typescript
// CORRECT — Zod DTO with Swagger type
@ApiResponse({ status: 200, type: ChangePinResponseDto })
async changePin(@Body() body: ChangePinRequestDto): Promise<ChangePinResponseDto> { ... }

// WRONG — inline type, no validation, no Swagger schema
async changePin(@Body() body: { oldKey: string; newKey: string }): Promise<{ success: boolean }> { ... }
```

## Checklist for New Endpoints

- [ ] Schema defined in `shared/schemas.ts`
- [ ] Schema exported from `shared/schemas.ts`
- [ ] `shared` rebuilt (`pnpm build:shared`)
- [ ] DTO class in `modules/[domain]/infrastructure/http/dto/[domain]-swagger.dto.ts`
- [ ] Controller uses DTO class for `@Body()`
- [ ] `@ApiResponse` includes `type: ResponseDto`, and the method returns `Promise<ResponseDto>`

## Why

- `ZodValidationPipe` (global) auto-validates request bodies
- Swagger docs auto-generated from Zod schemas
- No `@ApiParam` for a plain path parameter: Nest already lists every `@Param('x')` in the document
- Frontend and backend share the same contract via `pulpe-shared`
- Type safety end-to-end: schema → DTO → controller → use case
