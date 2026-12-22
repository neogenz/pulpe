---
status: pending
---

# Instruction: Web : entrée du menu utilisateur et formulaire « Une idée ? Un souci ? »

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── frontend/
    ├── projects/webapp/
    │   ├── public/i18n/{fr,en,de,it}.json            ✏️ suggestion.* + navigation.suggestion keys
    │   └── src/app/
    │       ├── core/suggestion/
    │       │   ├── suggestion-api.ts                  ✅ postVoid$('/suggestions', body, suggestionCreateSchema), version from CURRENT_APP_VERSION
    │       │   └── suggestion-api.spec.ts             ✅ AC20
    │       └── layout/
    │           ├── main-layout.ts                     ✏️ page-tour-button moved above settings-link; suggestion-button right after settings-link, then the divider and about-button; @if (!isDemoMode()); opens the dialog with the clean route
    │           ├── suggestion-dialog.ts               ✅ header, 3 chips, textarea, send
    │           └── suggestion-dialog.spec.ts          ✅ AC15-AC19, AC21, AC27
    └── e2e/tests/features/suggestion.spec.ts          ✅ AC13, AC14
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `pnpm build:shared`; TestBed with `provideTranslocoForTest()`, mocked `ApiClient`, real `AnalyticsService` over `createMockPostHogService()`, mocked `MatSnackBar`, `MatDialogRef`; e2e `authenticatedPage` + `page.route('**/suggestions')` | ready | system |
| Happy path | open user menu, click « Une idée ? Un souci ? », pick « Une idée », type, Envoyer, API 201 | dialog closes, snackbar « Merci ! Ton message est bien arrivé. Je te réponds par e-mail. », `suggestion_sent` `{ category: 'idea' }` | browser |
| Edge case  | menu order, on the dashboard (where `page-tour-button` shows) | `settings-link` → `suggestion-button` → `about-button`, `page-tour-button` before `settings-link` | browser |
| Edge case  | demo mode | no `suggestion-button` in the DOM | browser |
| Edge case  | text `"   "` / `"a"` / 2001st char | Envoyer disabled / enabled / not accepted | browser |
| Edge case  | chips idea → problem → problem | problem only, then none selected | browser |
| Edge case  | API 500 or network error | dialog stays open, text and chip kept, « Ton message n'est pas parti. Réessaie. » | browser |
| Edge case  | API 429 | « Tu as déjà envoyé 5 messages aujourd'hui. Réessaie demain. » | browser |
| Edge case  | diagnostics off | no event captured, POST still sent | browser |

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

### `1)` API service

> One call, body built from the shared schema.

1. `SuggestionApi.send({ category?, message, screen })` adds `platform: 'web'` and `appVersion` (`CURRENT_APP_VERSION`), validates with `suggestionCreateSchema`.

### `2)` Dialog

> Copy the structure of `feedback-dialog.ts` without touching it.

1. Header text, three `mat-chip-option` (or the house chip if `ui/` has one) with `aria-pressed`, none selected, tap again deselects.
2. Textarea `maxlength` by code points (2000), Envoyer disabled while `message().trim()` is empty, `pulpe-loading-button`.
3. Success: close, snackbar success text. Failure: keep text and category, `pulpe-error-alert` with the failure text, or the limit text when `ApiError` status is 429.
4. `analytics.captureEvent(ANALYTICS_EVENTS.SUGGESTION_SENT, { category })` after 201; `AnalyticsService` drops it when diagnostics are off (`core/analytics/analytics.ts:56`), proven in the dialog spec through the mocked `PostHogService`.

### `3)` Menu entry

> Between « Paramètres » and « À propos », hidden in demo.

1. `<button mat-menu-item data-testid="suggestion-button">` under `@if (!isDemoMode())`, title and subtitle. Move `page-tour-button` (page-contextual) above `settings-link` so nothing sits between « Paramètres », the new entry and « À propos » (the divider stays before « À propos »).
2. Opens the dialog with `screen` = current route without query or fragment (reuse the layout's `#currentRoute` cleaning).

### `4)` Texts

> fr, en, de, it in the same change.

1. Keys `navigation.suggestion`, `navigation.suggestionSubtitle`, `suggestion.{title,intro,categoryIdea,categoryProblem,categoryQuestion,messageLabel,send,cancel,sent,error,limit}`; fr text exactly as the ticket.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `ng test --include "**/suggestion-api.spec.ts"`: body has `platform: 'web'`, build version, route without query (AC20) |
| 2 | `ng test --include "**/suggestion-dialog.spec.ts"`: AC15, AC16, AC17, AC18, AC19, AC21, AC27 (fr strings equal the ticket) |
| 3 | `pnpm exec playwright test e2e/tests/features/suggestion.spec.ts`: AC13 order of `data-testid`, AC14 absent in demo |
| 4 | `catalog-parity.spec.ts` green, `pnpm test:lexicon` green (AC26); `pnpm test`, `pnpm lint`, `pnpm build` green |
