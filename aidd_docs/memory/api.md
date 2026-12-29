# API

## Style
- NestJS REST controllers expose URI-versioned `/api/v1`; `/health` is unprefixed. Routes live under module `infrastructure/http/`.

## Resources
- One folder per resource in `backend-nest/src/modules/`, its routes in `*.controller.ts`.

## Contracts
- Global Zod request validation; shared wire schemas/error codes live in `pulpe-shared`, while RPC validation stays module-local.
- Errors are normalized by `global-exception.filter.ts`; success envelopes are mostly `{ success, data }` but not universal.
- Runtime Swagger is available outside production-like environments at `/docs`; no checked-in OpenAPI file.
- API timestamps are UTC instants. Calendar-only business dates use `formatBusinessCalendarDate` in `Europe/Zurich`; see `backend-nest/src/common/utils/business-calendar-date.ts`.

## Accepted API limitations

These two existing behaviors are accepted. Raise a review finding only if a change introduces a new failure or makes either limitation worse.

- **Savings goal history.** `GET /api/v1/savings-goals/:id/contributions` can omit entries beyond 1,000 linked forecasts or 1,000 transactions on a single forecast (`findContributions`). This exception applies only to the history. Balances, withdrawal limits and deletion previews still require all relevant rows.
- **Currency conversion.** When the client and server have different rates, `CurrencyService.overrideExchangeRate` stores the server rate and keeps the amount the client already converted. The recorded rate can therefore differ from the rate used to calculate that amount.
