---
status: pending
---

# Instruction: iOS : ligne « Une idée ? Un souci ? » dans Compte et feuille d'envoi

## Architecture projection

> Tree of the final files from the project root, each folder ending in `/`. ✅ create · ✏️ modify · ❌ delete

```txt
.
└── ios/
    ├── Pulpe/
    │   ├── Core/Network/Endpoints.swift                 ✏️ case suggestion → POST /suggestions
    │   ├── Core/Network/APIError.swift                  ✏️ "ERR_SUGGESTION_DAILY_LIMIT" → .rateLimited
    │   ├── Domain/Models/Suggestion.swift               ✅ SuggestionCategory, SuggestionSubmission (Codable)
    │   ├── Domain/Services/SuggestionService.swift      ✅ requestVoid(.suggestion, body:)
    │   ├── Features/Account/AccountView.swift           ✏️ first row of « Aide », id openSuggestion, sheet
    │   ├── Features/Account/SuggestionSheet.swift       ✅ view + SuggestionViewModel + SuggestionDependencies
    │   ├── App/PreferencesUITestHarness.swift           ✏️ sets a succeeding `suggestionDependencies` in the environment when UITEST_SUGGESTION=1
    │   └── Resources/Localizable.xcstrings              ✏️ fr keys with en, de, it
    ├── PulpeTests/
    │   ├── Features/Account/SuggestionViewModelTests.swift  ✅ AC23 (AC15-AC19, AC21 rules)
    │   └── Domain/Services/SuggestionServiceTests.swift     ✅ path, method, body (platform ios, screen account)
    └── PulpeUITests/
        ├── AccountHelpOrderUITests.swift                ✅ AC22
        └── SuggestionUITests.swift                      ✅ AC23 successful send
```

## Test Scope

| Scenario   | Action | Observable outcome | Actor |
| ---------- | ------ | ------------------ | ----- |
| Setup      | `xcodegen generate --use-cache`; view model with injected `SuggestionDependencies` and pinned app version; UI harness `UITEST_LANGUAGE_SETTINGS` + `UITEST_FEEDBACK=1` | ready | system |
| Happy path | tap « Une idée ? Un souci ? », choose « Une question », type, Envoyer | sheet closes, toast « Merci ! Ton message est bien arrivé. Je te réponds par e-mail. », `suggestionSent` `{category: "question"}`, body `platform: "ios"`, `screen: "account"` | system |
| Edge case  | « Aide » order | openSuggestion, FAQ, openFeedback, rateOnAppStore, Nouveautés | system |
| Edge case  | `"   "` / `"a"` / 2001st scalar | disabled / enabled / truncated to 2000 | system |
| Edge case  | chips idea → problem → problem | problem, then none | system |
| Edge case  | thrown network or server error | sheet stays, text and chip kept, failure text | system |
| Edge case  | `.rateLimited` | limit text | system |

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

### `1)` Model, endpoint, service

> Same layering as `FeedbackService`, separate files.

1. `SuggestionSubmission { category: String?, message, platform: "ios", appVersion, screen: "account" }`.
2. `Endpoint.suggestion` (case, path, `.post`), `SuggestionService.submit`.
3. Map the backend daily-limit code to `.rateLimited` in `APIError.codeMapping` (the global filter loses the 429 status otherwise).

### `2)` Sheet and view model

> Copy FeedbackSheet patterns, keep FeedbackSheet untouched.

1. `SuggestionViewModel` (`@Observable @MainActor`): `category` toggle, `message` capped by `unicodeScalars.prefix(2000)`, `canSend` on trimmed text, `send()` returns success or sets the failure / limit text, captures `.suggestionSent` with `category` only when set.
2. View: header, `ChipFlowLayout` of three `PulpeChip` buttons with `.isSelected` trait, multi-line field, `ErrorBanner`, `.primaryButtonStyle(isEnabled:)`, `.standardSheetPresentation()`.
3. On success: `appState.toastManager.show(...)`, dismiss.

### `3)` Account row

> First row of « Aide ».

1. `SuggestionSheet` reads `SuggestionDependencies` from an `@Entry` environment value (default `.live`) so the UI harness can inject a stub; `AccountView` stays free of test code.
2. `Button { showSuggestion = true }` with `SettingsRow` title and subtitle, `.accessibilityIdentifier("openSuggestion")`, then `FormRowDivider()`; ids on FAQ and Nouveautés rows so AC22 can assert order.

### `4)` Texts

> `Localizable.xcstrings`, en, de, it translated.

1. All new French literals with en, de, it units; fr exactly as the ticket.

## Test acceptance criteria

| Task | Acceptance criteria |
| ---- | ------------------- |
| 1 | `SuggestionServiceTests`: POST `/v1/suggestions`, body with `platform: "ios"`, `screen: "account"`, version, no `category` key when none |
| 2 | `xcodebuild test -scheme PulpeLocal … -only-testing:PulpeTests/SuggestionViewModelTests` runs a non-zero count and passes: AC15-AC19, AC21 rules (AC23), fr strings equal the ticket (AC27); capture gated by `AnalyticsService.capture` `guard isEventCapturingEnabled` (`AnalyticsService.swift:135`) |
| 3 | `xcodebuild test -scheme PulpeUITests … -only-testing:PulpeUITests/AccountHelpOrderUITests -only-testing:PulpeUITests/SuggestionUITests -only-testing:PulpeUITests/FeedbackUITests` green (AC22, AC23, AC32) |
| 4 | `pnpm test:lexicon` green (iOS completeness in de, en, it) (AC26) |
