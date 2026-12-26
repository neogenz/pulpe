# Design System: Pulpe Android (platform extension)

> Read [DESIGN.md](../DESIGN.md) first — it owns the seeds, the voice, and every rule that
> holds on all four platforms. This file only carries what is true of Android and nowhere
> else. A rule that would apply equally to iOS belongs upstream, not here.

Stack: Expo + React Native, [react-native-paper](https://callstack.github.io/react-native-paper/)
5.x on Material 3. Tokens live in [`src/core/ui/theme.ts`](./src/core/ui/theme.ts).

## Material 3 is the kit, not the direction

The palette is already expressed in MD3 roles — the root doc names primary, secondary and
tertiary, and the webapp runs on Angular Material — so an MD3 kit carries the direction
artistique rather than fighting it.

The split is deliberate, and it is where most of the design judgment lives:

|          | Comes from Paper                                                                                                                                       | Built in `src/core/ui/`                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **What** | Buttons, text fields, snackbars, switches, list rows, the tab bar                                                                                      | The figure, the hand marks, the highlight, ledger cards, budget line rows, the pin pad (in `src/ui/`) |
| **Why**  | Neutral chrome. Android users already know these; a hand-rolled text field only ever loses to the platform one on focus states, a11y and IME behaviour | Pulpe's signatures. These are what makes the app read as Pulpe rather than as a Material sample       |

The failure mode to avoid is the inverse of the usual one: not "we reinvented a button", but
"we let a Material Card render a budget line and the screen stopped looking like Pulpe".

**Never restyle a Paper component into a signature.** A `Card` with a gradient and a custom
corner radius is a hero written the hard way. Signatures are their own components, composing
Paper's primitives where useful.

## Pulpe's grammar, Android's idioms

The palette, the voice and the boards' composition (paper, Poppins figures, rows in a card, tinted
pills, centred alerts, ink controls) are drawn the same here as on iOS. How a screen is _operated_ is
Android's, never a copy of UIKit:

| iOS does                                                         | Android does                                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| The main act as a button in the content, `+` in a navigation bar | A round FAB with no label, its name in the accessibility label                      |
| Section titles and settings headers in small capitals            | Sentence case: Poppins Bold 21 over a section, grey 13 semibold over settings       |
| `UIImpactFeedbackGenerator` palette                              | `View.performHapticFeedback` with Android's own constants (`haptics.ts`)            |
| A leading swipe that reveals a button                            | A swipe that commits past its threshold, as Gmail archives (`SwipeToPoint`)         |
| A paginated, looping card deck                                   | A horizontal pager, one page per operation, with its position                       |
| A floating pill tab bar, a round back button                     | The Material navigation bar stuck to the bottom, Material's back arrow, system back |
| A grabber on a sheet                                             | None: a sheet is not dragged (see « Form modals »)                                  |

When a question is "how does iOS do it", the answer is a reference for _what_ the screen says,
never for _how_ the hand gets there. The date and month pickers, menus, the keyboard, the ripple, the
48 dp target, the system text size and TalkBack stay the platform's.

## Color

`theme.ts` resolves every MD3 role for light and dark. Seeds named in the root doc win; roles
it leaves to the platforms take the values `ios/Pulpe/Shared/Extensions/Color+Pulpe.swift`
already resolved, so the two native apps render the same surface ladder.

Two Android-specific consequences:

- **`colors.error` is amber (`#9A5500`), not red.** MD3 wires `error` into every field
  validation state, and a form error is not a punishment. True red is `FINANCIAL_COLORS
.destructive`, reserved for irreversible actions and for a refusal at the door (wrong password,
  wrong code, refused sign-up), and it is deliberately not an MD3 role so a component cannot
  reach it by accident.
- **`FINANCIAL_COLORS` sits outside the theme.** MD3 has no vocabulary for "this amount is
  income", and mapping income onto `tertiary` would make the palette lie about meaning. Read
  them from the export, keyed by color scheme.

`FINANCIAL_COLORS.light.overBudget` is `#905800` rather than the root doc's `#A86800` seed —
it is tuned to clear 4.5:1 on the paper and on a white card, which `theme.spec.ts` holds in both
themes.

The canvas is the paper of the « feutre hybride » boards, `#F7F6F3` (`#121611` dark), the root
doc's `app-background`. Cards sit on it in `surface` — white — with no outline and a radius of 22
(`RADIUS.card`), so a list is paper on a calm ground. `Card` forces that fill
on Paper's contained mode, whose `surfaceVariant` vanishes into the canvas. The V2 tokens MD3 has
no role for (`accentWash`, `accentInk`, `sunk`, `overWash`, `coral`, `pointRing`, `ink3`, `line`,
`line2`) are `V2_COLORS`, read through `useV2Colors()`.

## Flat heroes

The Two-Zone Rule of the root doc stops at the native apps: there is no hero card, no zone and no
coloured ground. Every screen opens on the paper, and its figure sits flat on it, large, in Poppins
(`HeroAmount`, sized per role: home 78, month 60, balance 36). The state shows in the ink of the
figure (ink, or ochre with a true minus when the month is short) and in one sentence, never in a
background. `core/ui/hero.tsx` is gone, and `direction-rules.spec.ts` refuses the names `HeroZone`,
`ContentZone` and `HeroAppBar`. `HERO_COLORS` survives as the name of the ink set (`ink`, `support`, `positive`, `caution`) that
a figure and its captions read in. Templates, the goal list and settings have no dominant figure and
stay on the paper under `ScreenAppBar` / `TabHeader`. The status bar follows the scheme on every
route (`RouteStatusBar`).

## The home

The home opens on paper under a centred `NavTitle` (the month, `Jour N sur M`, the eye and the
account as round actions of `bar-actions.tsx`). Its figure is `HeroAmount size="home"`
(Poppins ExtraBold 78, centred), « à dépenser d'ici le … » under it, then the verdict as one
sentence in ink whose key words sit on the highlight (`HighlightedSentence`: the catalog carries
`<mark>…</mark>`, so a translation chooses its own words). The verdict goes quiet, and so does
the rhythm line, while forecasts are overrun or the month is short; a short month turns the figure
ochre and offers « Couvrir avec mon épargne ». The chart runs edge to edge: an area under the real
stroke, a dotted trend to the month's end, the dot with « aujourd'hui » in hand writing, the two
dates under the corners; on the first day it is the dot and the dotted line alone. The state sentence and the rhythm sentence under it (« À ce rythme… ») are one block: it goes whole while forecasts are overrun or the month is short. « À faire »
follows with its hand note and rows (overrun forecasts first, labels without sentences). The `+` is a
round FAB without label, which « À pointer » and « Mouvements » carry too (`MonthAddFab`).

## The four tabs

Budgets, Objectifs and Modèles open on paper under the same header (`TabHeader`; Accueil keeps its `NavTitle`): the tab's
name in Poppins ExtraBold 34 on the left, the eye and the avatar (a round `accentWash` action, the
account's initial) on the right. The avatar opens Compte **inside the tab it was tapped from**:
`settings/` lives in the stack shared by the four tabs, so the system back returns to that tab; Compte and its
sub-pages are drawn without the bar (`isAccountPage`), as the boards show them.
Each tab has its own composition, and none of them has a hero card.

- **Accueil**: the month's figure, its sentence, the chart, then « À faire ».
- **Budgets, a grid**: the year's twelve months in four columns (`MonthCell`): a closed month is sunk,
  the current one is white with its name circled by hand (`HandRing`), a month still to come is
  white, a month with no budget is dashed. A cell opens its month, a missing one offers its
  creation. Under it, « En cours » and « À venir » as rows with a usage meter, then the next free
  month with « Créer » and « Planifier plusieurs mois ».
- **Objectifs, tiles**: one highlighted amount (« 9’400 mis de côté », every goal's saved amount, reached ones included) then two
  columns of `GoalTile`: the tile fills from the bottom to the goal's share, topped by a soft wave;
  the last tile is « Nouvel objectif ». Paused and reached goals stay as rows with a tag.
- **Modèles, a list**: no hero, no highlight. A row is the name, a green « Par défaut » tag, the
  number of lines, what the model leaves to spend and « disponible ». « 3 modèles sur 5 possibles »
  and a secondary « Nouveau modèle » close the list.

An empty tab is one white card (`EmptyCard`): a green disc, the title in Poppins Bold 20, a line of
explanation, one button. A row that opens a screen carries a chevron wherever its board draws one.

The details follow the month's top: a goal opens on `NavTitle` (its name, its span), its saved
amount highlighted at 60 with « encore N mois » in the margin, « Épargné sur … » beside « Ajuster
mon plan », a 10dp bar and « 42 % · 500 par mois · Reste 3’500 ». A goal that is late, paused or
reached draws its figure at 36 and says what to do in a white card below (sunk block for the
numbers, one button). Below the hero, a goal reads as three lists on one line of time:
« Ce mois-ci » (the month's row, ticked and dated, opening its budget), « À venir » with the sum of
its runs (« Janvier à juin 2027 · 6 mois prévus », opening the plan) and « Historique » with the
sum already put aside (« Juillet à octobre · 4 mois pointés », opening the story). « Ta trajectoire »
closes the page and follows the home chart: an area of the highlight under the real stroke in ink,
the plan as round grey-ink dots, the target as a thin rule, no blue, short legend labels. A model opens like a month: its available figure highlighted, then the split
gauge. An envelope's figure is what was spent, not highlighted; an overrun turns the bar ochre and
offers « Rattraper sur une autre prévision ».

## The month's top

The budget detail opens on paper, not on a card: `NavTitle` (Material back arrow, the month's name
in Poppins SemiBold 17 with its period under it, one « … » menu), then `BudgetDetailHero`.

- The figure (`HeroAmount`) is Poppins ExtraBold 60 with its cents at 32 and the currency at 16.
  While the month holds, a green band (`TextHighlight`, `V2_COLORS.highlight`, `#C2F3B5`, dark
  `#2E6B3C`) sits behind it: **one highlight per screen, on text, never on a number that is
  negative**. A hand note (`HandNote`, « pour 21 jours », an arrow pointing at the figure) leans
  out beside it; a month still to come says « dans 22 jours », a month that is over says nothing.
- A month that is short loses the band and the note: the figure is ochre with a true minus
  (`−71.50`), its caption reads « À combler », and a secondary button offers « Couvrir avec mon
  épargne ».
- The gauge has two overrun states. Envelopes that went past their plan add an ochre tip after the
  ink (what the rows print as « au-delà du prévu »), the track staying green; a month that is short
  turns the whole track ochre. Its 2dp joint takes the colour of the paper, since the gauge lies
  on the canvas.
- The rail asks one question, « what is left to do »: « À pointer », « Tout », « Dépassées ». A chip
  is 36 high, its count in 13 Bold, the selected one in `accentWash` with a 1.5dp green ring. The
  nature to show lives in the menu (« Afficher »), not in a second rail.
- Each nature is a section in the order Revenus, Épargne, Dépenses, its total at the right of its
  title. Loose movements sit inside their nature's card (« Imprévu · aujourd'hui »), the carry-over
  is Revenus's last line, and the month being lived closes every section with a green « Ajouter ».
- A recurrence reads « Chaque mois » / « Une fois » in the app (the web keeps « Mensuel » /
  « Ponctuel »), and an amount inside a row carries no currency: the hero and the totals say it.
- A forecast with a spend carries a 4dp meter under its subtitle, ink while it holds, ochre and full
  once it is over.

## Ledger

Every list is one `LedgerCard`: rows separated by hairlines that start under the text column, each
row opening on a 36dp disc (`IconDisc`) in the colour of its nature. A virtualized list draws the
same card in `LedgerSegment`s. A section names itself above its card with `SectionHeader` — Poppins Bold 21
title, a quiet count, an optional summary amount and a _named_ link (`Tout voir`, `Ajuster`).

On a budget, the pointing control (`PointCircle`) takes the disc's place:
to point, an empty `pointRing` circle, never tinted by the row's nature, so it reads as a box to
tick; pointed, the ring gives way to a hand-drawn tick alone (`HandTick`, in `handMark` ink, no
ring and no disc), and the name keeps its ink, neither struck nor dimmed — the tick says it. The
row's subtitle never repeats « pointé ». The tick is one fixed path from the `Coche` board, drawn
by Skia in a 24-unit box at 26dp with a 2dp round pen (`HAND_MARKS`), traced once when a tap
points the row and drawn at once when the system's animations are off or the row scrolls in
already pointed. It is hidden from TalkBack: the checkbox's « Pointé · nom » speaks for it. The
circle is 28, the target Material's 48.

Dragging a row to the right is the second path to the same toggle (`SwipeToPoint`): past its
threshold, letting go points the row — or takes the pointing back — and it springs home, nothing
left uncovered to tap. The strip is the action green, whatever the row's nature. The circle is never disabled while a pointing is in flight, since the server
flips whatever it holds; only a bounce under 300 ms is dropped.

The month's gauge (`MonthSplit`, under the budget's figure) is two tones, not three parts: a
10dp bar with straight joints, ink for what is committed (expenses plus savings, over the income),
`gaugeRemaining` green (`#AAEC96`, dark `#3E8E52`) for what remains, a 2dp joint in the colour
of the paper between them (the gauge lies on the canvas). The tip of the ink turns ochre for what
the month spent beyond its plan: the overrun envelopes and the unplanned expenses. A month that is short turns the whole track ochre and the ink is the
income's share of what is committed. One legend line sits under it — « 79 % engagé », then
« Dépenses 4’094.80 · Épargne 1’088 », a part at zero not cited — and it wraps under the
percentage when it does not fit (large text, long German words). The bar reads as one image,
with the income first.

A row carries a chevron only where a board draws one (`LedgerRow`/`PointRow` `hasChevron`: « À faire »,
À pointer, Mouvements); elsewhere a Material list says "tap me" with its ripple. A section's link
is a Material text button. Two further cases come from the boards: on a month still to come, where nothing can be pointed and
every row opens its detail, each row carries a chevron; and the carry-over line, which opens the
month it came from.

## Primary actions

A screen's main act is a floating action button, where an Android hand looks for it, and the
boards draw it as a plain plus: no floating button carries a label. A line's page names its act in
the « Ajouter » link beside « Mouvements » and keeps the round plus; the lists of goals and budgets
carry the plus, and the models list carries both its « Nouveau modèle » button and the plus. Every plus is dark green with a white glyph. A budget's two ways to
grow, a forecast or a loose operation, sit behind one `FAB.Group`. `fab-clearance.spec.ts` holds
both rules: a screen with a FAB leaves `FAB_CLEARANCE` under its content, and no FAB labels
itself. On the tabs the FAB steps aside while the list goes down and returns as soon as it goes up
(`useFabOnScroll`), so it never sits on a section's link.

One notice slot per screen: the most pressing news wins, so a failure never hides under an undo.
On a screen with a FAB the notice rises above it (`clearsFab`), where M3 puts a snackbar.

## Type

Two families, per the Two-Family Rule:

- **Poppins** (Medium, SemiBold, Bold, ExtraBold) on titles and amounts: the large page title,
  section titles, bar and sheet titles, every figure. One static TTF per weight in
  `assets/fonts/`, each its own family (`DISPLAY_FAMILY`), loaded by `useFonts`; the roles and
  their sizes are `BRAND_TYPE`, measured on the boards. Expo SDK 57 does not read variable fonts,
  and Poppins has no tabular figures: digits are not promised to keep their width.
  Its line is at least 1.26 times its size wherever it writes words (`DISPLAY_LINE_FLOOR`), or Android cuts
  the foot of a « g »; a role drawn with digits only may go lower.
- **The Android system font (Roboto)** on everything else: body, subtitles, labels, buttons. It
  is what SF Pro is to iOS — the platform speaking, not a font choice — and it brings the
  user's own font-scale setting with it for free.

A font that fails to load must not hold the splash forever; `_layout.tsx` treats a load error
as ready and falls back to the system face.

`TABULAR_DIGITS` (`fontVariant: ["tabular-nums"]`) is still applied to amounts, as a style
rather than a component; it has no effect on Poppins and stays until each caller is revisited.

## Spacing, radius, shape

`SPACING` and `RADIUS` mirror `DesignTokens` on iOS so both apps share one rhythm. Use the
tokens, never a raw number.

Paper's `roundness` is set to `RADIUS.sm` (8) — it is a _multiplier base_ for Paper's own
components, not the card radius. Cards use `RADIUS.card` (22) explicitly.

## Dark mode

Both themes are resolved, and `_layout.tsx` picks from `useColorScheme()`. Dark is not a
tint of light: the canvas is `#121611`, a forest-tinted black rather than a neutral one, and the financial
accents lighten so they still clear contrast on it. Anything that reads a color must read it
through the theme or through the scheme-keyed export — a hard-coded hex is a dark-mode bug
that only shows up on someone else's phone.

The nine `Sombre-*` boards fix what changes in the dark, and each of those values is a token of `V2_COLORS`
(the cents are `HERO_COLORS.dark.support`):
the highlight band is `#2E6B3C`, the hand tick and the curve are `#CFE8D6` (`handMark`), the area under a
curve is `#1F3B27` (`chartArea`, `#D6F4CD` in light), the chosen segment of a picker lifts to `#4A4640`
(`segmentOn`, white in light) and the cents of the Accueil figure take the secondary ink `#C4BCB3`.
`theme.spec.ts` holds the contrast of `handMark` against the paper and the white card, and of the ink on the
highlight band.

## Form modals

Android forms open in the native `Modal`-based `FormModal`: a full-width
surface on the warm `SHEET_COLORS` background, anchored to the bottom edge, that
slides up, rounds its top corners (`RADIUS.zone`) and caps its height at 88 percent of the room the keyboard
leaves. The body scrolls, the footer stays pinned: above the keyboard while it
is up, above the navigation bar inset (padded inside the surface, so its colour
runs edge to edge) while it is down. A write that is pending makes the close,
the scrim and the Android back action refuse dismissal, so partially applied changes cannot disappear.

A field typed in stays on screen with its label and its error or caption (`FieldBlock`), on a page
(`KeyboardScrollView`) as in a sheet, and the page's main button is pinned above the keys. In a sheet,
`autoFocus` waits for the sheet to be shown (`useFieldAutoFocus`): before that the keyboard does not open.

The header is the boards': the close sits at the left in a 48 dp disc with a hairline ring (a back arrow
replaces it on a second page), the title is centred in the bar face, and the right slot is empty or holds
one action. A hairline shows under it and above the footer only while content is scrolled under them;
the one button at the bottom is the green pill.

An amount is never framed. A form that asks for one figure leads with it, `AmountField variant="hero"`:
the figure alone and centred in the display face, its currency beside it, a grey zero while empty, the
green caret, the caption under it (« prévus en novembre · avant 600 »). A form that asks for several
amounts puts them in a `FormCard` as bare right-aligned figures (`variant="row"`). A text field keeps its
frame (`SheetTextField`), because a frame is what says « tape ici » for words. Inside a card, an amount is a
line of its own: `AmountField variant="inline"` (the same row, without the card around it). Choices are `ChoiceChip`s,
rows that open something are `FormRow`s with a chevron, and a block that says what the act does to the
disponible is the `ImpactBlock`. The order below the amount is the platform-neutral one: what it is, then
the details.

It looks like a bottom sheet and is deliberately not one: no drag handle, no
swipe dismissal, no `@gorhom/bottom-sheet`. A form with a pinned submit button
must not be flicked away mid-entry, the gesture would compete with the body's
scroll and the date pickers inside it, and the native `Modal` already gives the
accessibility focus trap and the back action for free.

## Alerts and impact

A question that ends in one irreversible act is an alert, `ConfirmAlert`, not a form: a card inset 45 dp from each side
(360 dp wide at most) on a scrim (`ALERT`), the title centred in the system face bold, one or two plain paragraphs, then the actions
stacked, never side by side. The act is a tinted pill and is red only when it deletes
(`variant="destructive"`); the refusal under it is the green text « Annuler ». It is an RN `Modal`
and not Paper's `Dialog`, because an alert is raised from inside sheets (a deletion from a line's sheet) and a
Paper `Portal` would draw behind them. Back, the scrim and the refusal close it, except while the write is
pending. A question that needs fields stays a sheet (`FormModal`).

What an act does to the disponible is told in the `ImpactBlock`: a recessed block (`sunk`), its title in the quiet
ink, the figure before it struck out and the figure after it in bold, with a line under it for what the figure
does not say. The block never turns red or green: the sign is in the arrow and the words. An `InfoBanner` is the
same block with an information icon, at the top of a sheet that says what it will and will not do.

An amount a sheet lets you try is a slider, `AmountSlider`: a rail from 0, a thumb, the whole row taking the
touch, and for a screen reader an adjustable control that moves one step at a time. The amounts worth choosing
are `ChoiceChip`s under it, the one that just reaches the target flagged « requis ». The goal simulator is
the example: its chart (`GoalProjectionChart`, `variant="simulation"`), the figure, the slider, the chips, then
the `ImpactBlock` of the first month it moves.

A thing deleted from a page that closes leaves its word on the month under it: `Notice` with `confirms`, the
hand-drawn tick, the message and a caption (`useRemovedLineNotice`). Only an act the server can take back
carries an « Annuler » in it.

## Onboarding

The whole flow sits on paper, with no tinted surface behind it. The month comes first: from the charges step on,
`OnboardingMonthHero` (the figure highlighted, « Disponible à dépenser », the two-tone `MonthSplit` with
« Charges ») is pinned above the scrolling body and follows every keystroke; a short month turns it ochre and
drops the highlight. Its absence on the income step is deliberate: there the user types the month's own figure,
`AmountField variant="display"` (60 dp, flush left, its cents smaller), so the screen has one figure.

The question is Poppins ExtraBold 26 (`stepQuestion`), the last screen's title Poppins Bold 34 (`handoffTitle`).
The back control is the ink arrow in a paper disc, the progress is flat 5 dp segments (ink reached, `goalTrack`
to come), the currency a white pill with its chevron (`CurrencyChip`, a `Menu`). The fixed charges are groups of
bare rows in a `FormCard`, each with a `LineDisc`; the chips under them are `ChoiceChip`s that show their amount
only while unchosen. A line typed by hand opens the same sheet to add and to edit, its removal a text button
there, never a cross on the row. The preview is a `LedgerCard` of three block rows, each a way back into its
step; when the month is short, a `overWash` banner names the block to revisit, with a small secondary pill.
A refused sign-up is a banner in the destructive wash with the way on (« Me connecter avec cet email ») and the
e-mail field ringed in the same red. Leaving the flow is a `ConfirmAlert`.

## Entry

Welcome, sign-in, the password's four screens, the code and the recovery key share one family. The
welcome is a full forest (`EntryForest`: a vertical green gradient with a pale glow, drawn in Skia,
`ENTRY_COLORS`), the only green ground of the app: the leaf and « pulpe », the
available ring on a 232 stage with three tilted stickers (a rent, a pointed merchant, « Montants
chiffrés »), the title in Poppins ExtraBold 36 and the buttons as white pills (no Apple button
here). Sign-in keeps only a forest header with a pale-disc back control (`DiscControl` tone
`forest`), and a paper zone rises over it with rounded top corners; its fields keep their frame, and
a refused password is a red line under it (`EntryError`, `destructive`; amber is the budget's
overrun, never a refusal).

« Nouveau mot de passe » and « Lien expiré », opened from the mail, are pages with the paper-disc
cross (`SheetPageHeader`); asking for that mail is a sheet (see Full-screen states). All of them
carry an `EntryDisc` (pale green, pale ochre when a link went stale), a Poppins title, labels and
a pinned button. A sentence with a piece to mark (an address in bold, a
legal link) is one translated string with tags (`<b>`, `<terms>`, `<privacy>`, `splitTagged`),
never three keys glued together.

The code is a pad of white round keys that lift off the paper (78 dp, Poppins SemiBold 30; the
delete key is a bare glyph), four dots (ink when filled, `pointRing` when empty) that empty and ring
themselves in red on a wrong code, with the message in red under them. The pad shrinks, never under
52 dp, when the window is short or the text large (`padMetrics`), so it never scrolls. « Se
déconnecter » (or « Retour » in the onboarding) is a text link at the top right, the way out of a
forgotten code a text button at the bottom.

The recovery key shows once, in a sheet that cannot be dismissed: groups of four in bold monospace
(Android's monospace has no semibold, so 600 would fall back to regular) on a
white card, « Copier la clé » as a small secondary pill, an ochre banner, one button. The same
monospace field (`SheetTextField isMonospace`) takes the key back, with its count of characters
under it, and breaks a line only after a dash (`wrapAtDashes`). A disabled pill, primary or secondary,
is a very pale green (`accentIdle`) under a label in the secondary ink, at 4.5:1 or more in both
themes: never Paper's grey, never an opacity over the whole pill.

## Full-screen states

`PlaceholderScreen` draws every state that is only a message, as `Maj-requise`, `Maintenance` and
`Erreur-reseau` do: a 96 dp disc holding a 44 dp glyph (green wash when it guides, grey when it
reports), a Poppins ExtraBold 28 title, a 17 grey text, the way out as a primary pill pinned to the
bottom and the other one as a text button under it. The forced-update and maintenance gates are
that screen in a `Modal`, with no animation: the maintenance wrench is a glyph like the others.
« Mot de passe oublié » is a sheet over the sign-in screen (the route is a transparent modal and
`FormModal` brings the scrim); « Nouveau mot de passe » and « Lien expiré » open from a mail link
with nothing behind them, so they stay pages.

## Screens drawn without a board

Some screens have no board, and take the grammar of the ones that do rather than inventing one.
Mon patrimoine and the detail of an asset use the flat `HeroAmount`, the paper, white cards with a
hairline and the tinted-pill buttons; its sheets (Ajouter, Modifier, Noter un virement, the intro)
are `FormModal`s and its deletion is a `ConfirmAlert`. The allocation chart is drawn in the
brand's greens, the ink and coral. « Suivi du budget » (`RealizedBalanceSheet`) takes the parts of
« Le calcul »: a flat figure, a card of rows down to the disponible, a card of natures with the
forecasts' thin bar, and the same pinned button. The step 2 of the
comparison draws its matched rows with the hand tick. Tooltips are a `accentWash` card with a text
action, and a route that fails to load is the neutral `PlaceholderScreen`. The income
blue and the expense orange (`FINANCIAL_COLORS.income`, `.expense`) tint the discs of the
onboarding's preview, the one board that draws them; everywhere else a nature reads in the ink.

## Accessibility

- **Text size.** The layouts hold at 1.3 and 2.0. A number whose digits must not break (the grid
  of the year) shrinks to one line; a highlighted figure stops growing at 1.3, so the band keeps
  covering it; a row's label keeps its words whole up to two thirds of the row and its value wraps.
- **Touch targets.** Every control answers over 48 dp. Paper draws its icon buttons 40 wide and its
  10 dp `hitSlop` does not reach past the button's parent on Android (a tap 6 dp outside the eye
  disc did nothing on the emulator), so each one is drawn in a `TOUCH_BOX` (48 by 48);
  `direction-rules.spec.ts` fails a file that draws one without it, and refuses a `hitSlop` of ours on
  them, which would replace Paper's.
- **TalkBack.** The hand marks (`HandTick`, `HandRing`, `HandNote`'s arrow) are decorative and not
  read; a pointed row says « Pointé · nom » and an unpointed one « À pointer · nom ». A month cell is one
  accessible element with its own label.
- **Remove animations.** With the system setting on, `HandTick` and the other traced marks appear at once
  (`useTraceProgress` reads `isReduceMotionEnabled`), and the screens animated with Reanimated
  (welcome, patrimoine intro, comparison guide) read `useReducedMotion`.
- **Languages.** The four catalogues keep the same keys (`catalog-parity.spec.ts`) and no long dash in
  a text. A currency is named from the catalogue, in the language of the app.

## Shell

The navigation bar and the top app bars are Paper chrome, configured once in
`core/ui`. `NavigationBar` wraps `BottomNavigation.Bar` for the router's
`tabBar` prop: four labelled destinations, an active pill on
`secondaryContainer`, a filled icon inside the pill and its outlined twin at
rest, no elevation. `TabHeader` keeps the eye and the avatar alone in the same flat bar on
`background` that every canvas screen wears (`ScreenAppBar`), the tab's name opening the content
as a large Poppins title; `NavTitle` is the same bar with a centred Poppins title and a caption.
None is styled per screen: a screen that needs a different bar is a screen that needs a
different design, not a prop.

Settings follow the boards, not Android's own Settings app. A screen opens on the back arrow and a
large Poppins title (`ScreenAppBar largeTitle`). Each group is titled in grey sentence case
(`SettingsSectionTitle`, 13 semibold, never the primary colour) over one white card of rows
(`SettingsSection`). A row (`SettingsRow`) is, when it has one, a 32 dp grey square holding an 18 dp glyph (Compte
and Aide carry one; the rows of Sécurité, Préférences, Langue, Tags and Connexions do not), a 16
semibold title, a 13 grey line under it, then a chevron; a link that leaves the app swaps the
chevron for `arrow-top-right`. A choice is a `SettingsSwitchRow` or a `SettingsChoiceRow` with a
tick, a footnote under the card is a `SettingsFootnote`, and the one destructive row (« Supprimer
mon compte ») holds a small red pill in its own card. Confirmations are centred `ConfirmAlert`s,
never Paper dialogs; a form that asks for text (rename a tag, change the password) is a sheet.
So is the pay day (`PayDaySheet`, opened from Préférences) and « Nouveautés », which reads the latest release note
on demand and shows it in the same `WhatsNewModal` as the launch check, without marking the version as seen. A
retry after a failed read (`InlineQueryError`) is a small tinted pill, never an outlined button.

Haptics go through `View.performHapticFeedback` with Android's constants — `SEGMENT_TICK` for a
choice, `VIRTUAL_KEY` for a commit, `CONFIRM` and `REJECT` for an outcome — never through the
`Vibrator` waveforms Expo plays for its iOS-named styles. They are the feel of the rest of the
phone, and they stay silent when the user turned touch feedback off.

The account is reachable from the home's bar in every state — loading, empty
and failed included — since it is the only way to the settings.

Hiding amounts remounts the screens (`AmountMaskBoundary`, each navigator's
`screenLayout`): the React Compiler memoizes every formatted amount on its value
and currency, and a re-render alone kept printing the cached figures.

## Icon and splash

One brand mark, four renderings. `assets/images/brand-mark.png` is byte-for-byte the file iOS
ships as `PulpeIcon.imageset` and the landing site serves as `icon.png`, so the platforms
cannot drift. Everything else is generated — `./scripts/generate-icons.sh`, needs ImageMagick
— and regenerating is the only supported way to change an icon.

Android asks for more shapes than iOS does, and each has a rule the source file cannot satisfy
on its own:

| Asset                                   | Why it is not just the mark                                                                                                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `adaptive-icon.png` + `backgroundColor` | Launchers mask a 108dp layer down to a 66dp circle. The mark is a wide wedge whose widest points sit on the horizontal diameter, so it is placed at 600px on a 1024px canvas — 626px would touch the circle exactly |
| `icon.png`                              | The legacy square icon (API 24-25, store listings) is never masked, so it carries the near-full-bleed weight of the iOS icon instead                                                                                |
| `adaptive-icon-monochrome.png`          | Android 13 themed icons tint every opaque pixel one colour, which would flatten the mark into a blob. The generator splits on luminance so the segments and rind survive as separate shapes                         |
| `notification-icon.png`                 | The status bar tints the icon itself — any colour is flattened to a white block — so it ships as the same knocked-out silhouette, in white                                                                          |

The adaptive background is `#C6F0BA`, the pale green sampled from the iOS icon's gradient.
Android takes a flat colour here and a gradient is invisible at 48dp.

The splash background is the app's own canvas (`#F7F6F3` light, `#121611` dark), not the iOS
launch screen's `#F8FAF9` — the splash hands off to the first rendered frame, and matching the
canvas is what makes that handoff invisible.

The splash also drops the wordmark the iOS launch screen sets under the mark. That is the
platform, not a choice: the Android 12 splash API centres exactly one icon and has no second
slot an app can fill.

## No live-preview sidecar

`/impeccable live` drives a browser, so it cannot open this app — same constraint as
`ios/DESIGN.md`. Visual review happens on an emulator or device via screenshots.
