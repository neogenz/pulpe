# Landing audit before its production release

Audited version: `main` at `26e4f6007`, 47 pages in 4 languages, compared with production (`v0.67.0`).
Since: **new** arrives with this version, **live** is already in production.

## Defects fixed

| # | What the visitor gets | Cause | Fix | Guard | Since |
|---|---|---|---|---|---|
| 1 | A screen reader announces "1’289.50 CHF" and five transactions for the iPhone picture, which shows 4’870 CHF and 15 (4 languages) | The picture was retaken, its description was not | `screenAlt` rewritten in the 4 dictionaries | Hash of each picture and expected amounts: a retaken picture fails the test | new |
| 2 | Calculator: changing 1000 to 2000 leaves 2, and a typed 0 vanishes | React rewrote the field on each keystroke | The field keeps the typed text and the sum reads it back | Test: no field receives a value from React | live |
| 3 | Calculator: an amount typed while the page loads counts as 0, then disappears | Same cause, before React is ready | The fields are read once React is ready | No automatic test, checked in three browsers | live |
| 4 | Calculator: "1200,50" becomes 120050 in a browser set to English | `type="number"` drops the comma | Text field with a decimal keypad. `parseAmount` reads `1'200.50`, `1 200,50`, `1,200`, `Fr. 1500.-` | Test of `parseAmount` | live |
| 5 | Calculator: the result is not announced to screen readers, and at 320 px the added lines leave the screen | No status region, unbounded column | `role="status"`, `grid-cols-1`, and a line that wraps | Test of the rendered page, except the wrapping | live |
| 6 | The calculator page promises lines for the radio and TV fee and for taxes, which do not exist | The text was wrong from the start | Text matches the tool | None, it is copy | live |
| 7 | Phone menu: Tab leaves the menu and reaches two buttons hidden behind it | The panel is opaque but the page behind stays active | Leaving the menu with the keyboard closes it | Test of the script | live |
| 8 | "Ouvrir dans Chrome" shows on iPhone inside Instagram, where it does nothing | `hidden` loses to the `inline-flex` of the button | `not-android:hidden` | Test on every page: no element receives two classes that contradict each other | live |
| 9 | "Se connecter" is too wide on phones (16 px of padding instead of 8) | `px-2` loses to `px-4` | `max-sm:px-2` | Same test as 8 | new |
| 10 | The main buttons change colour and size abruptly on hover and press | `.glow-primary` overrode the transitions of the button | Transition removed from `.glow-primary` | Test of the CSS rule | live |
| 11 | The iOS and Android badges of the changelog are hard to read in the light theme (contrast 3.3 and 2.6, 4.5 required) | Brand colours too light | Darker Apple blue and Google green | Contrast test in both themes | live |
| 12 | Changelog: no "Aller au contenu" link (4 languages), and "Suivez" on a site that says "tu" | Oversights | Link added, "Suis" | Test on every page, and formal French added to the tone test | live |
| 13 | Commands and tables that scroll cannot be reached with the keyboard in Safari | Not focusable | `tabIndex`, `role="region"` and a name | Test on every page | live |
| 14 | A line can start with ":", "?" or "%", even in two titles (277 places on 17 French pages, 6 on two German ones) | Ordinary spaces before the sign | Non-breaking spaces, and `frenchSpaces()` for the release notes | Test on every page | live |
| 15 | Shared on X, the calculator shows the title of the home page | No `twitter` metadata | `socialMetadata()` like the other pages | Test on every page | live |
| 16 | The federal source on the 2023 premium rise is a missing page | Page removed by the FOPH | Official press release of the Federal Council | `pnpm check:links`, in step 0 of the `release` skill | live |
| 17 | Visitors from Liechtenstein see euros | The country pays in francs, the code only knew Switzerland | Time zone and region added | Test | live |
| 18 | Without JavaScript the marker strokes are missing, against `DESIGN.md` | A script draws them | `@media (scripting: none)` | Test of the CSS rule | live |
| 19 | Two comparison tables have a first column without a title | Empty header | "Critère" | Test on every page | live |
| 20 | Five pages that exist in one language announce translations to social networks | The shared helper listed every language | `alternateLocale` option, set on these pages | Test on every page | live on `/about` and `/privacy`, new on the three guide indexes |

`app/every-page.test.tsx` renders each `page.tsx` in each language, so a new page goes through the same checks without being declared.

## Checked, no defect

Internal links, canonicals, `hreflang`, share images, structured data, Excel templates (134 identical formulas in the 3 languages), season change of the Matterhorn, path labels from 320 to 2560 px in the 4 seasons, dark theme, hero scroll, layout stability (CLS 0).

## Seen once, not explained

The header logo was missing in WebKit at 390 px, once in 64 loads. Not reproduced, nothing was changed.
