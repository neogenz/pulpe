---
name: Pulpe
description: Calm naturalism for personal budgeting — warm neutrals, purposeful color, zero anxiety. Cross-platform strategic visual layer.
colors:
  pulpe-primary: "#006E25"
  pulpe-primary-on: "#FFFFFF"
  pulpe-secondary: "#406741"
  pulpe-tertiary: "#0061A6"
  financial-income: "#0061A6"
  financial-expense: "#B35800"
  financial-savings: "#157038"
  financial-over-budget: "#A86800"
  hero-comfortable: "#14AD45"
  hero-tight: "#D88010"
  hero-deficit: "#C45028"
  destructive: "#C62828"
  text-primary: "#1A1C19"
  app-background: "#F7F6F3"
typography:
  display:
    fontFamily: "Manrope"
    fontWeight: 800
  display-ios:
    fontFamily: "Poppins"
    fontWeight: 800
  display-android:
    fontFamily: "Poppins"
    fontWeight: 800
  body-ios:
    fontFamily: "SF Pro"
    fontWeight: 400
  body-android:
    fontFamily: "Roboto"
    fontWeight: 400
  body-web:
    fontFamily: "DM Sans"
    fontWeight: 400
  body-landing:
    fontFamily: "Poppins"
    fontWeight: 400
---

# Design System: Pulpe (Strategic Visual Layer)

> **Doc graph — read these together**
>
> - **Strategic foundation:** [PRODUCT.md](./PRODUCT.md) — audience, voice, brand pillars, anti-references
> - **Visual common (this file):** the cross-platform DA — color seeds, typography lineage, voice rules, named rules that apply everywhere
> - **iOS extensions:** [ios/DESIGN.md](./ios/DESIGN.md) — tokens, components, Liquid Glass, sheets, SwiftUI patterns
> - **Android extensions:** [android/DESIGN.md](./android/DESIGN.md) — Material 3 via react-native-paper, the kit/signature split, RN patterns
> - **Web extensions:** [frontend/DESIGN.md](./frontend/DESIGN.md) — Material 3, Tailwind v4, responsive grid, Angular components
> - **Landing extensions:** [landing/DESIGN.md](./landing/DESIGN.md) — Poppins-only, hero compositions, marketing CTAs
>
> This file owns what is **shared**. Each platform doc owns its **specifics** and inherits everything below. When a rule applies everywhere, it lives here. When it depends on the rendering surface (SwiftUI vs Angular vs Next.js), it lives in the platform doc.

## Overview

**Creative North Star: "Un grand bol d'air frais après avoir fermé Excel."**

Pulpe is calm naturalism for personal budgeting. The interface is the visceral shift from _subir_ to _maîtriser_ — fog lifts, cognitive load drops, the user breathes. Every surface is a warm neutral, every accent is a deliberate financial signal, every motion is a soft spring. Green is the brand color, not a celebration; red is reserved for rare, high-consequence contexts where it earns its keep.

This system explicitly rejects: cold corporate banking apps with navy and aggressive charts; anxious finance apps that drench the UI in red; dense accounting software that intimidates with jargon-heavy chrome; Revolut's crunchy gradients on content cards; generic AI-tool sterile minimalism. Pulpe is warm. Pulpe is grounded. Pulpe is a companion, not a coach.

**Key Characteristics:**

- Warm neutral canvas (`#F7F6F3` family), never cold gray, never green-tinted
- Color carries meaning: green = savings/positive, amber = expense, blue = income, red = global deficit or high-consequence system feedback only
- Soft springs (response 0.4–0.6s, damping 0.65–0.85), zero bounce except on the landing page
- Display face for titles and amounts (Poppins on iOS, Android and landing; Manrope on web) + body font per platform (SF Pro on iOS, Roboto on Android, DM Sans on web, Poppins on landing). Two families per platform, max
- WCAG AA contrast, accessibility primary citizen on every surface
- Tutoiement always; microcopy disarms anxiety

## Colors

A neutral warm canvas with three semantic accents, one cautionary amber, and a tightly restricted red family. No decorative color, anywhere. **Misusing color is lying.**

### Primary

- **Pulpe Forest** (`#006E25`, dark forest green): The brand color. Used for the primary CTA, the savings amount, the savings progress fill, brand glyphs. Carries `Soulagement`.

### Secondary

- **Sage** (`#406741`, muted secondary green): Discrete labels, secondary container fills. Never a CTA fill — it stays on the periphery.

### Tertiary

- **Lake** (`#0061A6`, calm corporate blue): Income amounts, info chips, links, edit actions. The "neutral information" hue. Never used for warnings.

### Financial Accents (semantic, not decorative)

- **Income / Lake** (`#0061A6`): All income surfaces.
- **Savings / Forest Bright** (`#157038`): All savings surfaces. A slightly brighter green than Pulpe Forest, tuned for ink contrast on warm surfaces.
- **Expense / Amber** (`#B35800`): All expense surfaces, moderate over-budget warnings. Warm amber, never red.
- **Over-Budget / Burnt Amber** (`#A86800`): Envelopes that have actually overrun. Still amber — the overshoot is _factual_, not punitive.
- **Hero Deficit / Sunset Coral** (`#C45028`, gradient mid-stop): The single legitimate red-adjacent surface. Reserved for the dashboard hero when total spending exceeds available (>100%). Never appears on a content row.

### Neutral

- **App Background** (`#F7F6F3`): The canonical seed of the neutral warm canvas family. Each platform resolves its application surface from this family. Dark mode stays warm near-black, never pure `#000`.
- **Text Primary** (`#1A1C19`): Body text. Never pure `#000`.

### Destructive (Irreversible Only)

- **True Red** (`#C62828`): Account deletion, danger zone confirmations. **Never** used for over-budget feedback. Reserved for actions that cannot be undone.

> **Per-platform tuning:** the values above are the canonical seeds. Each platform may tune surface containers, dark-mode counterparts, or material-specific variants — see the per-platform DESIGN.md for resolved hex tables.

### Named Rules

**The Color Means Something Rule.** Every hue maps to a financial concept or a state. Green = positive / savings / actions. Blue = income / information / links. Amber = expense / moderate warning / over-budget. Red = global deficit or high-consequence system feedback only. There is no decorative color in Pulpe. If a color doesn't map to a meaning, it doesn't ship.

**The Anxiety Red Rule.** Red never represents a spending category or local budget overrun. The red family is reserved for a global deficit hero and for genuine error or irreversible-action feedback. Lines, rows, transactions, pills, and labels for expenses use **amber**, never red. _Le rouge n'est pas punitif_ — quoting our own design doctrine.

**The Two-Zone Rule.** Every screen with a hero is split. The **emotion zone** at the top is a deep, constant brand surface; the financial state is read in the verdict sentence, one chip and the chart accent — never in the color of the surface itself. The **content zone** below is neutral warm and ruthlessly readable. Implementation differs per platform (surface hex, corner radius, boundary shadow) but the conceptual split is universal, except on the native apps: since the « feutre hybride » direction iOS and Android draw their heroes flat on the paper, with no zone and no card, and the state still shows only in the figure's ink and its sentence. See platform docs for values.

## Typography

**Display:** Poppins on iOS, Android and landing (weights and roles live in `ios/DESIGN.md` and `android/DESIGN.md`). Manrope on web, bold and extrabold weights only. Carries the brand. Used for hero amounts, brand titles, headline numbers, and the Kind Tag inline label.

**Body / UI:** platform-specific.

- **iOS:** SF Pro (system) — Dynamic Type respected.
- **Android (Expo):** Roboto (system) — the OS font scale is respected.
- **Web (Angular):** DM Sans — `--plain-family`.
- **Landing (Next.js):** Poppins (only Poppins, no display/body split — landing is poster-flat).

**Numbers:** tabular figures everywhere amounts appear on web (`font-feature-settings: "tnum"` or `tabular-nums`). Not on iOS or Android: they draw amounts in Poppins, which ships no fixed-width digits, so `monospacedDigit()` and `fontVariant: ["tabular-nums"]` change nothing there.

**Character.** Manrope is friendly-modern with a bit of warmth in its terminals — it carries the brand without being decorative. The platform body font carries clarity and accessibility. Two families per platform, never three. No serifs. No mono fonts in chrome (mono is reserved for recovery keys and codes).

**No geometric tech font as a brand voice** — Inter and Geist are out everywhere, and so is Roboto on any platform that is not Android. The *system* font is never a font choice, it is the platform speaking: SF Pro on iOS and Roboto on Android are both the local system face, and picking either buys native rendering, the user's own font-scale setting, and zero bundle weight. Shipping a brand face as Android body text would have cost all three to gain nothing the display face does not already carry.

> **Per-platform scale:** the size scale, line heights, and tracking values live in the platform-specific docs (`ios/DESIGN.md`, `android/DESIGN.md`, `frontend/DESIGN.md`, `landing/DESIGN.md`). The font _family_ commitments above are universal.

### Named Rules

**The Tutoiement Rule.** Always "tu", never "vous". This is brand voice, not preference. Errors explain what happened and suggest a next step — never blame the user. Empty states guide. Microcopy disarms anxiety: _"Ça arrive"_, _"Tu le sais, et c'est déjà ça."_

**The Tabular Digits Rule.** Every numeric amount uses tabular figures on web. Digits don't wobble between updates. Non-negotiable on hero amounts, row amounts, pill counts. iOS and Android are out of this rule: their display face, Poppins, has no tabular figures.

**The Two-Family Rule.** Two font families per platform, max. Display + body. No third family. No mono in chrome. The landing page uses one family (Poppins) — single-family is allowed when the surface is simple enough.

**The Honest Amount Rule.** A displayed amount may be compact, but it must never contradict the state it explains. Any value used to name, color, validate, or prefill a monetary state preserves enough precision to distinguish zero from a non-zero cent value. Individual financial lines keep exact cents; scan-only aggregates may suppress trailing zeros.

## Layout

Pulpe organizes financial information for two reading speeds: an immediate state first, then the detail needed to understand or act on it. Screens with a hero preserve the shared emotion-zone/content-zone split (not on the native apps, see the Two-Zone Rule); screens without one still lead with a clear summary before dense operational content.

Spacing grows with the available surface without changing the information order. Mobile prioritizes a single vertical flow and reachable actions; wider layouts may add rails, columns, or persistent context, but never force the user to relearn the hierarchy.

### Named Rules

**The Same Story at Every Width Rule.** Responsive layouts may move, collapse, or progressively disclose information, but the dominant financial state, its explanation, and its primary action keep the same order and meaning.

## Elevation & Depth

**Pulpe is flat by default with restrained tonal layering.** Shadows exist but they are diffuse and warm-tinted; they never define structure, only state. Depth comes from surface tone (warm hierarchy: app-background → surface containers → card surface), not from cast shadows. Gradients are reserved for the hero surface; the primary CTA is a flat fill, and everything else is flat surface or hairline-bordered. One saturated element per screen.

> **Per-platform shadow vocabulary** lives in the platform-specific docs. The principle (warm-tinted, state-only, never decorative) is universal.

### Named Rules

**The Flat-By-Default Rule.** Surfaces are flat at rest. Tonal layering carries the hierarchy. Shadows appear only as a response to state (elevation, focus) or to lift the hero card. A flat list row is the default; a shadowed row is a deliberate signal.

## Shapes

Pulpe uses soft, concentric geometry to reduce visual tension: rounded containers nest cleanly, pills remain true capsules, and interactive targets keep generous silhouettes. Exact radii belong to each platform, but arbitrary corner changes do not.

Borders are thin and continuous when separation is needed. Decorative side stripes, mismatched nested radii, and ornamental clipping work against the calm financial reading order.

### Named Rules

**The Concentric Shape Rule.** Nested surfaces share a visual center and compatible corner language. A child control never looks cut from a different system than its container.

## Components

> **Every component lives in its platform doc.** This file does not declare button shapes, chip vocabularies, sheet patterns, or input styles — those depend on the rendering stack. Read:
>
> - **iOS components:** [ios/DESIGN.md](./ios/DESIGN.md) §5
> - **Web components:** [frontend/DESIGN.md](./frontend/DESIGN.md) §5
> - **Landing components:** [landing/DESIGN.md](./landing/DESIGN.md) §5

What's universal is the **vocabulary**: every platform has a Primary Button, Secondary Button, Destructive Button, Filter Pill, Stat Pill, Kind Tag, Form Input, Hero Card, Per-Row Card, and Sheet Form Container. The _names_ travel; the _implementations_ are platform-specific.

### Named Rules

**The Single Vocabulary Rule.** A component referred to by the same name across platforms must do the same job. A "Filter Pill" is a Filter Pill on iOS, web, and landing. If a platform invents a new affordance, it adds a new name, never reuses an existing one with different semantics.

**The Chip Composition Rule.** Chips and pills are **never** composed ad-hoc from raw shape primitives + padding + text in feature code. Each platform has a chip atom (`PulpeChip` on iOS, equivalent shared component on web/landing). Feature code consumes the atom, never reinvents the capsule.

**The Consequence-Matched Confirmation Rule.** A recoverable account password is entered once, with visibility control and immediate requirements. A local encryption PIN is confirmed because a typo can make encrypted data inaccessible. Confirmation friction follows the consequence, not a generic form convention.

## Example Amounts

Every sample amount in a guide, an empty state or an illustration follows the same rules on web, iOS and Android, so a reader checks the story at a glance instead of doing arithmetic.

- **One non-zero digit when possible.** 1'000, 900, 100; not 1'240 or 890.
- **No carrying.** The subtraction or addition the example makes the reader do never needs a carry (1'000 − 100 = 900).
- **Round results.** Every figure the story ends on is round too.
- **At most 3 or 4 amounts per scene,** counted on the amounts shown on screen, identical ones included.
- **One example across scenes.** The same figures carry from one scene to the next and never contradict each other (1'000, then 900, then 800).
- **No « .00 », thousands separator from 1'000.** A whole amount shows no decimals; the separator follows the currency's number locale.
- **Show the gap at the first digit.** Change the number of digits or the first digit rather than a middle digit.

Sources: Thomas & Morwitz, _Penny Wise and Pound Foolish: The Left-Digit Effect in Price Cognition_, JCR 32(1), 2005 (first digit); Ashcraft & Kirk, 2001, and Furst & Hitch, _Memory & Cognition_ 28(5), 2000 (cost of carrying); Cowan, _The Magical Mystery Four_, 2010 (3 to 5 items in working memory); Wadhwa & Zhang, _This Number Just Feels Right_, JCR 41(5), 2015 (round numbers); ONS and Crown Commercial Service writing guides (separators, no .00).

Limit: summaries read, not the full papers, and no study tests example amounts inside an app guide directly.

## Do's and Don'ts

### Do:

- **Do** map every color to a financial concept or state — savings green, income blue, expense amber, deficit red.
- **Do** address every user with "tu", everywhere, on every platform.
- **Do** use the display face for display and amounts: Poppins on iOS, Android and landing, Manrope on web; pair with the platform body font (SF Pro / Roboto / DM Sans / Poppins).
- **Do** keep the emotion zone at the top (constant brand surface, state in the verdict) and the content zone below (neutral warm) wherever a screen has a hero, except on the native apps (see the Two-Zone Rule).
- **Do** use tabular digits (`tabular-nums`) on every numeric amount on web.
- **Do** preserve enough precision for every amount that explains a monetary state; a non-zero cent value must never be presented as zero.
- **Do** route every chip / pill through the platform's chip atom — never reinvent the capsule + padding + count badge in feature code.
- **Do** confirm an unrecoverable local encryption PIN and show the signed-in identity before it is created.
- **Do** consult [PRODUCT.md](./PRODUCT.md) before adding a new pattern — the strategic intent is upstream of every visual decision.

### Don't:

- **Don't** use Revolut's crunchy gradients on content cards. Gradients live in the hero zone and nowhere else.
- **Don't** ship cold banking apps with navy + aggressive charts — that's the explicit anti-reference.
- **Don't** use anxiety red for a spending category or local budget overrun. Reserve it for a global deficit, a genuine error, or an irreversible action; expense lines, rows, pills, and kind tags stay **amber**.
- **Don't** use dense accounting jargon-heavy chrome — Pulpe is for tired humans, not finance nerds.
- **Don't** use display fonts (Manrope, Poppins) in UI labels, captions, or buttons on platforms with a body/display split — body fonts only for chrome.
- **Don't** use raw `#000` or `#FFFFFF` in any chrome — every neutral is tinted toward the warm canvas.
- **Don't** ship side-stripe borders (a >1px colored accent on the left or right edge of a card). Pulpe uses **full borders** + tints, never decorative side stripes.
- **Don't** mix three font families on any single platform. Two max — display + body. Landing uses one (Poppins).
- **Don't** invent a new chip name for an existing affordance, and don't reuse an existing chip name for a new affordance.
- **Don't** ask for a recoverable account password twice; allow visibility, paste, autofill, and immediate requirement feedback instead.
- **Don't** let independently rounded labels disagree about whether money is available, exhausted, or exceeded.
- **Don't** edit this file when the rule is platform-specific — push it down to `ios/DESIGN.md`, `android/DESIGN.md`, `frontend/DESIGN.md`, or `landing/DESIGN.md` instead. This file is for what is **shared**.
