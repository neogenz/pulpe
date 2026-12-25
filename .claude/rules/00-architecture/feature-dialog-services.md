---
description: "When dialog methods belong in a feature-level service vs. opening MatDialog directly"
paths:
  - "frontend/**/feature/**/*.ts"
---

# Feature Dialog Services

## Rule

A method belongs in a feature-level `*-dialog.service.ts` if **AT LEAST ONE** of these is true:

| Condition                                                                     | Why                                               |
| ----------------------------------------------------------------------------- | ------------------------------------------------- |
| Reused by 2+ components in the feature                                        | DRY for `MatDialog.open` config + result handling |
| Wraps a generic dialog with snackbar feedback (e.g., `notifyMutationSuccess`) | Cohesive notification flow                        |

If **NONE** apply: open `MatDialog` directly in the consumer with `inject(MatDialog)` — don't add a method.

A dialog on desktop that is a bottom sheet on a phone needs no service either: `ResponsiveSheet` (`@ui/dialogs/responsive-sheet`) opens one body in both frames.

## Anti-patterns

| Don't                                                                       | Why                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Method called from a single consumer with no polymorphism, no shared config | Indirection without value — adds to god service                       |
| Method that parses Zod / transforms form value into wire DTO                | The form builds the shared request type when it submits               |
| Method that decides routing or store mutations after dialog closes          | Service opens dialogs and returns results — caller decides what to do |
| Asking the caller for an `isMobile` argument                                | Whoever opens the dialog reads the viewport itself                    |
| One component for the dialog and another for the bottom sheet               | Every fix has to be made twice: write one body for `ResponsiveSheet`  |

## Decision tree (new developer)

```
Need a yes/no question?
  → await confirm(dialog, { title, message }) from @ui/dialogs/confirmation-dialog

Need a bottom sheet on a phone and a dialog on desktop?
  → inject(ResponsiveSheet) in your component, one body for both

Need a dialog that fills a phone's screen?
  → ...dialogFrame(isHandset, { width }) from @ui/dialogs/dialog-frame in its config

Need to open a dialog that's already opened elsewhere in this feature?
  → use the existing dialogService.open{X}()

None of the above?
  → inject(MatDialog) in your component, open directly
```

## Example: pure dialog open (single consumer, no polymorphism)

```typescript
// component.ts — open directly, no service method needed
readonly #dialog = inject(MatDialog);

async showSettings(): Promise<void> {
  const dialogRef = this.#dialog.open(SettingsDialog, {
    data: { userId: this.userId() } satisfies SettingsDialogData,
    width: '480px',
  });
  const result = await firstValueFrom(dialogRef.afterClosed());
  if (result) { /* handle */ }
}
```

## Example: bottom sheet on a phone, dialog on desktop

```typescript
// component.ts
readonly #sheet = inject(ResponsiveSheet);

async openAddTransaction(): Promise<void> {
  await this.#sheet.open(AddTransactionDialog, {
    data: { persist, effectMonth } satisfies AddTransactionDialogData,
    dialogSize: { width: '720px' },
  });
}

// add-transaction-dialog.ts: the body never asks which ref it was given
protected readonly sheet = injectSheet<AddTransactionDialogData>();
// sheet.data, sheet.close(result), sheet.isBottomSheet for what the frames lay out differently
```

## Example: yes/no question (single consumer: ask in place)

```typescript
// component.ts
readonly #dialog = inject(MatDialog);
readonly #transloco = inject(TranslocoService);

async deleteTag(tag: Tag): Promise<void> {
  const confirmed = await confirm(this.#dialog, {
    title: this.#transloco.translate('settings.tags.deleteTitle'),
    message: this.#transloco.translate('settings.tags.deleteMessage', { name: tag.name }),
    confirmText: this.#transloco.translate('common.delete'),
    confirmColor: 'warn',
  });
  if (!confirmed) return;
  /* write */
}
```

`confirm()` answers `true` only on the confirm button, is 400px wide and labels the other button "Annuler" by default; a third argument takes other `MatDialogConfig` values. A question asked from 2+ places of a feature goes in its dialog service, on top of `confirm()`.

## Cross-feature reuse

If 2+ features need the same confirmation flow (e.g., delete confirmation), share it through `ui/dialogs/` (`confirm()` in `@ui/dialogs/confirmation-dialog`). Don't reimplement the dialog per feature. Never put it in `core/` — `boundaries/element-types` forbids `core` → `ui` imports, so a dialog service there could not open the shared component.

## Where the request is built

The form builds the shared request type when it submits, NOT the dialog service. The dialog service is a transparent passthrough — it forwards form output to the caller, optionally adding context (e.g., entity id). See `frontend-form-schemas.md` for the full rule.

## Service registration

Register dialog services in the route configuration, not `@Service()`:

```typescript
// feature.routes.ts
export default [
  {
    path: "",
    providers: [BudgetDetailsDialogService],
    children: [
      { path: "", loadComponent: () => import("./list-page") },
      { path: ":id", loadComponent: () => import("./detail-page") },
    ],
  },
] satisfies Routes;
```

See `feature-architecture.md` for full service scoping rules.

## Reference

- Existing services: `feature/budget/budget-details/budget-details-dialog.service.ts`, `feature/budget-templates/budget-templates-dialog.service.ts`
- Form rule: `.claude/rules/03-frameworks-and-libraries/frontend-form-schemas.md`
- Service registration: `.claude/rules/00-architecture/feature-architecture.md`
