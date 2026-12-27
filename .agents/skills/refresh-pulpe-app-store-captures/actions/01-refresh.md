# 01 - Refresh

Regenerate the App Store PNG roster in place.

## Input

The PNG files already present in `appstore-screenshots/`, and optionally `--only <filename.png>` or `--include <filename.png>`.

## Process

1. Read `references/routes.json` only when adding a route or diagnosing navigation.
2. Start this workspace's normal local backend on port 3000. The refresh refuses a backend owned by another worktree and never starts, stops, or resets Supabase. The seed covers the year of its last reset and the one before: when that reset dates from last year, ask Maxime for a new one first.
3. Preview the exact roster without touching the simulator:

   ```bash
   python3 .agents/skills/refresh-pulpe-app-store-captures/scripts/capture.py plan
   ```

4. Run the deterministic refresh:

   ```bash
   bash .agents/skills/refresh-pulpe-app-store-captures/scripts/refresh.sh
   ```

   The command verifies the backend's working directory, regenerates Xcode, builds and installs `PulpeLocal` with Xcode's normal reusable DerivedData. It creates one reusable `Pulpe App Store Captures` simulator (iPhone 17 Pro Max), launches `app.pulpe.ios` in `fr_CH`, forces light appearance, normalizes the status bar, unlocks the seed account, replaces each requested PNG atomically, then clears the status-bar override. On a fresh install it signs in with the local seed account first; override `PULPE_CAPTURE_EMAIL`, `PULPE_CAPTURE_PASSWORD`, or `PULPE_CAPTURE_PIN` only when the local fixture credentials differ.
5. Inspect all produced images visually. Reject loading, modal, keyboard, toast, clipped, hidden-amount, non-French, or non-CHF states.
6. Run the deterministic file gate:

   ```bash
   python3 .agents/skills/refresh-pulpe-app-store-captures/scripts/capture.py check
   git check-ignore -v appstore-screenshots/01-accueil.png
   ```

## Output

Each requested PNG replaced atomically, inspected, and passing the file gate.
