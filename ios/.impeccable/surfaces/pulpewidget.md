---
version: 1
slug: "pulpewidget"
primary_target: "PulpeWidget"
related_targets: []
---

Mode: Operate. Surface: the two Pulpe iOS home-screen widgets (WidgetKit), inside the established Pulpe world (ios/DESIGN.md).

Direction contract (approved 2026-12-15, composition A « Liste à cocher », roll seed:d7bb81beac60c1d2):
- The widget reads like the app's own ledger list: rows with a status mark on the left, name, amount right-aligned in Manrope. No cards inside the widget, no hero-metric block, no kicker above titles.
- « 12 prochains mois »: current period + the 11 next, crossing the year. Row mark: filled green dot = current month, ring = budget exists, dashed ring = « à créer ». Negative available in ocre, never red. Small: current available large + 3 next months. Medium: 6 months in two columns + round « + ». Large: 12 months in two columns of 6 + « + Noter une dépense » row.
- « Ajout et pointage »: header « À pointer · N » (+ available on medium/large), rows with the 28 pt point circle (pointRing ring, green disc + white check when pointed) as an interactive Button(intent:), name 16 pt semibold, one 13 pt ink-secondary fact, Manrope amount. Last row: « + Noter une dépense » (accentWash disc, green plus). Small: 1 row + « + Noter ». Medium: 2 rows. Large: 5 rows. Empty: « Tout est pointé ».
- Green acts (circle, plus), ink reads (names, amounts). Container background: Color.surface (white / #1A1816 dark). System content margins only, no extra padding.
- Amounts: Stable Amount Rule (cents only when they exist), PulpeTypography Manrope, privacySensitive. Line names privacySensitive.
- 44 pt hit targets for the circle and the add controls. Lock-screen accessory families unchanged.
