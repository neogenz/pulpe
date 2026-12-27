---
description: PostHog recording privacy — defence in depth for authenticated replays
paths:
  - "frontend/**/*.{ts,html,scss}"
---

# PostHog Recording Privacy

## Rule

**ALWAYS** add `ph-no-capture` CSS class to elements displaying sensitive financial amounts or user-entered business text.

The class does **two** jobs, and the second one is the reason it must never be renamed.

1. **Blur on demand.** `AmountsVisibilityService` toggles "hide amounts" (screen-sharing mode); the global rule in `styles.scss` applies `filter: blur()` + `pointer-events: none` to `.ph-no-capture` elements when `body.amounts-hidden` is active.
2. **Replay exclusion.** posthog-js hardcodes `ph-no-capture` as rrweb's `blockClass`. Blocked elements are replaced by an empty placeholder of the same size before serialization.

Consequences:

- Never bind the class conditionally (`[class.ph-no-capture]="…"`) on an element that renders an amount: the replay stops being blocked whenever the expression is false.
- Never rename the class to match the blur feature. `core/analytics/posthog-privacy-config.ts` masks all inputs and word-bearing attributes, while product copy and layout stay visible so replays remain useful. `ph-no-capture` is the selective privacy boundary for rendered amounts and business text.
- Never weaken `maskAllInputs: true` or `ph-no-capture` without a privacy review against the exact installed `posthog-js` version and its real-recorder contract test.
- Do not add a global `maskTextSelector: '*'` or broad `blockSelector`: both make replays structurally present but too incomplete for product analysis and support. The one `blockSelector` in place only targets the copies listed below. Replay page and network URLs are sanitized separately by `maskCapturedNetworkRequestFn`.
- Keep native `posthog-js` `autocapture` disabled. Pulpe's authenticated click tracking uses the structure-only listener in `core/analytics/posthog.ts`, which emits `$autocapture` with tag names and numeric sibling positions only. It must never read or forward DOM text, input values, classes, IDs, selectors, URLs, attributes, or `data-ph-capture-attribute-*`; `before_send` rebuilds the same allowlisted structure as a second barrier.

## Events

Never attach a financial amount or a user-entered text to an analytics event or its properties.

## What the class does not cover

`ph-no-capture` protects the text and the descendants of the element that carries it, and that
element's own attributes. It does nothing for an attribute of an unmasked parent, nor for text that
a component copies elsewhere in the page. `core/analytics/posthog-privacy-config.ts` covers both,
so the accessible text stays complete: never remove an amount from an `aria-label` to fix a leak.

| Copy | Example | Protection |
| --- | --- | --- |
| Attribute | `aria-label`, `title`, `alt`, `aria-value*`, `data-testid` | Emptied by `maskAttributeFn`. A new attribute that carries a name or an amount joins `REPLAY_MASKED_ATTRIBUTES` |
| Tooltip, live announcement, page title | `matTooltip`, `LiveAnnouncer`, `Title` | `blockSelector` |
| Trigger of a `mat-select` | the text of the chosen option | A `<mat-select-trigger>` with a masked `<span>`, on top of the span in the option |
| File field | `<input type="file">`, even hidden: its value holds the name of the chosen file | `ph-no-capture` on the field, since `maskAllInputs` leaves it readable |
| Toast | `toasts.show(message)` | `panelClass: 'ph-no-capture'` when the message holds an amount or a name |
| Console | `console.log(...)` | `logs.beforeSend` drops everything: the PostHog project setting can start console capture whatever the client asks, and these records skip `before_send` |

## Email identity contract

Plain-text email is intentionally retained only as a PostHog person property
through `identify` / `$set`, so PostHog people can be reconciled with Supabase
users. `sanitizePersonProperties` restores this explicitly allowlisted scalar.

Every other email occurrence is accidental PII duplication. `email` therefore
remains in `SENSITIVE_EXACT_KEYS` and must be removed from ordinary event
properties, `$set_once`, and exception context. Never pass an email through a
`captureEvent` payload expecting it to survive.

## What to mark

Any element that renders a monetary value or sensitive user-entered text:

- Budget line amounts (planned, consumed, remaining, balance)
- Account balances and ending balances
- Transaction amounts
- Summary totals (available to spend, savings, income)
- Transaction and budget-line names (user-entered, may contain personal info)
- Every other text the user typed: descriptions, notes, names of tags, goals, templates and
  accounts, search terms, first name, email

An amount takes `ph-no-capture` alone, so « Masquer les montants » blurs it. Words that must stay
readable in that mode take `ph-no-capture amounts-visible`: still absent from replays, never blurred.

## How to apply

Wrap **only the amount text** in a `<span class="ph-no-capture">`, or add the class to the closest non-interactive wrapper:

```html
<!-- CORRECT — class on a display-only span -->
<span class="ph-no-capture">
  {{ line.amount | appCurrency: currency() }}
</span>

<!-- CORRECT — class on a display-only div -->
<div class="ph-no-capture text-headline-medium font-bold">
  {{ totalAmount | appCurrency: currency() }}
</div>

<!-- CORRECT — a translated sentence: its words stay, its values are masked -->
<pulpe-masked-text
  key="currentMonth.reconcile.reasons.spent"
  [values]="{ amount: money(line.spent) }"
/>
```

## Do NOT put `ph-no-capture` on interactive elements

`pointer-events: none` propagates to the element itself. Buttons and links with `ph-no-capture` become unclickable.

```html
<!-- WRONG — button becomes unclickable when amounts are hidden -->
<button class="ph-no-capture" (click)="doSomething()">
  {{ tx.amount | appCurrency: currency() }}
</button>

<!-- CORRECT — only the amount text is wrapped -->
<button (click)="doSomething()">
  <mat-icon>receipt_long</mat-icon>
  <span class="ph-no-capture">
    {{ tx.amount | appCurrency: currency() }}
  </span>
</button>
```

For `mat-form-field` (amount inputs), the `ph-no-capture` class blurs the value but a CSS override in `styles.scss` preserves `pointer-events: auto` so users can still type.

## Guards

- `core/analytics/replay-privacy-policy.spec.ts` reads every template and every `Toasts` call. It
  fails when an amount or a user text is displayed outside a mask, bound to an attribute that replay
  records, or repeated by a `mat-select` without a trigger, and when a file field has no mask. A false
  positive goes to `PUBLIC_VALUES` or `PUBLIC_SNACKBARS` with its reason, under the full path of the
  value (`verdict.icon`), so it never excuses its neighbours.
- It judges by the name of the value (`amount`, `name`, `description`…). These still need a human eye: a
  private value behind a neutral name (`row.label`), a message built in a variable before the toast
  call, and text written from TypeScript (`setAttribute`, `Title`).
- `core/analytics/posthog-sdk-contract.spec.ts` runs the real recorder and the real console capture with
  `POSTHOG_PRIVACY_CONFIG`. Rerun it on every `posthog-js` upgrade.

## Reference

- Currency formatting (`pulpe-amount`, `appCurrency`, adaptive decimals): `.claude/rules/03-frameworks-and-libraries/webapp-currency-formatting.md`
- Global CSS: `frontend/projects/webapp/src/styles.scss` (search `amounts-hidden`)
- Service: `AmountsVisibilityService` in `core/amounts-visibility/`
- Toggle: settings page amount visibility toggle
- Exemption: add `amounts-visible` class on a `.ph-no-capture` element to exclude it from blur
