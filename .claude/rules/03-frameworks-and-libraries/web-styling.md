---
description: Web styling — Angular Material, Tailwind v4 and Pulpe tokens, colors that carry meaning, buttons, form fields, overrides
paths:
  - "frontend/**/*.html"
  - "frontend/**/*.scss"
  - "frontend/**/*.css"
  - "frontend/**/feature/**/*.ts"
  - "frontend/**/ui/**/*.ts"
  - "frontend/**/pattern/**/*.ts"
  - "frontend/**/layout/**/*.ts"
---

# Web styling

What a screen should look like: `frontend/DESIGN.md`. This file says which tool to use.

- **Material** for what people act on: buttons, form fields, menus, dialogs.
- **Tailwind** for layout, type and color in templates (`flex gap-4`, `text-body-medium`, `bg-surface-container`).
- **`--pulpe-*`** tokens for what Material has no word for: money, page rhythm, surfaces, motion. When one exists, it comes before the Material token.

Never a raw value in a template or a style: no hex color, no px font size, no px radius.

## Tokens

| Need | In a template | In a style |
|---|---|---|
| Main color | `text-primary`, `bg-primary` | `var(--mat-sys-primary)` |
| Text | `text-on-surface`, `text-on-surface-variant` | `var(--mat-sys-on-surface)` |
| Surface | `bg-surface-container` (`-low`, `-high`…) | `var(--mat-sys-surface-container)` |
| Error, destructive | `text-error`; `warn-theme` on Material (below) | `var(--mat-sys-error)` |
| Money | `text-financial-income`, `-expense`, `-savings`… | `var(--pulpe-financial-*)` |
| Type | `text-display-large` … `text-label-small`, `page-title` | `font: var(--mat-sys-body-medium)` |
| Card, panel corner | | `var(--pulpe-surface-radius-card)` 24px, `-panel` 16px |
| Any other corner | `rounded-corner-small` 8px, `-medium` 12px, `-large` 16px | `var(--mat-sys-corner-*)` |
| Subtle border | `border border-outline-variant` | `border: var(--pulpe-surface-border-subtle)` |
| Spacing | Tailwind scale (`p-4`, `gap-6`) | the same scale |
| Page and section rhythm | | `--pulpe-page-gutter-{mobile,tablet,desktop}` 16/24/32px, `--pulpe-section-gap-{sm,md,lg}` 16/24/32px |
| Motion | | `--pulpe-motion-{fast,base,slow,exit}` 150/220/320/160ms, `--pulpe-ease-{standard,emphasized,exit}` |

Tailwind reads the Material tokens through `@theme inline`, in `styles/vendors/_tailwind.css`: `bg-primary` follows the theme, dark included. That file also holds the custom classes, declared with `@utility`. A font size between two steps of the scale takes the nearest step.

There is no `success`, `info` or `danger` color.

## Colors that carry meaning

Defined in `styles/_financial-colors.scss`. A **category** says what an amount is, a **state** says how it is going.

| Meaning | Color | Token |
|---|---|---|
| Income (category) | Blue | `--pulpe-financial-income` |
| Expense (category) | Amber | `--pulpe-financial-expense` |
| Savings (category) | Green | `--pulpe-financial-savings` |
| Negative rollover, tight month (state) | Amber | `--pulpe-financial-negative` |
| Envelope at 80 to 99% (state) | Dark gold | `--pulpe-financial-near-limit`, `text-financial-warning` |
| Envelope over 100% (state) | Amber | `--pulpe-financial-over-budget` |
| Month in deficit (critical state) | Red | `--pulpe-financial-critical` |

- About money, red is for the hero of a month in deficit, and nothing else: never `text-error` or `bg-error-container` on an expense amount or a row. Real errors keep it.
- State colors apply to expense lines only. Income and savings are always healthy.
- Green marks accents and actions. It never tints a neutral surface: cards, lists and forms sit on warm neutrals (the « Two-Zone Rule » of the root `DESIGN.md`).

## Buttons

```html
<button matButton="filled">Primary</button>
<button matButton="outlined">Secondary, cancel, back</button>
<button matButton>Text: inline or tertiary action</button>
<button matIconButton aria-label="Fermer"><mat-icon>close</mat-icon></button>
<button matFab><mat-icon>add</mat-icon></button>
```

- `tonal` and `elevated` exist too. The old attributes (`mat-button`, `mat-flat-button`, `mat-icon-button`…) still compile, and one you meet is not a precedent.
- One primary button per screen or dialog.
- A destructive button is never the first choice offered, and always asks for confirmation.
- Touch: a primary button is at least 48px high on a phone (`pulpe-button-48`, already in `<pulpe-loading-button>`), a text link gets its 44px zone from `pulpe-hit-area`.
- A spinner beside a label: `angular-button-spinner.md`.

## Form fields

```html
<mat-form-field appearance="outline" subscriptSizing="dynamic" class="w-full">
  <mat-label>{{ 'budget.forecastNameLabel' | transloco }}</mat-label>
  <input matInput [formField]="lineForm.name" />
</mat-form-field>
```

- Always a `<mat-label>`: a placeholder is not promoted to a label.
- Always `appearance="outline"` and `subscriptSizing="dynamic"`, which keeps no empty line under the field.
- Always `pt-4` (padding, never margin) above the first field of a `mat-dialog-content`, at every width. Material removes the content's top padding under a title, and the content scrolls, so it cuts the floating label, which sits about 9px above the field. `mt-2`, `pt-1` and `py-2` all cut it.
- `class="density-1"` on a form gives compact fields (`styles/_sizes.scss`).

Import Material modules in the component, with two exceptions: only a component opened as a dialog imports `MatDialogModule`, and nothing imports `MatSnackBarModule` (why: `angular-store-pattern.md`, « Scope »).

## State card

`<pulpe-state-card>` is the one way to say « nothing here » or « could not load »: `variant` (`error` | `empty`), a `title` that is one clear statement, a `message` of one sentence that says what to do, and at most one action (`actionLabel`, `actionDisabled`, `(action)`). `compact` for a card inside a section. A refusal shown inside a form or a dialog is a `<pulpe-error-alert>` (`@ui/error-alert`).

## Override Material

With `mat.*-overrides()` in a global file of `styles/`, never `::ng-deep`, never in a component's styles. Global selectors reach everything: target a `pulpe-` class the component sets on itself (`.pulpe-filter-chips`), not `.template-card`, which another screen also uses.

```scss
.pulpe-filter-chips {
  @include mat.chips-overrides((label-text-color: var(--mat-sys-primary)));
}
```

Find the token, do not guess it:

1. Open `frontend/node_modules/@angular/material/<component>/_m3-<component>.scss` (singular: `chips/_m3-chip.scss`).
2. Read `get-tokens()`: `base` (shape, size), `color`, `typography`, `density`.
3. Drop the component prefix: `chip-label-text-color` becomes `label-text-color`. `_define-overrides()`, in the `_<component>-theme.scss` beside it, confirms the prefix.
4. Pass it to `mat.<component>-overrides((…))`.

Material's rules sit outside Tailwind's layers and win over them:

- On a Material element, a Tailwind class needs its `!` suffix (`text-primary!`).
- `text-error` does nothing on a menu item, an icon button or a `mat-icon`. Put `class="warn-theme"` on the menu item itself (not on its icon), the icon button or the icon alone: `styles/_warn-components.scss` colors them.
- In CSS, `!important` belongs only to the `@utility` classes that override Material.

Two fixes at the end of `_tailwind.css` must stay: `.mdc-notched-outline__notch` (Tailwind's border reset draws a line through outlined fields) and `.mat-mdc-icon-button` (its line height moves the icon).

Files marked « Installed from » come from `@ngm-dev/cli`: update them with `@ngm-dev/cli update <name>`, not by hand.

## Dark theme and fonts

- `html` is `color-scheme: light`; `ThemeService` puts `.dark-theme` on the page, which turns it to `dark`. Tailwind's `dark:` follows that class, not the system.
- DM Sans (text) and Manrope (headings) are self-hosted with `@fontsource` in `styles.scss`, never a Google Fonts link.

## Instead of

| Don't | Do |
|---|---|
| `color: #b35800` on an expense | `text-financial-expense` |
| `font-size: 26px` | `text-headline-small` or `text-headline-medium` |
| `border-radius: 12px` | `rounded-corner-medium` |
| `ngClass`, `ngStyle` | `[class]`, `[style]` |
| `@import "tailwindcss/utilities"` | `@import "tailwindcss"` |
