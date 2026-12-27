---
name: Pulpe iOS
description: SwiftUI native — calm naturalism for personal budgeting on iPhone. Inherits cross-platform DA from ../DESIGN.md.
colors:
  pulpe-primary: "#006E25"
  pulpe-primary-on: "#FFFFFF"
  pulpe-secondary: "#406741"
  pulpe-tertiary: "#0061A6"
  financial-income: "#0061A6"
  financial-expense: "#B35800"
  financial-savings: "#157038"
  financial-over-budget: "#905800"
  app-background: "#F7F6F3"
  sheet-background: "#F6F5F1"
  surface: "#FFFFFF"
  sunk: "#ECEAE4"
  segment-thumb: "#FFFFFF"
  accent-wash: "#E2F0E5"
  accent-ink: "#0B4F1E"
  over-wash: "#F6EBDB"
  text-primary: "#1A1C19"
  text-secondary: "#4A4540"
  text-tertiary: "#77706A"
  outline: "#CFC8BC"
  outline-variant: "#E6E2DA"
  point-ring: "#8F877C"
  destructive-wash: "#FBE7E6"
  hero-comfortable: "#14AD45"
  hero-tight: "#D88010"
  hero-deficit: "#C45028"
  home-background: "#F7F6F3" # alias of app-background — the shared canvas
  home-hero-surface: "#CFE8D6"
  home-hero-ink: "#0E3A1C"
  home-hero-support: "#2C5136"
  home-hero-overlay: "#F3F9F5"
  drift-accent: "#C45028"
  destructive: "#C62828"
typography:
  display:
    fontFamily: "Poppins, -apple-system, sans-serif"
    fontSize: "72px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-3px"
  headline:
    fontFamily: "Poppins, -apple-system, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.6px"
  amount-hero:
    fontFamily: "Poppins, -apple-system, sans-serif"
    fontSize: "34px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-1.2px"
  amount-card:
    fontFamily: "Poppins, -apple-system, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1.1
  title:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.4
  list-row-title:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1.3
  metric-label:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "13px"
    fontWeight: 700
    lineHeight: 1.2
  kind-tag:
    fontFamily: "Poppins, -apple-system, sans-serif"
    fontSize: "10px"
    fontWeight: 800
    lineHeight: 1.1
    letterSpacing: "0.7px"
  label-medium:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.2
  button:
    fontFamily: "-apple-system, SF Pro, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    lineHeight: 1
rounded:
  hairline: "1px"
  xs: "4px"
  sm: "8px"
  button: "14px"
  card: "18px"
  surface: "22px"
  md: "24px"
  lg: "30px"
  xl: "32px"
  pill: "9999px"
spacing:
  none: "0px"
  xxs: "2px"
  xs: "4px"
  tight-gap: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  xxl: "24px"
  xxxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.pulpe-primary}"
    textColor: "{colors.pulpe-primary-on}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "52px"
  button-secondary:
    backgroundColor: "{colors.accent-wash}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "52px"
  button-tertiary:
    backgroundColor: "transparent"
    textColor: "{colors.pulpe-primary}"
    typography: "{typography.button}"
    height: "44px"
  button-destructive:
    backgroundColor: "{colors.destructive-wash}"
    textColor: "{colors.destructive}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "52px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.sm}"
    size: "44px"
  button-icon-circle:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.pill}"
    size: "44px"
  button-text-link:
    backgroundColor: "transparent"
    textColor: "{colors.pulpe-tertiary}"
    typography: "{typography.body}"
    padding: "8px 4px"
  segmented-picker-track:
    backgroundColor: "{colors.sunk}"
    rounded: "{rounded.pill}"
    padding: "3px"
  segmented-picker-thumb:
    backgroundColor: "{colors.segment-thumb}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.pill}"
    height: "36px"
  chip-filter-selected:
    backgroundColor: "{colors.accent-wash}"
    textColor: "{colors.accent-ink}"
    typography: "{typography.metric-label}"
    rounded: "{rounded.pill}"
    height: "36px"
  chip-filter-unselected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    typography: "{typography.metric-label}"
    rounded: "{rounded.pill}"
    height: "36px"
  chip-stat-income:
    backgroundColor: "rgba(0,97,166,0.15)"
    textColor: "{colors.financial-income}"
    typography: "{typography.metric-label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  chip-stat-savings:
    backgroundColor: "rgba(21,112,56,0.15)"
    textColor: "{colors.financial-savings}"
    typography: "{typography.metric-label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  chip-stat-expense:
    backgroundColor: "rgba(179,88,0,0.15)"
    textColor: "{colors.financial-expense}"
    typography: "{typography.metric-label}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  card-row:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.xl}"
    padding: "12px 12px 12px 4px"
  sheet-form-container:
    backgroundColor: "{colors.sheet-background}"
    rounded: "{rounded.lg}"
    padding: "16px 20px 20px"
  input-form:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-primary}"
    typography: "{typography.body}"
    rounded: "14px"
    height: "50px"
---

# Design System: Pulpe iOS

> **Doc graph**
>
> - **Strategic foundation:** [../PRODUCT.md](../PRODUCT.md)
> - **Cross-platform visual common:** [../DESIGN.md](../DESIGN.md) — read first; this file inherits everything there
> - **This file:** iOS-native extensions (refonte V2) — tokens, components, Liquid Glass, sheets, SwiftUI patterns
> - **Sibling platforms:** [../frontend/DESIGN.md](../frontend/DESIGN.md), [../landing/DESIGN.md](../landing/DESIGN.md)
> - **No sidecar:** `/impeccable live` (which consumes `.impeccable/design.json`) is browser-only and unsupported on SwiftUI. iOS visual canon lives in this file alone.
>
> Everything in this doc is iOS-only. Cross-platform rules live in `../DESIGN.md` and are not repeated here.

## 1. Overview: iOS Native, Paper Canvas, Tokens-First

iOS is the dominant Pulpe surface. SwiftUI native, iOS 18 deployment target with iOS 26 features behind `#available`. Liquid Glass on navigation only. Every visual value flows through `DesignTokens` (`ios/Pulpe/Shared/Design/DesignTokens.swift`) or `Color+Pulpe` (`ios/Pulpe/Shared/Extensions/Color+Pulpe.swift`); the project rule forbids raw design values, while SwiftLint enforces selected architecture and timing constraints.

**Stack:** SwiftUI + Swift 6 strict concurrency + Xcode (XcodeGen-driven `.xcodeproj`). Tests in Swift Testing (`@Suite` / `@Test` / `#expect`). Lefthook + SwiftLint pre-commit gates.

**iOS-specific characteristics:**

- Deployment target iOS 18, iOS 26 features (Liquid Glass, `.contentTransition(.symbolEffect(.replace))`) gated with `#available`
- Apple HIG 44pt tap target — `frame(minHeight:)` on the **Button**, never on the label
- V2 reading rules: green acts, ink reads, ocre says "dépassé", red is for delete and genuine errors; one row grammar (pointing circle left, chevron right)
- Sheets always declare `.standardSheetPresentation()` to prevent iOS 26 glass bleed
- Compositions tokens layer (`DesignTokens.ChipMetrics`) sits between primitives and feature surfaces

## 2. Colors: Resolved iOS Hex

The seeds in `../DESIGN.md` are abstract. The values below are the **iOS canonical hex** used in `Color+Pulpe`. Light mode unless noted; dark mode uses dynamic counterparts.

### Brand and action

**Green acts, ink reads.** One action colour carries every control; text and amounts are ink, never green or black-on-green.

- **Action** (`#006E25`): `Color.pulpePrimary`. Primary button, FAB, links, focus ring, switch. Dark: `#7EDB83`. White on it is 6.4:1.
- **Action wash** (`#E2F0E5`, dark `#1F3B27`): `Color.accentWash`. Secondary button, selected chip, empty-state disc.
- **Action ink** (`#0B4F1E`, dark `#A6E6AA`): `Color.accentInk`. Text and glyphs on the wash.

### Financial Accents (bars and dots only)

- **Income** (`#0061A6`): `Color.financialIncome`. **Savings** (`#157038`): `Color.financialSavings`. **Expense** (`#B35800`): `Color.financialExpense`. Amounts stay ink. The income blue and the expense orange tint two places only, the icon discs of the onboarding preview and of Bienvenue; everywhere else the nature is read in words, never in a colour. A bar that fills up (a prévision, the month) is ink, whatever its nature.
- **Over / ocre** (`#905800`, dark `#E5A33A`): `Color.financialOverBudget`, wash `#F6EBDB` (dark `#3A2A10`): `Color.overWash`. "Dépassé" in words, never red, and never ochre for anything else: not a chosen chip, not a gauge still under its forecast.

### Forest Surface

No page of the signed-in app sits on the forest. It stays on the entry screens (welcome, login).

The hero surface is the brand forest, never tinted by financial state. Ratios measured by `HeroContrastTests` (WCAG 2.1, text 4.5:1, non-text 3:1):

| Token                      | Light                                 | Dark      | Ratio on `heroSurface`    |
| -------------------------- | ------------------------------------- | --------- | ------------------------- |
| `Color.heroSurface`        | `#0E3A1C`                             | `#0B2E16` | 11.4:1 vs `appBackground` |
| `Color.heroSurfaceTop`     | `#14512A`                             | `#0E3A1C` | top gradient stop         |
| `Color.heroInk`            | `#FFFFFF`                             | `#F3F9F5` | 12.8:1                    |
| `Color.heroInkSecondary`   | `#CFE8D6`                             | `#CFE8D6` | 9.9:1                     |
| `Color.heroTile`           | `heroInk` @ `Opacity.heroTile` (0.12) | same      | surface, not a signal     |
| `Color.heroAccentPositive` | `#7EDB83`                             | same      | 7.5:1                     |
| `Color.heroAccentCaution`  | `#E5A33A`                             | same      | 5.9:1                     |
| `Color.heroAccentInfo`     | `#5AA8E0`                             | same      | 4.9:1                     |

The previous state-tinted heroes (`#14AD45`, `#D88010` under white ink) measured 2.96:1 and 2.99:1 — refused.

### Surface

- **Canvas / bg** (`#F7F6F3`): `Color.appBackground`. Dark: `#121611`. Warm paper, the default surface of every screen.
- **Card** (`#FFFFFF`, dark `#1A1816`): `Color.surface`. Radius 22, soft two-layer shadow (`pulpeSurfaceCard()`).
- **Sheet** (`#F6F5F1`, dark `#121611`, the paper): `Color.sheetBackground`.
- **Sunk** (`#ECEAE4`, dark `#2A2826`): `Color.sunk` (= `surfaceContainerHigh`). Segmented track, impact block, neutral banner, settings tile.

### Text

- **Ink** (`#1A1C19`, dark `#F5F3EF`): `Color.textPrimary`. Text and amounts. Never `#000`, never a fill.
- **Ink 2** (`#4A4540`, dark `#C4BCB3`): `Color.textSecondary`. Captions, 13pt minimum, 8.4:1.
- **Ink 3** (`#77706A`, dark `#A39C94`): `Color.textTertiary`. Placeholders, struck-through "before" figures, chevrons. Never the only carrier of meaning.

### Lines

- **Line** (`#E6E2DA`, dark `#3A3733`): `Color.outlineVariant`. Row dividers, form-card border.
- **Line 2** (`#CFC8BC`, dark `#4A4640`): `Color.outline`. Input and unselected-chip border.
- **Ring** (`#8F877C`, dark `#8A837A`): `Color.pointRing`. The unpointed circle, 3:1 on white.

### Destructive

- **Red** (`#C62828`, dark `#FF6B6B`): `Color.destructivePrimary`, wash `#FBE7E6`: `Color.destructiveBackground`. Delete and genuine errors (wrong code, rejected sign-in, failed request), never an overrun.

### iOS-Specific Named Rules

**The Paper Canvas Rule.** Every screen sits on `Color.appBackground` with white cards (`pulpeSurfaceCard()`), its loading, empty and error states included (`LoadingView`, `PulpeEmptyState`, `ErrorView`). The month and the account live in the native navigation bar.

**The One Ledger Rule.** Every list is a grouped card, rows separated by hairlines (`Color.outlineVariant`). A row is `PulpeListRow`: leading 28pt `PointCircle` (2pt `pointRing` ring; pointed = a hand-drawn tick alone, `HandTick` in `handMark` ink, the ring gone and no disc), 16pt semibold title, one 13pt `ink2` fact, trailing Poppins 700 16pt amount in ink, `RowChevron` when the row opens something, 60pt minimum. No category icons in rows. A pointed row keeps full opacity: no dim, no strikethrough. The circle is the pointing control; a leading swipe on the row is the second path to the same toggle.

**The Three Families Rule.** At most three chip families are visible on a screen. Any 1-of-N choice is a `SegmentedPicker`. `PulpeChip.muted` never sits on the bare canvas. Stat tiles set side by side go in a `HeroMetricTileRow`, not in chips.

**The Home Ledger Rule.** Under the hero, everything on the page is a **titled block on a card**, never a run of rows on the bare page; « À faire » titles itself with `HomeTodoHeader`, the hand-written note included. A section names itself with `SectionHeader`, inset by `Spacing.xs` so its title starts under the page title while the cards sit 4pt further out — the section title, an optional amount under it, and, when there is somewhere to go, a **named** link (`Tout voir`, `Budget`) rather than a bare chevron. That header sits on the page background, outside the card, so the card boundary marks where the section's content starts. Under it, one card (`pulpeRowCard()` — the shared card fill plus the subtle lift) carries the rows. A row opens on its pointing circle or its name, never on a category icon. A hairline may separate rows **inside** a card and nothing else — on the bare page a rule divides nothing and reads as unfinished. Activity groups its rows by day, the day named once above its card instead of repeated under every row. `SectionHeader` owns the screen's only Dynamic Type branch; the rows below it wrap rather than re-stack. The rule is not the home's alone: `SectionHeader` lives in `Shared/Components/`, the savings-goal detail names every one of its sections with it, and budget detail carries the same rail and the same `pulpeRowCard()` — a card with the fill but no lift reads as a different radius, not as a quieter one.

## 3. Typography: iOS Resolved Scale

Poppins for titles and amounts; SF Pro (system) for everything else: labels, captions, buttons, body text. Dynamic Type respected on all body and label roles.

Poppins ships as four static files, one weight each: Medium (500), SemiBold (600), Bold (700), ExtraBold (800). A role names its face by PostScript name (`Font.custom("Poppins-Bold", …)`), never through `.weight()`: SwiftUI does not synthesize a bolder weight, and a missing face falls back to the system font without any error. `TypographyTests` proves the four files are bundled and registered; a misspelled name inside a role is caught only on screen.

### Hierarchy (iOS values)

- **Hero** (Poppins 800, 52pt, tracking `-2`): `PulpeTypography.heroAmount`; currency suffix 0.42em, ink2 (`heroCurrencySuffix`).
- **Big** (Poppins 800, 36pt): `bigAmount`, with its 15pt currency suffix `bigCurrencySuffix`.
- **Large title** (Poppins 800, 34pt, tracking `-0.4`): `pageTitle`, with a 15pt ink2 subtitle (`PageHeader`).
- **Section** (Poppins 700, 21pt): `sectionTitle`. **Status title** (Poppins 700, 20pt): `statusTitle`, for empty states and the reminder sheet; a `StatusScreen` title is `statusPageTitle` (Poppins 800, 28pt) on a page and `statusSheetTitle` (Poppins 700, 24pt) in a sheet.
- **Home verdict sentence** (Poppins 600, 20pt): `verdictSentence`.
- **Hand note** (Poppins 500, 15pt): `handNote`.
- **Body** (SF 17): default content. **Button** (SF 17 semibold); small button and chip 15 semibold (`chipLabel`).
- **Row title** (SF 16 semibold): `rowTitle`. **Row amount** (Poppins 700, 16pt): `rowAmount`.
- **Caption** (SF 13, ink2): `captionRegular`. 13pt is the floor for any text.
- **Impact "after"** (Poppins 700, 17pt): `impactAmount`, the figure of an `ImpactBlock` whose title only names it. Its "before" is `impactAmountRegular` (Poppins 500, 17pt, the lightest Poppins shipped).
- **Title over two lines** (`titleLineHeight(_:)`): Poppins spaces its lines wide, so a wrapping title names its line height: `TitleLineHeight.display` (1.06) for Bienvenue and « Nouveau dans Pulpe », `.question` (1.15) for an onboarding question. Before iOS 26 the font keeps its own.
- All roles scale with Dynamic Type (`relativeTo:`).
- Poppins has no fixed-width digits: `.monospacedDigit()` on a Poppins role changes nothing, so a figure that changes under the finger can shift its width.

Legacy display roles (`displayYear`, `amountHero`…) remain for screens not yet rebuilt.

Live tokens: `ios/Pulpe/Shared/Styles/Typography.swift`.

### iOS-Specific Named Rules

**The Stable Amount Rule.** Every displayed amount, totals included, shows its cents only when it has some, all or nothing: `50 CHF`, `1'234.56 CHF`, never `50.00 CHF`, `50.5 CHF` or a total rounded to the franc. `Decimal.asAmount(for:)` decides it at the cent and every `asCurrency` / inline / signed variant builds on it, same rule as the web (`.claude/rules/03-frameworks-and-libraries/webapp-currency-formatting.md`). A condition that shows or hides an amount tests the value at the cent (`rounded(2)`), never rounded to the franc. One exception: the weekly notification's « environ X à dépenser » estimate is rounded to the franc on purpose, and its « épuisé » condition tests that same rounded figure so it never reads « environ 0 CHF », like Android.

**Account reconciliation.** Its pointed-balance breakdown keeps spending and savings on separate rows, matching the existing iOS realized-balance sheet. Web and Android combine those rows as checked outflows; this is an intentional presentation difference, not a different formula. Both savings and spending are subtracted, and the total and verdict remain identical across platforms. Every reconciliation amount uses the user's currency, with its cents whenever it has some, so a one-cent gap reads `0.01`.

**The Hero Flat Rule.** The month hero (`BudgetDetailHero`) is flat on the paper canvas: no card, no border, no shadow. The figure is `HeroAmount`: Poppins ExtraBold 60pt units, 32pt cents, the currency in Poppins Bold 16pt `textSecondary` on the same baseline, all in `Color.textPrimary`; a short month turns the figure ochre with a true minus. Under it, the caption (« Disponible à dépenser », « Disponible prévu » for a month not started, « À combler » when short) with the « Le calcul » link, then the `AvailableSplit` gauge. A short current or coming month adds one full-width small secondary button, « Couvrir avec mon épargne ». A hand note (`HandNote`, Poppins 15 tilted -3° with a drawn arrow) says how long the month still runs, today not counted (« pour 21 jours »), or when it starts (« dans 22 jours »); it is dropped when the month is short, over or on its last day, and loses its arrow at accessibility sizes. The savings-goal detail hero keeps the flat rule: a highlighted `HeroAmount` in `Color.textPrimary`, the only other colour from the progress bar underneath.

**The One Highlight Rule.** A highlighter band (`textHighlight`, `Color.highlight` `#C2F3B5`, dark `#2E6B3C`) marks at most one figure per screen, behind text only: the band covers 0.92em at the baseline, overhangs 0.16em each side (0.08em of it reserved in the layout), its corners slanted like a felt pen. It never sits under a negative figure (the ochre says enough) nor under hidden amounts (its width would give away the digit count). Ink on it clears 4.5:1 in both themes (`HeroContrastTests`).

## 4. Elevation

Pulpe iOS is **flat by default with restrained tonal layering**. Shadows are diffuse and warm-tinted; they never define structure, only state. Live tokens: `DesignTokens.Shadow`.

### Shadow Vocabulary

- **Card** (V2, two layers `0 1px 2px rgba(40,32,20,.06)` + `0 6px 20px -10px rgba(40,32,20,.16)`): `pulpeSurfaceShadow()`, white cards. In dark mode the shadow shows nothing: a 0.5pt light hairline (`pulpeCardBorder`, `Color.rowCardBorder`, clear by day) takes over. The shared card styles carry it; a surface that calls the shadow alone adds it itself, as the goal tile and the keypad keys do.
- **Floating action** (`0 8px 20px -8px rgba(0,80,30,.55)`): `Shadow.floatingAction`, the FAB only.
- **Subtle** (`0 1px 2px rgba(0,0,0,0.05)`): Legacy per-row card lift.
- **Elevated** (`0 4px 8px rgba(0,0,0,0.08)`): Modals, dialog surfaces. A dialog over the dimmed screen sits on `dialogSurface`: paper by day, the card colour `#1A1816` by night, where paper would melt into the dimmed backdrop.
- **Input** (`0 2px 6px rgba(0,0,0,0.04)`): Auth and currency input field rest state.
- **Toast** (`0 4px 8px rgba(0,0,0,0.10)`): Toast notifications.

### iOS-Specific Named Rules

**The Glass Restraint Rule.** iOS 26 Liquid Glass appears on **navigation only** — toolbars, tab bars, floating buttons, sheets with partial detents. _Never_ on content cards, list rows, or text. The system handles this for standard navigation components; custom views must `.glassEffect()` only on navigation chrome. Pre-auth flows (welcome, login, onboarding) may use glow / shadow for brand expressivity; the authenticated app stays restrained.

**The Hero Depth Rule.** The depth of a forest card is a two-stop gradient (`heroSurfaceTop` → `heroSurface`). Nothing else: no inner glow, no glass, no border on tiles (a translucent tint, never a solid stroke).

**The Sheet Background Rule.** Every sheet must declare `.standardSheetPresentation()` (which bundles `.presentationBackground(Color.sheetBackground)` + detents + drag indicator + corner radius). iOS 26's Liquid Glass bleeds through any sheet without an explicit presentation background. **No exceptions.** Custom-background sheets (gradient sheets like RecoveryKey) declare `.presentationBackground { ... }` explicitly.

## 5. Components

Live in `ios/Pulpe/Shared/Components/` and `ios/Pulpe/Shared/Design/PrimaryButtonStyle.swift`.

### Buttons

- **Shape:** Capsule, 52pt (`FrameHeight.button`), 17pt semibold. `.small` size: 40pt, 15pt, hit area still 44pt.
- **Primary (`PrimaryButtonStyle`):** `pulpePrimary` fill, `textOnPrimary` label; disabled = `primaryContainerDisabled`. One per screen. Never black.
- **Secondary (`SecondaryButtonStyle`):** `accentWash` fill, `accentInk` label, no outline.
- **Tertiary (`TertiaryButtonStyle`):** green text, 44pt, no fill.
- **Destructive (`DestructiveButtonStyle`):** `destructiveBackground` fill, red label. Only for irreversible actions.
- **Icon / Icon Circle / Text Link / Plain Pressed:** unchanged (44pt minimum hit area, pressed opacity).
- **Press feedback:** scale `0.96` on the capsule buttons (`Animation.pressedButtonScale`), none under Reduce Motion.

### Chips & Pills (PulpeChip atom)

The Budget Detail filter rail uses `PulpeChip` (`ios/Pulpe/Shared/Components/PulpeChip.swift`) with three styles and two sizes. **Feature code never composes chips ad-hoc** — SwiftLint custom rule `no_adhoc_capsule_chip` enforces this.

- **`PulpeChip.Style.selected`:** on. `accentWash` fill, 1.5pt `pulpePrimary` ring, `accentInk` label, leading check (unless the chip has its own icon). Never solid black.
- **`PulpeChip.Style.outlined`:** off, default. `surface` fill, 1pt `outline` (line2) inset border, ink label.
- **`PulpeChip.Style.muted`:** `Color.surfaceContainerHigh` fill, no border. Reserved for stat / informational chips on tinted hero surfaces or cards — **never on the bare `appBackground`**, where the fill is indistinguishable from the canvas (1.04:1).
- **`PulpeChip.Style.semantic(_:)`:** **the default for any state or informational chip.** One semantic color carries both the wash (`Opacity.badgeBackground`) and the ink. Savings green (`financialSavings`) covers the whole savings-and-planning family — the goal status badge, the "Objectif : X" link on a saving prévision, and the "Lissé" / "Dépense lissée" chips. A trailing chevron takes no color of its own so it inherits the chip's ink.
- **`PulpeChip.Style.tinted(surface:foreground:)`:** explicit fill + ink pair, no border. Reserved for the cases `.semantic` can't express, where wash and ink are deliberately different colors: the dashboard hero (`HomeHeroCard`) and the paused savings goal (neutral wash, readable secondary ink). The chosen pair must separate from the actual backdrop.
- **`PulpeChip.Size.standard` / `.prominent`:** both 36pt visual (`FrameHeight.chip`), 44pt hit area padded out and back in; `.prominent` only widens the horizontal padding.
- **`FactChip`:** the small read-only chip that states a fact on a row (« Par défaut », « Hors total », « Découvert »). `.neutral` by default, `.accent` for what the app picks by itself, `.over` for money past its limit. It reads as a fact, never as a control; anything that looks tappable is a `PulpeChip`. One case answers a tap: an account's « Par défaut », which explains what the default account does.
- **No `.compact`:** Pulpe pillar `Légèreté` excludes tight density.
- **Disabled state:** `opacity(DesignTokens.Opacity.disabled)`, no tap, no haptic. Used on filter pills with count = 0 (except `.all`).

### Segmented Choice (SegmentedPicker)

Every 1-of-N control (nature, Une seule fois / Lisser, Total / Par mois, Devise, Statut)
goes through `SegmentedPicker` (`ios/Pulpe/Shared/Components/SegmentedPicker.swift`) — never
free-floating pills, whose unselected options read as bare text and blur into the chip
families around them.

- **Rendering:** a `sunk` capsule track with 3pt padding, 36pt segments; the selected segment is a `segmentThumb` capsule (white with a small shadow by day, line2 `#4A4640` with no shadow by night) and ink text, the others ink2. A check (`checkmark`) stands before the selected label; its place is kept on every segment so no label moves or shrinks when the choice changes, and it is hidden from VoiceOver, which already reads the `.isSelected` trait. Built from buttons (44pt hit area, `.isSelected` trait, Reduce Motion respected), so the track still separates segmented _choices_ from chip _actions_.
- **Stacking:** the segments stack one per line in a `CornerRadius.card` track, labels wrap, at accessibility sizes and as soon as one label would not fit its equal share of the width at full size. The room decides, not a text size: at the default size the three savings origins of the budget sheet stay side by side inside their card in French and stack in German, whose « Zurückzulegen » has no shorter word, while the years stay side by side at xxxLarge.
- **Labels are plain `Text`** (emoji allowed — Devise reads `🇨🇭 CHF`).
- The wrapper adds the optional form-field title (13pt semibold ink2) and `.sensoryFeedback(.selection)`.

### Cards / Containers

- **Per-Row Card (Budget Line / Transaction Row):** a `PulpeListRow` inside a grouped white card. Pointed rows keep full opacity (no dim, no strikethrough). Tap on circle toggles pointed; tap on row opens the detail sheet.
- **Hero (Budget Detail):** no card, see The Hero Flat Rule. Sections follow it directly: Poppins 21 title, Poppins 16 `textSecondary` total, one white card of rows ending in « Ajouter »; a movement filed on no forecast is a row of its kind's section, « Imprévu · 5 déc. ».
- **Month gauge (`AvailableSplit`, budget and model heroes):** two tones, not three parts. One 10pt bar with straight joints: ink (`textPrimary`) for what is already committed (expenses plus savings, over the income), `gaugeRemaining` green (`#AAEC96`, dark `#3E8E52`) for what remains, set apart by a 2pt gap of the background colour. Forecasts already exceeded and expenses filed on no forecast turn the end of the ink ochre (`financialOverBudget`) by the width of what they add; a month that is short turns the whole track ochre and the ink is the share of the income. One legend line under it: « 79 % engagé » then « Dépenses 4’094.80 · Épargne 1’088 », a part at zero not cited, stacked when it does not fit. An end that exists is never drawn under 2pt (`ProgressBar.minVisibleTip`): at 101 % the ochre must still be seen. The budget list keeps its own rounded `SegmentedBar`.
- **Hero Surface (Dashboard — `HomeHeroCard`, V2 `Main`):** Flat on the paper, no card, no wash. The month and « Jour N sur M » sit in the bar's middle, the eye and the avatar on its trailing side. The figure is centred at the Home's own size (`HeroAmount` `.home`: 78pt units, 40pt cents in secondary ink, 20pt currency 8pt after), unsigned unless negative and ochre when the month is short. Under it, when the money has to last until (« à dépenser d’ici le 24 novembre »), then the state sentence with one highlighted run, then « Le calcul ». The sentence steps aside when prévisions are past their plan (« À faire » says it on its first row) or the month is short, where « Couvrir avec mon épargne » takes its place. The curve then runs edge to edge, 150pt tall, zero on its bottom edge: a filled area under the real stroke up to today, today's dot with « aujourd'hui » written by hand, and the dotted trend to the period's end. No plan stroke: the area already reads as what is left. Pay day's date sits bottom left, the period's end bottom right, just above the strokes when they leave no room under them. « À faire » follows 20pt below, its title written over by « commence par là » and an arrow down to the first row.

  The curve holds no text but its two dates and « aujourd'hui », so its height is fixed. The real stroke is `handMark` over the `chartArea` fill; once the month is short the stroke turns plain ink over `chartAreaShort`; the trend is a dotted `textTertiary` stroke, every element clearing 3:1 against the paper in both schemes. On the first day there is no area yet: the dot and the dotted trend alone. « aujourd'hui » sits above and right of the dot, or under it when the dot is near the top, left of the dotted stroke so the two never cross (right of it on day 1); in the second half of the period it goes under the dot too, or over a dot too low to leave it room, inside the trailing edge and clear of the end date. The trend is the pace at which the month has left its plan, carried over the days left and shrunk toward the plan by how few days are known (`BalanceTrajectory.trendBalance`, `Chart.trendPriorDays`), leaning on `DriftHistory` once the backend has closed months. A finger on the curve shows the day touched in the figure (« Réel le 10 décembre · Prévu … »). The reading keeps to the room of the text at rest, so the curve never moves under the finger: a longer one is written smaller, never cut, even under the 13pt floor (English and German on a 320pt pane, Italian at its longest). A vertical pull scrolls the page. The hero figure stays the estimate; the trend is never the first number. Amount masking and a spoken trajectory for VoiceOver (« Ce qu’il te reste jour après jour : … ») are mandatory.
  On the open iPhone Duo (`HomePanes`) the hero fills a fixed left pane, 48 % of the safe width behind a hairline, and the lists scroll alone on the right. The month and « Jour N sur M » are centred over that pane, level with the bar's buttons, and the bar carries no title. They stay there when the lists scroll and the bar steps aside, like the title of a list beside its page (`keepsTopInsetWhileScrolling`). The block is centred between the title and the curve, its gaps 10, 26 and 16pt, its sentence broken into even lines (`BalancedLines`); the pace is left to « Le calcul ». The curve touches the left edge, the hairline and the bottom of the screen: 32 % of the window, 150 to 240pt, its dates 30pt up. With no curve the block centres on the whole height; when the height is short, it scrolls under the title. The skeleton uses the same panes.

- **Figures sheets (« Le calcul », « Suivi du budget »):** the figure on the paper (`HeroAmount` `.compact`) under its label, then `FormCard`s of `FormulaRow`s ending on the total, and a pinned button on `sheetFooter()`. « Suivi du budget » goes from « Pointé » to « Disponible à dépenser » by what is still to come in and out, then « Ce que tu as pointé »: Dépenses, Revenus, Épargne in ink, with the thin `ForecastBar`, ochre only past the plan. The report row of a month opens the previous month itself, pushed on the same stack.
- **Context Link Row (`ContextLinkRow`):** Tappable card linking a detail screen to the set its subject belongs to — the occurrences of a lissage, the objectif a prévision funds. Semantic icon (`actionIcon`; the savings green for a goal, `textSecondary` otherwise) → title (`listRowTitle`, `textPrimary`, wraps rather than truncates) → `chevron.right` (`caption`, `textTertiary`). Carries its **own** surface via `pulpeCard()`, never the host's: the same row sits in a `List` and in a `ScrollView`, and a host-provided background renders it as a full-bleed system band in one and a bare line in the other. Hosting it in a `List` therefore needs `.listRowCustomStyled()` + `.listSectionSeparator(.hidden)`.

### Inputs

- **An amount never has a frame.** One amount to type is a large figure (`HeroAmountField`); several are bare rows, the label on the left and the figure on the right (`OnboardingAmountRow`, the account rows of « Comparer avec mes comptes », the simulator's month row). The green caret, a grey zero as placeholder and the VoiceOver label carry the field, the reconciliation rows add the error colour, and a tap on the figure, or on a named account's label, focuses the amount.
- **A text field keeps its frame (`FormTextField`, `AuthTextField`):** `surface` fill, 14pt radius, 1pt `outline` border, 50pt minimum height, 17pt text; focused = 2pt `pulpePrimary` border; placeholder in `textTertiary`, set through `prompt:` since the system's grey is too pale. The caret is green everywhere, from the `.tint` at the app's root (`PulpeApp`). Optional label above (13pt semibold ink2). Tapping anywhere on the field focuses it via `.contentShape(.interaction, Rectangle())` + `onTapGesture`. One exception, drawn by the board: the onboarding first name is typed large with no frame (`FirstNameStep`).
- **Form Card (`FormCard`):** white, 18pt radius, 1pt `outlineVariant` border, 52pt rows (`ListRow.formRowHeight`) separated by `FormRowDivider`.
- **Hero Amount Field (`HeroAmountField`):** the typed figure in ink, the currency as a suffix, a caption under it. `.sheet` centres it at the sheet's size; `.page` sets it at the month's size (Poppins 800 60) on the page's leading edge, as on the income step.

### V2 building blocks

- **`PulpeListRow`:** the row grammar above. **`SectionAddRow`:** 52pt "add a prévision" row, green 15pt semibold text, 28pt `accentWash` disc with a plus.
- **`ImpactBlock`:** what an action does to a figure: `sunk`, radius 16, optional caption. A grey trend glyph (`chart.line.downtrend.xyaxis`, `uptrend`, `flattrend`), hidden from VoiceOver, sits before the title, which is 16pt semibold in ink, never tinted. A title that states the move (« Ton disponible baisse de 600 ») reads like the web: under it, "before" 13pt regular in ink2, never struck through → "after" 13pt bold. Account lines below the divider use the same pair. A title that only names the figure (« Disponible de départ ») keeps the figure the block's largest text: "before" `impactAmountRegular` in ink2 → "after" `impactAmount`, both in Poppins. A figure with no "before" names its currency beside it, or a word in its place (« inchangé »); a model's « Disponible de départ » stays bare.
- **`InfoBanner`:** radius 16, 15pt; `.neutral` (sunk), `.over` (over-wash, ocre glyph), `.ok` (accent wash), `.err` (red wash, red glyph). Never a button.
- **`EmptyStateCard`:** the empty state of a root page, a white card under its title: 56pt `accentWash` disc, 20pt bold title, an optional 15pt ink2 sentence, one primary button as wide as its label. **`PulpeEmptyState`:** the same disc, title and sentence straight on the page, without an action. **`StatusScreen`:** the full-screen version for maintenance, error and update.
- **`NetWorthBreakdownCard`:** « Répartition aujourd'hui », a drawn flow diagram (assets, categories, gross, then debts and net worth) in a `surface` card; sideways scroll below `sankeyMinWidth`, bands at `sankeyBandOpacity`, debts and net worth below zero in the ocre ink, never red; one VoiceOver summary for the whole drawing: the totals, then each Type and each debt Type with its amount, once (the legend stays hidden from VoiceOver). At accessibility sizes the drawing keeps only its bands and the labels move to a legend under it, since points-sized bands cannot hold large text.
- **`SettingsRow`:** 32pt `sunk` tile (radius 9, ink2 glyph), title, ink2 value, chevron. The settings pages (Compte, Préférences, Mes tags, Connexions) are a `ScrollView` of `SettingsGroup` cards under a `PageHeader`, not a `List`. **`PageHeader`:** 34pt bold large title and 15pt ink2 subtitle.
- **Toast:** `surface` card radius 20, soft shadow, the type's icon (the hand tick for an undoable deletion), bold green action.

### Widgets (home screen)

- **Ground:** `surface` behind the whole widget (`pulpeWidgetBackground()`), never the system material, so a widget reads as a Pulpe card in light and dark. Poppins ships in the widget extension: amounts use the same `rowAmount` / `amountXL` as the app.
- **Ledger grammar:** titles in `rowTitle`, so the amounts dominate, not the header; rows split by the app's `outlineVariant` hairline (`WidgetHairline`), none after the last row, one above the add row in medium and large.
- **« 12 prochains mois » (`YearOverviewWidget`):** the current month and the 11 after it, each with its disponible. Small: the current disponible in `amountXL`, then 3 months. Medium: « Prochains mois » (it shows 6) with a 44pt green plus aligned on the amounts' right edge, then 2 columns of 3. Large: « 12 prochains mois », 2 columns of 6, then « Noter une dépense ». Each month leads with an 8pt mark: green disc = current month, `pointRing` ring = budget exists, dashed ring and « à créer » = no budget yet. The current month's name is `rowTitle` in `textPrimary`, the others `rowTitleRegular` in `textSecondary`. The first month of a new year carries its year under the name. In medium and large, a month with a budget opens it; the small widget opens the current budget.
- **« Ajout et pointage » (`CurrentMonthWidget`):** « À pointer · N » in `metricLabel` `textSecondary` with the disponible, then the next lines to point (small 1, medium 2, large 5, each in a fixed slot so a short list keeps its rows in place) with the app's point circle: 28pt `pointRing` ring, green disc with check once pointed, 44pt target. This disc is the widgets' one exception to the hand tick: no validated board draws a widget, so they only follow the app's font. A tap on the circle points the line through `PointItemIntent` without opening Pulpe; elsewhere the medium and large open the budget, the small opens « Noter une dépense ». Incomes keep their `+` as in `PointRow`.
- **Add row:** 28pt `accentWash` disc with a green plus and the green « Noter une dépense » label (« Noter » in small). 44pt tall in large widgets; the medium keeps the disc's 28pt, it has no room for more. A small widget takes no `Link`, so its add row is a label and the widget's own tap opens the sheet.
- **Amounts stay private:** names and amounts carry `privacySensitive()`, so the system can redact them while the phone is locked.

### Sheets

- **Sheet Form Container (`SheetFormContainer`):** `NavigationStack > ScrollView > VStack`. Inline navigation title, leading close button (`SheetCloseButton`), `sheetBackground` background, `padding.xl` horizontal, `SheetForm.topInset` (10pt) top and `SheetForm.blockSpacing` (18pt) between blocks, `padding.xl` bottom; form rows are 52pt (`ListRow.formRowHeight`). Auto-focuses the first field as it appears. Always declared with `.standardSheetPresentation()`.
- **Detents:** Default `[.large]`; explicit `[.medium, .large]` only when partial-detent Liquid Glass is desired. A short form over its page (adding a line during onboarding) takes `SheetForm.shortHeight`; « Mot de passe oublié » takes `forgotPasswordHeight`, then `resetLinkSentHeight` for its message, both growing with the text. All take `[.large]` at accessibility sizes. To move between two heights, keep both detents and change the selection: iOS animates it, and jumps when the set changes.
- **Keyboard:** the field being typed into and its message stay whole above the pinned button: `keepsFocusedFieldVisible`, already in `SheetFormContainer`, added by a form with its own `ScrollView`. It only finds a field tagged `.id(field)`: a form that pins its button (`pulpeStickyBottomCTA`) tags its fields. A pinned button never comes with the keyboard toolbar (`hasPinnedButton`, no `keyboardFieldNavigation`), because iOS can lay the button under it: the return key moves to the next field and, with `hasPinnedButton`, scrolling closes the keyboard.

### Navigation

- **NavigationStack (typed destinations):** `NavigationStack(path: $path)` with feature-scoped `enum Destination: Hashable`. Never `NavigationView` (deprecated). Never `NavigationLink` without typed destination.
- **Tab Bar (`MainTabView`):** Native SwiftUI `TabView` with four navigation destinations: Accueil, Budgets, Objectifs and Modèles, plus Patrimoine after Objectifs while the `net_worth` flag is on. The system owns its material, safe-area reservation and keyboard adaptation. Never place a creation action in the tab bar or replace the system bar with custom chrome.
- **One composition per tab.** Each root tab reads in its own shape, so a glance tells where you are; never give two tabs the same one. All four carry the eye and the avatar in the bar (`TabBarAccountItems`, hidden while the tab is empty, the avatar alone while it loads; on the open iPhone Duo the page beside the list carries them, the list has no bar and its title is level with theirs, `ListPaneTitle`); Budgets, Objectifs and Modèles add the Poppins large title on the paper:
  - **Loading:** the title is the real one, outside the shimmer, and every block waits at its final place (`SkeletonLine` takes the height of the text it stands for). Beside a list still loading, the coming page's skeleton; beside an empty list, bare paper, no text.
  - **Accueil, the figure:** the month's figure centred, its state sentence highlighted, its curve edge to edge, « À faire » first.
  - **Budgets, the grid:** the year's twelve months on four columns (`YearMonthGrid`), each with what it left, the month being lived circled by hand (`HandRing`), a month without a budget dashed; then « En cours » and « À venir » as rows. A closed month opens from its cell.
  - **Objectifs, the tiles:** « X mis de côté » under the title, the tab's only highlight; goals in progress as two-column tiles (one column at accessibility sizes) whose wash rises to their progress (`SavingsGoalTile`), closed by « Nouvel objectif »; paused and reached goals stay rows.
  - **Modèles, the list:** one card of rows, the default model first with its « Par défaut » tag, then « N modèles sur 5 possibles ». No figure, no highlight.
- **Mon patrimoine:** the Patrimoine tab (`NetWorthTab`), shown only behind the `net_worth` flag. When the flag is off and Patrimoine is the selected tab, the app returns to Accueil.
- **Floating add (`FloatingAddButton`):** one global "+" on the root tab screens, bottom trailing above the tab bar: 62pt solid `pulpePrimary` circle (never glass), white 26pt plus, `Shadow.floatingAction`. Hidden on pushed pages. Root scroll content under it takes `pulpeRootBottomInset()` (120pt, `Layout.rootBottomInset`) so no row hides under the bar and the button. Patrimoine has no floating add: its toolbar "+" adds an avoir, and its root keeps the standard bottom inset.
- **Contextual creation:** The owner screen presents the action closest to the object it creates. Accueil uses a visible, labelled content action for an operation. Budget detail spends its one filled content action on adding a forecast, in the same shape and on the same `Spacing.xxl` rail the Accueil gives to recording an operation; the action that only reads the month back stays a bare `topBarTrailing` glyph, which iOS 26 dresses in its own Liquid Glass, so the two never compete for the same weight; a future month adds an `ellipsis.circle` overflow menu beside it that holds its one destructive entry, "Supprimer ce mois". Root lists use their native toolbar action; local form additions stay inside their section. Every icon-only action has an explicit accessibility label and a 44pt minimum target.
- **Visibility:** Follow the system `TabView` behavior. Do not derive tab-bar visibility from navigation depth or keyboard notifications; hide it only when an explicit immersive flow requires it.
- **Sheet Forms vs Push:** Sheets for modal forms and detail edits. Push for hierarchical content (budget → budget detail → line detail). `.fullScreenCover` for immersive flows (auth, onboarding).

### iOS-Specific Named Rules

**The No Magic Values Rule.** Every visual value flows through `DesignTokens.*` (spacing, corner radius, opacity, animation, border width, frame heights, icon sizes, chip metrics) or `Color.*` from `Color+Pulpe`. Raw `#000`, raw `Color.white`, raw padding `16`, raw radius `12`, raw `lineWidth: 2` are all **prohibited**. If no token matches, add a named token to `DesignTokens` first, then use it.

**The Tap Target Rule (iOS).** Every interactive element has a 44×44pt minimum hit area (Apple HIG). The `frame(minHeight: 44)` goes on the **Button**, never inside the label — putting it on the label inflates the visible background. Pair with `.contentShape(...)` so the full hit area is tappable. Icon buttons use `IconButtonStyle()` or `CircleIconButtonStyle()` which encode this.

**The Form Rule.** Every add or edit form reads top to bottom in the same order: the segmented choices the form needs (nature, once/spread, total/monthly, recurrence), the hero amount with its quick chips, a "what" `FormCard` (description, tags), a "details" `FormCard` (date, pointed, goal or origin), then one primary CTA. Atoms inside a card wear `style: .row`; a form-specific block such as the spread section sits below the details card. A card that would be empty is not drawn.

**The Chip Composition Rule (iOS implementation).** Chips and pills are **never** composed ad-hoc from `Capsule().fill(...)` + padding + text in feature code. They go through `PulpeChip` in `Shared/Components/`. SwiftLint rule `no_adhoc_capsule_chip` (warning) enforces this; legacy decorative shapes (progress bars, hero accents, toast rails) are explicitly excluded by path. New ad-hoc chips fail the lefthook gate.

## 6. Do's and Don'ts (iOS-specific)

### Do:

- **Do** route every visual value through `DesignTokens.*` (Spacing/CornerRadius/Opacity/Animation/BorderWidth/FrameHeight/IconSize/ChipMetrics) or `Color+Pulpe` semantic colors.
- **Do** apply `.standardSheetPresentation()` on every sheet — without it, iOS 26 Liquid Glass bleeds through.
- **Do** put `frame(minHeight: 44)` on the **Button** (not the label) and pair with `.contentShape()`.
- **Do** keep amounts, rows and sheets in ink whatever their nature, and use `Color.financialOverBudget` for envelopes that have actually overrun.
- **Do** use `PrimaryButtonStyle` / `SecondaryButtonStyle` / `TertiaryButtonStyle` / `DestructiveButtonStyle` / `IconButtonStyle` / `TextLinkButtonStyle` / `PlainPressedButtonStyle` / `CircleIconButtonStyle` — never hand-roll a button.
- **Do** use Poppins (`PulpeTypography.amountHero`, `.pageTitle`, `.sectionTitle`) for display, brand titles, and amount text. Use SF Pro (system) for everything else.
- **Do** keep `monospacedDigit()` on every `Text` rendering a Decimal: an amount set in SF (`amountMedium`) still gets fixed-width digits, while on Poppins it changes nothing.
- **Do** use `PulpeChip(...)` for any chip / pill / filter / badge in feature code.
- **Do** keep green for actions and ink for reading; say "dépassé" in ocre, never red.
- **Do** address the user with "tu", always.

### Don't:

- **Don't** use raw `Color.white` or `#000` — use `Color(.systemBackground)` and `Color.textPrimary`.
- **Don't** apply `.glassEffect()` to content cards, list rows, or text. Glass is for navigation chrome only.
- **Don't** compose chips or pills from raw `Capsule().fill(...)` + padding ad-hoc — go through `PulpeChip`. SwiftLint will block it.
- **Don't** write magic numeric values for visual properties. `.padding(16)`, `.cornerRadius(12)`, `.opacity(0.5)`, `lineWidth: 2`, `.easeInOut(duration: 0.3)` — all forbidden. Use the token.
- **Don't** put `frame(minHeight: 44)` inside a Button's label — it inflates the visible background to 44pt.
- **Don't** ship a sheet without an explicit `.presentationBackground(...)` — iOS 26 will bleed glass through it.
- **Don't** format a displayed amount with a fixed precision (`.00` forced, or rounded to the franc) — go through `asAmount` / `asCurrency`.
- **Don't** use red except for delete and genuine errors. Overruns are ocre.
- **Don't** use black on a button, chip or disc, dim a pointed row, or draw category icons in rows.
- **Don't** invent new chip vocabulary — extend `PulpeChip.Style` if a new visual variant is needed.
