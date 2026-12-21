# Design

## System
- Calm naturalism: warm neutral canvas, flat tonal hierarchy, and a top emotion zone over neutral content. `DESIGN.md` is cross-platform authority; platform `DESIGN.md` files extend it.
- Green means savings/actions, blue income/info, amber expense/warning, red only global-deficit hero or irreversible destruction.

## Tokens
- Angular: `frontend/projects/webapp/src/styles/`; iOS: `DesignTokens.swift`, `Color+Pulpe.swift`, `Typography.swift`; landing: `landing/app/globals.css`.
- Display face: Poppins on iOS, Android (titles and amounts, body in the system face) and landing; Manrope on web.

## Components
- Angular combines Material with `ui/`/`pattern/`; iOS uses shared SwiftUI atoms; landing owns small `components/ui` primitives.
- iOS « feutre »: the hero figure sits on the paper with no card (the previous-month and pointed-balance sheets excepted), an amount field has no frame, one green highlight per screen, a pointed line shows a hand-drawn tick, not a filled disc (widgets excepted).
- Android (Expo): react-native-paper chrome, signatures in `android/src/core/ui/` (the pin pad in `android/src/ui/`). Roboto body, paper canvas `#F7F6F3` (`#121611` dark), hero flat on the paper, one text highlight per screen, hand-drawn tick for a pointed line, no frame around an amount.

## Accessibility
- WCAG AA, no color-only meaning, reduced-motion support, tabular amounts on web, Dynamic Type, and 44pt minimum iOS targets.
