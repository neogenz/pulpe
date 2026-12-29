---
description: Frontend forms — Signal Forms, build the shared request type, ApiClient requestSchema validates
paths:
  - "frontend/projects/webapp/src/app/feature/**/*.ts"
  - "frontend/projects/webapp/src/app/pattern/**/*.ts"
  - "frontend/**/*.schema.ts"
  - "frontend/**/api-client.ts"
---

# Frontend Forms

## One way to write a form

New form: Signal Forms. A single field with no validation: a signal and `(input)`. No Reactive Forms, no `ngModel`.

```typescript
protected readonly model = signal({ name: '', isChecked: false });
protected readonly lineForm = form(
  this.model,
  (path) => {
    requiredText(path.name, { message: 'budget.forecastNameRequired' });
    maxLength(path.name, 100);
  },
  { submission: { action: () => this.#save() } },
);
```

```html
<form [formRoot]="lineForm">
  <input matInput [formField]="lineForm.name" />
</form>
```

- `[formRoot]` handles Enter and the submit button, touches every field, then runs `action` only when the form is valid.
- A `<button>` without `type` inside the form submits it, even from a child component. When the action button is outside the form, leave `submission` out and call `submit(lineForm, action)` from its click: `[formRoot]` then only stops the page from reloading.
- `lineForm().submitting()` disables the button. A field that must lock while sending needs a `disabled()` rule in the form: the template cannot bind `[disabled]` next to `[formField]`. A date only the calendar may change needs a `readonly()` rule: `[formField]` takes a `readonly` written in the template off the input.
- Errors show after touch: `touchedFieldErrors(field)` in `<mat-error>`. A password or a PIN is a `<pulpe-secret-field>` (`@ui/secret-field`), which shows its own.
- A text the server refuses when blank: `requiredText`, not `required`, which accepts spaces.
- The amount of a forecast, a template line or a movement is a `<pulpe-amount-input>` (`@pattern/amount-input`): the person may type it in another currency, and it shows the conversion to theirs. An amount whose currency is already given, by the account (its value, a transfer) or by the profile (onboarding, goal plan), is a `<pulpe-currency-input>` (`@ui/currency-input`), the only accepted `ngModel`: a text such as « 12e » must give null, where a Signal Forms field keeps the previous amount.
- A form that converts its amount submits through `AmountFormSubmitter` (`@core/currency`): it converts, then hands `build` the amount and the exchange rate fields.

## Build the shared type, the API client validates

The form builds the request of `pulpe-shared` as a typed literal. Never restate a shared schema, never write a `<form>.schema.ts` that maps the form to the request. Two old ones still parse in the form, `savings-goal-form-dialog.schema.ts` and `asset-form-dialog.schema.ts`: do not copy them.

```typescript
build: (amount, fx): BudgetLineCreate => ({
  budgetId,
  name: m.name.trim(),
  amount,
  checkedAt: m.isChecked ? new Date().toISOString() : null,
  ...fx,
}),
```

- Type the literal: the compiler names a missing or misspelt key.
- `ApiClient` parses the body, but after the dialog closed: every limit of the shared schema that a person can reach (blank name, length, range) needs its rule in the form, or their input is lost.
- An optional field the form does not show is absent, not `null`: `...(this.hasAccountField() && { accountId: m.accountId })`.
- A rule across fields that deserves its own test is a plain function next to the form.

## Types

- Shape sent: imported from `pulpe-shared`, with `Omit` when the caller adds the context.
- Never `type FormData = Pick<Dto, …> & {…}`.

## What `ApiClient` checks before sending

`post$`, `patch$`, `put$` and `postVoid$` take the request schema last. Give it for every body that holds something; `{}` needs none.

```typescript
this.#api.post$(
  "/transactions",
  data,
  transactionResponseSchema,
  transactionCreateSchema,
);
```

## What a page derives

- From signals: `computed()`, in the store or the component. A longer derivation is a plain function in a `*.view-model.ts` beside the code that reads it, or in `core/<domain>/` when several features do.
- Two such files or more in a feature go in its `view-models/` folder.
- Dates, amounts and translated texts are formatted by a pipe, in the template.
