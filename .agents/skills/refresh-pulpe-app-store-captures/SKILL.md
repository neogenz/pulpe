---
name: refresh-pulpe-app-store-captures
description: Regenerates Pulpe iOS captures for the App Store roster or the landing page, in French and CHF on a dedicated simulator.
---

# Refresh Pulpe App Store Captures

```mermaid
flowchart LR
  start([capture request]) -->|App Store roster| refresh["actions/01-refresh.md"]
  start -->|add, one, or remove| roster["actions/02-roster.md"]
  start -->|landing page| landing["actions/03-landing.md"]
  roster --> refresh
  refresh --> done([inspected PNGs pass the gate])
  landing --> webp([WebP in landing/public/screenshots])
```

## Transversal rules

- Treat `appstore-screenshots/*.png` as the requested roster.
- Never restore a deleted capture from memory or from the route catalog.
- Select native tabs with the DEBUG-only `UITEST_CAPTURE_TAB` launch environment, because SwiftUI exposes no stable identifier for the tab-bar buttons it creates.
- Prefer `tap_id` and stable accessibility identifiers for actions and `expect`.
- Use `tap_label` only for stable system controls, and `tap_point` only as a documented last resort.
- Product copy, translated labels, and layout coordinates must not decide whether a route succeeds, so a visual refresh needs no catalog or runner change.
- Never mutate the seed or demo accounts for prettier screenshots.
- Only the dedicated `landing-qa@pulpe.test` account of the landing action may be rebuilt.
- Prefer deterministic DEBUG fixtures, otherwise capture the existing account state and report weak data.
- Never start, stop, or reset the shared Supabase stack from this workflow, and never reset a linked Supabase database.
- Never install or capture on the generic shared iPhone simulator.
- Use `Pulpe App Store Captures` for the roster and `Pulpe Landing Captures` for the landing, so neither run lands on the other account's PIN screen.
- Keep the output directory ignored by Git, and track this skill and its route catalog.
- Reuse `ios-marketing-capture` for multiple locales, devices, appearances, or isolated elements.
- Reuse `asc-shots-pipeline` for framing and upload.
- Use `app-store-screenshots` for composition, never for raw capture.
