# Forms

## Approach

- The web uses Signal Forms, submitted by `[formRoot]`; no new Reactive Forms or `ngModel`. The form builds the shared request type and `ApiClient` validates it with the shared schema.
- iOS uses SwiftUI bindings plus feature-local observable view models and shared field/validation primitives; landing has no submission form.

## Conventions

- Show errors after touch/submit, block duplicate submission, and refuse in the form what the shared schema refuses.
- Follow `.claude/rules/03-frameworks-and-libraries/frontend-form-schemas.md`; never restate a shared schema in a form.
- The iOS and Android amount fields keep their own text, set when the sheet opens. When code changes the draft's amount (a setting that swaps the prefilled figure), update that text too: on iOS assign the field's text again; on Android change the `AmountField` `key`, only where that swap happens, because a recreated field takes the focus back (PUL-388).
