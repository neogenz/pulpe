---
name: refresh-pulpe-app-store-captures
description: Regenerates Pulpe iOS captures for the App Store roster or the landing page, in French and CHF on a dedicated simulator.
---

# Refresh Pulpe App Store Captures

```mermaid
flowchart LR
  start([capture request]) -->|App Store roster| refresh
  start -->|add, one, or remove| roster
  start -->|landing page| landing
  roster --> refresh
  refresh --> done([inspected PNGs pass the gate])
  landing --> webp([WebP in landing/public/app])
```

## Actions

Read only the next action file.

| Action | Does |
| ------ | ---- |
| [refresh](actions/01-refresh.md) | regenerate the PNG roster in place |
| [roster](actions/02-roster.md) | add, refresh one, or remove a capture |
| [landing](actions/03-landing.md) | capture the landing screens from the QA account |

## Transversal rules

- Treat `appstore-screenshots/*.png` as the requested roster. Never restore a deleted capture from memory or from the route catalog.
- Select native tabs with the DEBUG-only `UITEST_CAPTURE_TAB` launch environment; SwiftUI does not expose stable identifiers for the tab-bar buttons it creates.
- Prefer `tap_id` and stable accessibility identifiers for actions and `expect`. Use `tap_label` only for stable system controls, and `tap_point` only as a documented last resort.
- Product copy, translated labels, and layout coordinates must not define whether a route succeeds. A visual refresh should require no catalog or runner changes.
- Never mutate the seed or demo accounts for prettier screenshots; only the dedicated `landing-qa@pulpe.test` account of the landing action may be rebuilt. Prefer deterministic DEBUG fixtures; otherwise capture the existing account state and report weak data.
- Never start, stop, or reset the shared Supabase stack from this workflow, and never reset a linked Supabase database.
- Never install or capture on the generic shared iPhone simulator. Use the dedicated `Pulpe App Store Captures` device for the roster and `Pulpe Landing Captures` for the landing, so neither run lands on the other account's PIN screen.
- Keep the output directory ignored by Git; track this skill and its route catalog.
- Reuse `ios-marketing-capture` for multiple locales, devices, appearances, or isolated elements. Reuse `asc-shots-pipeline` for framing and upload. `app-store-screenshots` is for composition, not raw capture.
