---
status: pending
---

# Instruction: Android : ligne « Une idée ? Un souci ? » et feuille d'envoi

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── android/src/
    ├── app/(main)/(tabs)/(home)/settings/index.tsx     ✏️ first row of the support section, testID settings-suggestion, Notice for success
    ├── core/api/endpoints.ts                          ✏️ suggestions: "/suggestions"
    ├── core/observability/product-events.ts           ✏️ captureSuggestionSent(category?)
    ├── core/i18n/catalogs/{fr,en,de,it}.json          ✏️ settings.account.rows.suggestion + settings.suggestion.*
    ├── features/account/settings-support.spec.tsx     ✅ AC24, AC32 (outside src/app, which Expo Router would bundle as a route)
    └── features/suggestion/
        ├── suggestion-api.ts                          ✅ api.postVoid(ENDPOINTS.suggestions, body, suggestionCreateSchema)
        ├── components/suggestion-sheet.tsx            ✅ FormModal, FilterChip ×3, TextInput, Button
        └── components/suggestion-sheet.spec.tsx       ✅ AC25, AC27
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `pnpm build:shared`; Jest mocks of `suggestion-api`, `analytics-client`, `locale-store` as in `feedback-sheet.spec.tsx` | ready | system |
| Happy path | open from settings, pick a chip, type, Envoyer, API resolves | sheet closes, `onSent` shows the success Notice, `captureEvent('suggestion_sent', { category })`, body has `platform: "android"`, `screen: "settings"`, app version | system |
| Edge case  | support rows order | `settings-suggestion`, `settings-faq`, `settings-feedback`, `settings-rate-app`, `settings-whats-new` | system |
| Edge case  | `"   "` / `"a"` / 2001st code point | disabled / enabled / not accepted | system |
| Edge case  | chips idea → problem → problem | problem, then none | system |
| Edge case  | API rejects (offline, 500) | sheet open, text and chip kept, failure text | system |
| Edge case  | `ApiError` status 429 | limit text | system |

## Wireframe

```txt
┌──────────────────────────────────────────────┐
│ (1) Title · close                            │
│ (2) Header from Maxime                       │
├──────────────────────────────────────────────┤
│ (3) [ Une idée ] [ Un problème ] [ Une question ] │
│ (4) ┌──────────────────────────────────────┐ │
│     │ multi-line message                   │ │
│     └──────────────────────────────────────┘ │
│ (5) error text                               │
├──────────────────────────────────────────────┤
│ (6) [ Envoyer ]                              │
└──────────────────────────────────────────────┘
```

1. Title « Une idée ? Un souci ? » and the platform's close or cancel.
2. « Maxime, créateur de Pulpe. Je lis chaque message et je te réponds par e-mail. »
3. Three optional toggle chips, none selected.
4. Required message, 2000 code points at most.
5. Failure or daily-limit text, hidden by default.
6. Send, disabled while the trimmed message is empty.

## Tasks to do

### `1)` API and event

> Same patterns as the feedback feature, separate files.

1. `ENDPOINTS.suggestions`, `sendSuggestion(body)`.
2. `captureSuggestionSent(category?)` in `product-events.ts` (consent enforced by the SDK opt-out wired in `core/observability/analytics.ts`, `useDiagnosticsConsent.subscribe` → `optOut`).

### `2)` Sheet

> Mounted only while open, like `FeedbackSheet`.

1. `FormModal` + header + three `FilterChip` (toggle, none selected) + `TextInput` capped at 2000 code points + `Button` disabled on empty trimmed text.
2. `useMutation`: success → `hapticSuccess()`, `captureSuggestionSent`, `onSent()`; error → `FieldError` with failure text, or limit text when `isApiError(e) && e.status === 429`.

### `3)` Settings row

> First row of the support section.

1. `SettingsRow testID="settings-suggestion"` before FAQ, title and description; add `testID` to FAQ (`settings-faq`) and What's new (`settings-whats-new`) so AC24 can assert the order.
2. Success `Notice` held by the settings screen.

### `4)` Texts

> fr, en, de, it.

1. Keys in the four catalogs; fr exactly as the ticket.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | sheet spec asserts the POST body and the event payload without text (AC25, AC21 rules) |
| 2 | `pnpm exec jest src/features/suggestion --coverage=false`: AC15-AC19 rules, AC27 fr strings |
| 3 | settings spec asserts the five testIDs in order (AC24), and that « Donner mon avis » still mounts `FeedbackSheet` and « Noter Pulpe » still opens `APP_URLS.playStoreReview` (AC32: no test covered them before) |
| 4 | `catalog-parity.spec.ts` green; `cd android && pnpm test` (coverage thresholds), `pnpm lint`, `pnpm type-check` green |
