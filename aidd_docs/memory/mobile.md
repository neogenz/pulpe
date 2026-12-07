# Mobile

## Platform

- Native iPhone SwiftUI app with strict concurrency; XcodeGen `ios/project.yml` is the project-settings source. Includes a WidgetKit extension and Local/Preview/Prod schemes.
- Android app built with Expo/React Native, Expo Router, TanStack Query and Zustand. It imports TypeScript contracts and calculators from `pulpe-shared`.

## Navigation

```mermaid
---
title: iOS macro flow
---
flowchart LR
    Start["Startup checks"]; Blocked["Maintenance or network"]; Login["Returning-user login"]; Onboarding["New-user onboarding"]; Unlock["PIN or biometric"]; Security["PIN and recovery setup"]; App["Authenticated app"]
    Start -. blocked .-> Blocked; Blocked -. retry .-> Start; Start --> Login; Start --> Onboarding; Start --> Unlock; Login --> Unlock; Onboarding --> Security; Security --> App; Unlock --> App
```

- Android follows the same session → vault → authenticated-app gates through Expo Router route groups.

## Native access

- Face ID/Touch ID, Keychain, Sign in with Apple/Google callback, deep links, BackgroundTasks, WidgetKit, and App Group storage. No camera/location/push permission exists.
- Android uses SecureStore, biometric unlock, App Links/deep links and local notifications (monthly budget reminder, Monday recap; no push); sensitive data backup is disabled.

## UI controls

- Every 1-of-N selector goes through `SegmentedPicker`, a thin wrapper over the native `Picker(.segmented)` — chosen over a hand-built capsule control after an on-device comparison (PR #603) for cross-release stability. `UISegmentedControl` constraints to respect: labels must be plain Text/Image (composed views explode into extra segments), and the selected label's color cannot be styled per instance from SwiftUI (`foregroundStyle` is ignored; only the global UIKit appearance proxy exists) — per-context accent ink is a deliberate concession. A non-nil title must be resolved with `AppLocale.string(...)` before it reaches the wrapper because its `String` title does not localize against Pulpe's explicit app locale.

## State and storage

- Observable stores with API authority; session/encryption secrets use Keychain/memory. Bounded drafts/preferences use UserDefaults; widget snapshots use App Group UserDefaults.
- An iOS `@Observable` flow or view model never marks `@ObservationIgnored` a stored `var` whose change the screen must show, even when it reads it only through a computed property: the screen misses the change and does not redraw (PUL-388: a separated account unchecked by hand stayed checked on screen). A test that reads the value inside `withObservationTracking` catches it.
- Android keeps server state in TanStack Query, app state in Zustand, and the active client key in memory with an optional authenticated SecureStore slot.

## Build and release

- Generate with XcodeGen, build/test through Xcode/GitHub Actions, and export for App Store Connect; no OTA path exists.
- Android builds its production AAB with `eas build --local` on a GitHub runner (EAS keeps the upload key and `versionCode`) and GitHub Actions runs the Maestro smoke flows; Expo Updates provides the OTA path within the configured runtime version.
- `android-distribute.yml` uploads each production AAB to the Play internal track with fastlane and promotes it to the closed test, whose testers are a Google Group; the 12-testers/14-days gate, the webapp invite and its flag are in `android/docs-android/RELEASE.md#closed-test`.
- Android mirrors the iOS feedback sheet, assistant connections and reminders. Feedback is stored under its own `platform` value, and every analytics event carries `platform: android` (`android/docs-android/ANALYTICS.md`).
