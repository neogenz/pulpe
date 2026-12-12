---
description: Landing on iOS Safari — never place scrolling UI from the top safe-area inset
paths:
  - "landing/**/*.{ts,tsx,css}"
---

# Landing: Top Safe-Area Inset

- Never use `env(safe-area-inset-top)` on anything visible while the page scrolls: in-flow padding, the fixed header, a sticky block.
- Place them from fixed values instead (`top-[0.625rem]`, `pt-[9rem]`).
- The only allowed use is the mobile menu panel in `Header.tsx`: page scrolling is locked while it is open.

## Why

On iPad and iPhone Duo, Safari's toolbar sits at the top. While it folds away during a scroll, `env(safe-area-inset-top)` jumps in steps (0 → 11 → 25 → 31 px), with or without `viewport-fit=cover`.

- Padding that follows it makes the whole page jump a few pixels.
- A `top` that follows it makes the header and the pinned hero copy jump.

iPhone with the toolbar at the bottom never shows it, because its inset stays 0. Test on an iPhone Duo or iPad simulator, in portrait, with a slow finger scroll.

`app/accessibility.test.tsx` fails when the inset appears anywhere else in `landing/`.
