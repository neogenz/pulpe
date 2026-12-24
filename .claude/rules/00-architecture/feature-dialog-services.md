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
| Polymorphic UI: opens `MatDialog` on desktop, `MatBottomSheet` on mobile      | Single place to encode the dialog↔sheet decision  |
| Wraps a generic dialog with snackbar feedback (e.g., `notifyMutationSuccess`) | Cohesive notification flow                        |

If **NONE** apply: open `MatDialog` directly in the consumer with `inject(MatDialog)` — don't add a method.

## Anti-patterns

| Don't                                                                       | Why                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Method called from a single consumer with no polymorphism, no shared config | Indirection without value — adds to god service                       |
| Method that parses Zod / transforms form value into wire DTO                | The form builds the shared request type when it submits               |
| Method that decides routing or store mutations after dialog closes          | Service opens dialogs and returns results — caller decides what to do |
| Asking the caller for an `isMobile` argument                                | The service reads the viewport itself, only when dialog↔sheet differs |

## Decision tree (new developer)

```
Need a yes/no question?
  → await confirm(dialog, { title, message }) from @ui/dialogs/confirmation-dialog

Need different UI on mobile (bottom-sheet) vs desktop (dialog)?
  → use dialogService.open{X}() (the service hides the branching)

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

## Example: polymorphic dialog/sheet (belongs in service)

```typescript
// feature-dialog.service.ts
readonly #dialog = inject(MatDialog);
readonly #bottomSheet = inject(MatBottomSheet);
readonly #breakpoints = inject(BreakpointObserver);
readonly #injector = inject(Injector);

async openAllocatedTransactions(
  data: AllocatedTransactionsDialogData,
): Promise<AllocatedTransactionsResult | undefined> {
  if (this.#breakpoints.isMatched(Breakpoints.Handset)) {
    const sheetRef = this.#bottomSheet.open(
      AllocatedTransactionsBottomSheet,
      { data, injector: this.#injector },
    );
    return firstValueFrom(sheetRef.afterDismissed());
  }

  const dialogRef = this.#dialog.open(AllocatedTransactionsDialog, {
    data,
    width: '800px',
  });
  return firstValueFrom(dialogRef.afterClosed());
}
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
