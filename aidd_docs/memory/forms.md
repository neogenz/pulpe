# Forms

## Approach
- Angular is hybrid: newer business forms use Signal Forms; older/auth forms use Reactive Forms. Zod validates at the form→store/API boundary.
- Form/wire divergence uses a colocated `*.schema.ts` transform; shared DTO schemas stay in `pulpe-shared`.
- iOS uses SwiftUI bindings plus feature-local observable view models and shared field/validation primitives; landing has no submission form.

## Conventions
- Show errors after touch/submit, block duplicate submission, and parse before mutation.
- Follow `.claude/rules/03-frameworks-and-libraries/frontend-form-schemas.md`; never create wrapper form types for 1:1 wire shapes.
- The iOS and Android amount fields keep their own text, set when the sheet opens. When code changes the draft's amount (a setting that swaps the prefilled figure), update that text too: on iOS assign the field's text again; on Android change the `AmountField` `key`, only where that swap happens, because a recreated field takes the focus back (PUL-388).
