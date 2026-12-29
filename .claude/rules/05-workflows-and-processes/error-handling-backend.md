---
description: Backend errors and logs — throw BusinessException or queryFailed, one place logs
paths:
  - "backend-nest/**/*.ts"
---

# Errors and Logs (Backend)

## Throw or log, never both

- Services, use cases and repositories **throw**. `GlobalExceptionFilter` alone calls `logger.error`, once per error, with the whole chain of causes.
- They inject `InfoLogger` (`@common/logger`), which has no `error` nor `fatal`: logging a failure instead of throwing it does not compile.
- Only infrastructure that cannot throw to the filter (guards, middleware, the filter itself) injects the full `PinoLogger`.
- Why: `docs/adr/0005-error-handling-business-exception.md`.

## Which one to throw

| Situation | Throw |
|-----------|-------|
| The database refused a query, or an insert or RPC came back without its row | `queryFailed(definition, error, { operation, entityId }, details?)` |
| A business rule refuses, no row has this id (read or updated), or something else failed | `new BusinessException(definition, details?, loggingContext?, { cause })` |

Never throw `BadRequestException`, `NotFoundException` or another Nest exception: clients branch on `code`.

- `definition`: an entry of `ERROR_DEFINITIONS` (`@common/constants/error-definitions`): message and HTTP status. A new error is a new entry there. Its name is the code the client receives, `TAG_NOT_FOUND` gives `ERR_TAG_NOT_FOUND`, so renaming an entry breaks the installed apps (`error-definitions.spec.ts` checks the codes that iOS and the web read). A code goes in `shared/src/error-codes.ts` only when a TypeScript client compares it.
- `details`: sent to the client and used in the message. Only ids and names the client already knows.
- `loggingContext`: logs only. `operation` first, then the ids that are not in the URL, `severity` and `partialFailure`. Leave out what the filter already logs: `userId`, `requestId`, `method`, `url`, `errorCode`. Give `userId` only where no signed-in request exists (demo, scheduled jobs, encryption).
- `cause`: the original error, always, as soon as there is one. Its database code is logged as `causeCode`. Never copy the error into the context.

## Reading a row

A database failure is not a "not found": the first is a 500 that raises an alert, the second a 404. `requireRow` (`@common/exceptions/require-row`) throws one or the other.

```typescript
const answer = await this.supabaseProvider.client
  .from('monthly_budget')
  .select('*')
  .eq('id', id)
  .maybeSingle();
const row = requireRow(answer, id, {
  failed: ERROR_DEFINITIONS.BUDGET_FETCH_FAILED,
  missing: ERROR_DEFINITIONS.BUDGET_NOT_FOUND,
  operation: 'getBudget',
});
```

Updates, whose refusals have their own codes, and `.single()` reads, where a missing row is itself an error, keep their checks by hand.

Every id in a new route takes `ParseUUIDPipe`. Without it a malformed id reaches Postgres, which refuses it (`22P02`), and the client gets a 500 for its own mistake. The controllers of budget lines, transactions, savings goals and tags still lack it: adding it there turns that 500 into a 400, a change to announce.

## Translating a database refusal

Compare `error.code` (`23505`, `23503`, `P0001`), never the code inside `message`. The helpers in `@common/utils` already translate the shared refusals: `throwIfLineWriteRefused` (concurrent write, id already taken, refused link), `throwIfRetryableConflict`, `throwIfAssetLinkRefused`, `linkTags`, `updateTaggedEntity`. For a refusal of its own, test the text our SQL raises (`P0001`) with `isRaised(error, 'Tag access denied')` and a refused tag with `isTagRefused(error)`. `parseRpcPayload` checks what an RPC takes or returns.

```typescript
if (error?.code === '23505') {
  throw queryFailed(
    ERROR_DEFINITIONS.TAG_ALREADY_EXISTS,
    error,
    { operation: 'tag.create' },
    { name },
  );
}
```

## Logging what did not fail

Inject the logger with `@InjectPinoLogger(MyService.name) private readonly logger: InfoLogger`; modules declare nothing. The object goes first, the message second, in English.

```typescript
this.logger.info({ operation: 'budget.create', userId, budgetId }, 'Budget created');
```

| Level | Use |
|-------|-----|
| `error` | the filter and infrastructure only |
| `warn` | degraded but handled, with the error under `err` |
| `info` | business operations worth keeping |
| `debug`, `trace` | development detail |

## Privacy

- Never log amounts, labels typed by a user, emails, tokens, keys, request bodies or raw provider answers. The masking (field names in `src/common/utils/log-anonymization.ts`, headers in `src/app.module.ts`) is a second line of defence, not a permission. `src/test/redaction.spec.ts` is its executable contract.
- `DEBUG_HTTP_FULL=true` adds HTTP detail on preview. Production ignores it.
