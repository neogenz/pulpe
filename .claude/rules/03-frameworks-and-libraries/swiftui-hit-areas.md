---
description: SwiftUI hit area standards — contentShape, minimum tap targets, shared ButtonStyles, hitbox vs visual separation
paths:
  - "ios/**/*.swift"
---

# SwiftUI Hit Area Standards

## Minimum Tap Target

Every interactive element must have a **minimum 44×44pt** tap area (Apple HIG).

## Critical Rule: Hitbox ≠ Visual Size

**`frame(minHeight: 44)` MUST go on the Button, NEVER inside the label.**

Placing it inside the label inflates the visible background/shape to 44pt. Instead, keep the visual content compact and expand only the tap area.

```swift
// GOOD — compact visual, 44pt hitbox
Button { action() } label: {
    Text("Label")
        .padding(.vertical, 8)
        .background(Color.accentColor)
        .clipShape(Capsule())
}
.frame(minHeight: 44)       // hitbox on the Button
.contentShape(Capsule())    // tap area fills the 44pt frame
.plainPressedButtonStyle()

// BAD — background inflates to 44pt, button looks bloated
Button { action() } label: {
    Text("Label")
        .frame(minHeight: 44)   // ← visual + hitbox coupled
        .padding(.vertical, 8)
        .background(Color.accentColor)
        .clipShape(Capsule())
}
```

## Second Critical Rule: a Button inside a stack

The rule above holds only when the Button owns its row. `frame(minHeight:)` grows the
Button's **own reported size**, and a stack takes the height of its tallest child — so on a
Button that shares an `HStack` (or `VStack`) with siblings, the frame silently grows the
whole row and pushes everything below it down. This is invisible in a single screenshot and
only shows in a pixel diff; it shipped once as a 24pt regression on `SectionHeader`.

Those 24pt are not cosmetic. They took the header→card gap from 13.7pt to 37.7pt while the
section gap above stayed at `Spacing.xxl` = 24pt — so the header read as belonging to the
block *above* it. The whole bare-page section architecture rests on that 2:1 proximity
ratio, and the frame inverts it. Worst on headers with no `amountSubtitle`, where the title
block is short; only ~+4pt where a subtitle already makes it tall.

Expand the hit area **without** growing the layout: pad out, shape the hit area at that
larger size, then pad back in. It nets to zero for layout, and any baseline guide the row
shares still sees the label's original size.

```swift
// GOOD — text link sharing an HStack with a title block
Button { action() } label: {
    Text("Tout voir")
}
.padding(.vertical, DesignTokens.TapTarget.minimum / 2)
.contentShape(Rectangle())
.padding(.vertical, -DesignTokens.TapTarget.minimum / 2)

// BAD — the whole HStack row becomes 44pt tall
HStack(alignment: .firstTextBaseline) {
    titleBlock
    Button("Tout voir") { action() }
        .frame(minHeight: DesignTokens.TapTarget.minimum)   // ← grows the row
}
```

Half the tap target on each edge, so it clears 44pt regardless of the label's own line
height at any text size. Verify by pixel-diffing before/after builds, never by eye.

## Shared ButtonStyles

All shared styles live in `ios/Pulpe/Shared/Design/PrimaryButtonStyle.swift`.

| Style | Use Case | Tap Target |
|-------|----------|------------|
| `PrimaryButtonStyle` | Full-width CTA | Full width × 52pt; with `size: .small`, 40pt drawn and 44pt to tap |
| `SecondaryButtonStyle` | Cancel/back CTA | Full width × 52pt; with `size: .small`, 40pt drawn and 44pt to tap |
| `DestructiveButtonStyle` | Danger CTA | Full width × 52pt; with `size: .small`, 40pt drawn and 44pt to tap |
| `TertiaryButtonStyle` | Green text under a CTA | Full width × 44pt min |
| `IconButtonStyle` | Icon-only (eye toggle, dismiss X, delete, chart) | 44×44pt min |
| `TextLinkButtonStyle` | Text links (forgot password, see-all, back) | Pressed feedback + contentShape only (no forced height) |
| `PlainPressedButtonStyle` | Custom buttons that manage their own layout | Pressed feedback only |

### Usage

```swift
// Icon-only buttons
Button { toggle() } label: {
    Image(systemName: "eye.fill")
}
.iconButtonStyle()

// Text links (container spacing provides tap area)
Button("Mot de passe oublié ?") { showReset() }
.textLinkButtonStyle()

// Capsule/chip buttons (compact visual, 44pt hitbox)
Button { select() } label: {
    Text("Option")
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(Color.accentWash).clipShape(Capsule())
}
.frame(minHeight: 44)
.contentShape(Capsule())
.plainPressedButtonStyle()
```

## `.contentShape()` Rule

With `.buttonStyle(.plain)`, only the visible pixels are tappable: give the **label** a `.contentShape(Rectangle())`. `.plainPressedButtonStyle()` already does it, gaps included; add a `.contentShape(…)` there only for another shape, such as a capsule.

## TextField / SecureField in Custom Containers

SwiftUI TextFields only respond to taps on the text line, not the full container.
`.contentShape(.interaction, Rectangle())` expands the hit area but does NOT auto-focus — pair it with `.onTapGesture` + `@FocusState`.

| Pattern | Fix |
|---------|-----|
| TextField in fixed-height HStack | `.contentShape(.interaction, Rectangle())` on container + `.onTapGesture { focus = true }` |
| TextField with padding + background | Same: `.contentShape(.interaction, Rectangle())` + `.onTapGesture` after `.clipShape()` |
| Use `FormTextField` component | Already includes focus-forwarding tap target |

## Anti-Patterns

| Don't | Do |
|-------|-----|
| `frame(minHeight: 44)` inside button label (before background) | `frame(minHeight: 44)` on the Button itself |
| `frame(minHeight: 44)` on a Button that shares a stack with siblings | Pad → `contentShape` → negative pad (nets to zero for layout) |
| `.buttonStyle(.plain)` on a label with gaps and no `contentShape` | `.contentShape(Rectangle())` on the label |
| Icon-only button without minimum frame | Use `.iconButtonStyle()` |
| `frame(width: 32, height: 32)` for icon buttons | `frame(width: 44, height: 44)` minimum |
| Forcing 44pt on text links inside padded containers | Use `.textLinkButtonStyle()` (relies on container spacing) |
