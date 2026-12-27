# 03 - Landing

Capture the iPhone screens shown on the landing page from a dedicated QA account.

## Input

This workspace's backend on port 3000 and an output directory.

## Process

1. Rebuild the QA data through the API with `bun --env-file=backend-nest/.env.local .agents/skills/refresh-pulpe-app-store-captures/scripts/landing-dataset.ts`.
   - The script deletes and recreates the `landing-qa@pulpe.test` user on every run.
   - Its credentials live in `scripts/landing-dataset.ts`.
   - Never use the seed account.
   - The data is pinned to December 2026, so after that month the home screen no longer shows the pointed expenses the alt text describes.
   - Move the dates in the script before rerunning it after December 2026.
2. Capture the screens with `bash .agents/skills/refresh-pulpe-app-store-captures/scripts/landing-capture.sh <output-dir>`.
   - The script drives the app with a temporary XCUITest, because axe cannot drive Xcode 27 simulators.
   - It removes that XCUITest when it exits.
3. Inspect the images visually with the same rejection criteria as [01 - Refresh](01-refresh.md).
4. Convert the home screen, the only one the landing shows, with `cwebp -q 85 -resize 540 0 <output-dir>/ios-accueil.png -o landing/public/screenshots/ios-accueil.webp`.
   - The site also shows a dark twin, `ios-accueil-sombre.webp`, from the same folder; replace it too.
   - `landing/app/accessibility.test.tsx` pins the hash of both files, so update them there.
   - The script also captures the 2027 year list and July 2027.
   - Keep them out of `landing/public/`, because their cumulative carry-over contradicts the landing's per-month story.

## Output

`landing/public/screenshots/ios-accueil.webp`, the December home screen of the QA account.
