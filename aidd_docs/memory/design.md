# Design

## System
- Calm naturalism: warm neutral canvas, flat tonal hierarchy, and a top emotion zone over neutral content. `DESIGN.md` is cross-platform authority; platform `DESIGN.md` files extend it.
- Green means savings/actions, blue income/info, amber expense/warning, red only global-deficit hero or irreversible destruction.
- Display face: Poppins on iOS (titles and amounts, body in SF Pro) and on the landing; Manrope on web and Android.
- iOS « feutre »: the hero figure sits on the paper with no card (the previous-month and pointed-balance sheets excepted), an amount field has no frame, one green highlight per screen, a pointed line shows a hand-drawn tick, not a filled disc (widgets excepted).

## Tokens
- Angular: `frontend/projects/webapp/src/styles/`; iOS: `DesignTokens.swift`, `Color+Pulpe.swift`, `Typography.swift`; landing: `landing/app/globals.css`.

## Components
- Angular combines Material with `ui/`/`pattern/`; iOS uses shared SwiftUI atoms; landing owns small `components/ui` primitives.

## Accessibility
- WCAG AA, no color-only meaning, reduced-motion support, tabular amounts on web and Android, Dynamic Type, and 44pt minimum iOS targets.
