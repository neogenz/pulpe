# Releasing Pulpe on Android

The Expo project is linked. PR #608 has produced both a successful EAS preview
APK and a successful GitHub Maestro smoke run. Play signing, submission and OTA
still need their first successful run, so keep treating those sections as a
checklist rather than a description of a finished release pipeline.

## What must exist before any of this runs

| #   | Thing                                     | Where                                                                | Blocks                 |
| --- | ----------------------------------------- | -------------------------------------------------------------------- | ---------------------- |
| 1   | Expo account + `eas init` + GitHub link   | expo.dev                                                             | every build/workflow   |
| 2   | Google Play Console account (one-off fee) | play.google.com/console                                              | every submit           |
| 3   | Play service-account JSON                 | Play Console → API access                                            | Play upload (fastlane) |
| 4   | Google OAuth client IDs (web + Android)   | Google Cloud, project `894420283180`                                 | Google sign-in         |
| 5   | PostHog project key (EU host)             | posthog.com                                                          | analytics + JS errors  |
| 6   | Backend env on Railway                    | `MIN_ANDROID_VERSION`, `LATEST_ANDROID_VERSION`, `ANDROID_STORE_URL` | force-update gate      |
| 7   | `assetlinks.json` on `app.pulpe.app`      | `frontend/projects/webapp/public/.well-known/` (done)                | App Links verification |

`eas init` writes `extra.eas.projectId` into `app.json`; `updates.url` points at
the same project, so a binary checks its channel for an update on every launch.

## First-time setup

```bash
cd android
pnpm dlx eas-cli@latest login
pnpm dlx eas-cli@latest init
```

Link the GitHub repository from the EAS project. In the GitHub `Preview`
environment, create `MAESTRO_EMAIL`, `MAESTRO_PASSWORD` and `MAESTRO_PIN`
secrets for a deterministic account containing an unchecked `Loyer` operation.

Then the upload key. Let EAS generate and hold it — a keystore on a laptop is a
keystore that gets lost, and Play App Signing means losing the upload key is
recoverable while losing a self-managed app-signing key is not:

```bash
pnpm dlx eas-cli@latest credentials --platform android
```

This certificate signs APKs installed directly and authenticates AAB uploads;
it does **not** sign the APK Play delivers. Keep its SHA-1 in the Android OAuth
client only if direct production APKs must support Google sign-in, and its
SHA-256 in `assetlinks.json` only if those APKs must verify App Links.

After the first AAB is accepted, open **Play Console → Play app signing → App
signing key certificate** (under App integrity / Play Store distribution). That
is the certificate seen by an internal tester. Register its **SHA-1** in the
Android OAuth client and its **SHA-256** in `assetlinks.json`. Repeat for every
active Play app-signing certificate during a signing-key rotation. Debug and
EAS upload certificates remain separate identities; obtain their SHA-1/SHA-256
from the tool that owns each keystore and register them only for the
distributions that still use them.

## The three profiles

`eas.json` defines them; each carries its own OTA channel of the same name.

| Profile       | Output                            | Distribution | Use                        |
| ------------- | --------------------------------- | ------------ | -------------------------- |
| `development` | APK, dev client                   | internal     | day-to-day, needs Metro    |
| `preview`     | APK, standalone                   | internal     | share a build, run Maestro |
| `production`  | AAB, auto-incremented versionCode | Play         | releases                   |

`appVersionSource: "remote"` means EAS owns `versionCode`; nothing in the repo
tracks it and nothing should. The user-facing `version` stays in `app.json`,
in lockstep with the root `package.json` and `android/package.json` like every
other Pulpe surface. The unified `/release` workflow bumps the private Android
workspace through Changesets and synchronizes `app.json`; do not edit either
Android version as a separate release step.

## Workflows

`.github/workflows/android-distribute.yml` publishes to Google Play. It only
runs when dispatched by hand (the `/release` skill does it after production is
finalized), and it never touches the production or beta tracks:

- **`internal`** builds the dispatched ref with `eas build --local` on the
  GitHub runner, then uploads the AAB with fastlane `supply` to the **internal**
  track, rolled out to internal testers under the release name `version`. The
  local build still uses the upload key and the remote `versionCode` that EAS
  owns, but it spends none of the monthly cloud-build quota, and the upload
  skips the EAS submission queue, which once held a release for three hours.
- **`promote-alpha`** promotes the internal release to the closed **Alpha**
  track. With several releases on internal, pass the `versionCode` to promote.
- **`validate_only`** has Google check the whole change without publishing it.
  A build run still consumes a `versionCode`, like every build attempt.

```bash
gh workflow run android-distribute.yml --ref production -f action=internal
gh workflow run android-distribute.yml --ref production -f action=promote-alpha
```

GitHub dispatches a workflow only once it exists on `main`, and only from a ref
that contains it: until a release brings this file to `production`, use
`--ref main`.

The lanes live in `fastlane/Fastfile`, pinned by `Gemfile.lock`. The jobs run in
the GitHub environment `android-distribution`, which holds three secrets:

| Secret                      | Value                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXPO_TOKEN`                | expo.dev → account settings → Access tokens (a robot token of the `maximedesogus` account works); lets the build fetch the upload key and `versionCode` |
| `PLAY_SERVICE_ACCOUNT_JSON` | the full JSON key of the Play service account that `eas submit` used (item 3), pasted as is                                                             |
| `POSTHOG_CLI_API_KEY`       | the same PostHog personal API key as the EAS variable of that name (see Crash symbols); a Secret EAS variable never reaches a local build               |

A manual fallback stays available: `eas submit -p android --profile production`
sends an AAB through EAS to the internal track as a draft. `promote-alpha` only
picks a completed release on its own, so after this fallback pass the
`versionCode` to promote.

There is no per-pull-request EAS build on purpose. The Free plan meters cloud
builds per month, and a build on every Android PR spent the quota the
production AAB needs; the preview APK a PR requires is already built by
`android-e2e.yml` on the GitHub runner. To hand a `preview` build to someone,
run `eas build -p android -e preview` by hand, or wait for the Play internal
track. A shareable APK per PR without the quota would be
`eas build --local` on the runner with an `EXPO_TOKEN`; not wired today.

`.github/workflows/android-e2e.yml` owns the smoke gate without a paid Expo
plan. It generates a release APK for x86_64, checks that every native library
in it is aligned for 16 KB pages (Play refuses the bundle otherwise), boots an
API 35 emulator, verifies the pinned Maestro archive before installing it, and
fails when any journey fails. Maestro output stays on the ephemeral runner,
never in public artifacts.

Android declares React and ReactDOM 19.2.3 together even though it does not ship
a web build. `expo-router` has an optional ReactDOM peer; without the local
declaration, Expo Doctor traverses the monorepo and borrows Landing's 19.2.8,
then reports a duplicate React installation. Landing deliberately remains on
React/ReactDOM 19.2.8.

## Closed test

A personal Play developer account gets production access only after a closed
test that keeps at least 12 opted-in testers for 14 consecutive days. The
counter starts once the twelfth tester has opted in.

- `android-distribute.yml` promotes the internal release to the closed track
  (`promote-alpha`), and Google reviews every closed release before testers see
  it. Managed publishing is off, so it reaches testers once approved.
- The testers of the closed track are the members of the Google Group
  `pulpe-android-beta`. Link to its About page
  (<https://groups.google.com/g/pulpe-android-beta/about>): the group home
  shows a permission error to signed-out visitors, and the About page is
  readable only while the group setting "who can see the group" is "anyone on
  the web". A track takes either e-mail lists or groups, never both. Joining the group
  only makes someone eligible: they count toward the twelve once they have
  opted in at <https://play.google.com/apps/testing/app.pulpe.android>, which
  is also where the app installs from.
- The webapp recruits them: the dashboard shows `pulpe-android-beta-invite` to
  Android browsers behind the PostHog flag `android_beta_invite`. Turn the flag
  on only once Google has approved a closed release and the webapp carrying the
  card is in production; before that the second step leads nowhere.

## Crash symbols

R8 obfuscates release builds, and Hermes compiles the JavaScript bundle, so a
crash reaches PostHog unreadable unless the build uploads its R8 mapping and
its Hermes source map. `posthog-react-native/expo` (`app.config.js`) wires both
into the release Gradle build: the `com.posthog.android` plugin uploads the
mapping, `posthog.gradle` uploads the source map. `metro.config.js` stamps the
debug id that ties the bundle to its map, and `@posthog/cli` is pinned in
`devDependencies`.

The plugin is added only when `EXPO_PUBLIC_POSTHOG_ENABLED` is `true`, that is
on the `production` and `production-apk` profiles. A failed upload fails the
build, so the preview APK and the CI smoke build, which report nothing, never
attempt one.

Create one variable in the EAS **production** environment, visibility
**Secret**: `POSTHOG_CLI_API_KEY`, a PostHog personal API key with scopes
_error tracking: write_ + _organization: read_. Omit `--value` so the CLI
prompts for the key and it never lands in the shell history:

```bash
pnpm dlx eas-cli@latest env:set --environment production --visibility secret --name POSTHOG_CLI_API_KEY
```

`POSTHOG_CLI_HOST` (`https://eu.posthog.com`, the EU app host, not the
`eu.i.` ingestion host) and `POSTHOG_CLI_PROJECT_ID` are not secret and live in
the `production` profile of `eas.json`.

The GitHub build cannot read that Secret variable, so `android-distribute.yml`
takes the same key from the `POSTHOG_CLI_API_KEY` secret of the
`android-distribution` environment.

To verify an upload happened, search the build log (Run gradlew phase) for
the `PostHogUpload` and `uploadPostHogProguardMappings` tasks, then open PostHog
→ Error tracking → Configuration → Symbol sets: the build adds a Hermes source
map and a ProGuard mapping for `app.pulpe.android`, `version`, `versionCode`.
The real proof is a crash from that build whose frames show `src/…` files and
unobfuscated class names.

An OTA update ships a new bundle without a Gradle build, so nothing uploads its
source map; its JavaScript crashes stay minified.

## OTA vs a new binary

`runtimeVersion` uses the `appVersion` policy, so an update only reaches builds
whose `version` matches exactly.

Ship over the air with the profile-pinned script, never a bare `eas update`:

```bash
pnpm --filter pulpe-android update:production --message "…"
```

`eas update` does not read the `env` of an `eas.json` build profile, so run
bare it bundles whatever `.env` the machine holds — a production update could
point every installed app at a local or preview backend. The script runs it
with the profile's own `EXPO_PUBLIC_*` values, which win over `.env` files.
Any other `eas update` flag passes through.

What can go over the air:

- JavaScript and TypeScript changes
- copy, styles, images under `assets/`
- anything under `src/`

Cut a new binary instead when:

- a native module is added, removed or upgraded (anything in `plugins`)
- `app.json` changes outside `version` — permissions, intent filters, icons
- the Expo SDK or React Native version moves
- `version` itself changes, which by definition ends the current runtime

The rule to remember: if `npx expo prebuild` would produce different native
output, it is a binary. There is no gradual rollout for OTA — an update is live
for the whole channel at once, so the rollback is a second update, not a
setting:

```bash
pnpm dlx eas-cli@latest update:republish --group <previous-group-id>
```

## Maestro journeys

Seven flows in `maestro/`, covering what must never break:

| Flow                   | Proves                                                 |
| ---------------------- | ------------------------------------------------------ |
| `login-vault.yaml`     | sign in, unlock the vault, reach the month             |
| `check-operation.yaml` | pointing persists, and un-pointing undoes it           |
| `add-operation.yaml`   | an operation is written, found in its budget, deleted  |
| `vault-resume.yaml`    | a return past the auto-lock asks for the existing PIN  |
| `onboarding.yaml`      | the eight onboarding screens chain to a real budget    |
| `i18n.yaml`            | switches FR/EN/DE/IT and proves restart persistence    |
| `smoke.yaml`           | composes login, localization, pointing and an addition |

The CI runs each flow `smoke.yaml` composes, then `vault-resume.yaml` on the
app it leaves signed in; `.github/scripts/ci-security.test.mjs` fails when the
workflow's list and `smoke.yaml` disagree.
`onboarding.yaml` registers a real account, so running it per push would fill
the database with throwaway users; run it by hand before a release with a
disposable address.

Install Maestro, boot an emulator, install the preview APK and start the local
backend/Supabase seed, then run:

```bash
pnpm --filter pulpe-android test:e2e
```

The local seed credentials are explicit fallbacks. GitHub Actions uses
`MAESTRO_EMAIL`, `MAESTRO_PASSWORD` and `MAESTRO_PIN` secrets from the
`Preview` environment instead. The workflow pins Maestro 2.7.0. Its console,
debug metadata and screenshots can contain evaluated credentials or individual
PIN digits: do not publish them. Reproduce failures locally with disposable
credentials when the job status alone is insufficient.

Run five consecutive green pull-request checks before making the Maestro smoke
status required in branch protection.

PR #608 established the original login and pointing smoke on GitHub. The i18n
integration adds `i18n.yaml` to that composition. `onboarding.yaml` remains
manual because it registers a real account; run it with a disposable address
before promoting the first Play build.

Every release candidate must be generated after the `expo-localization` plugin
has declared `fr`, `en`, `de` and `it` in `app.json`; changing that list requires
a new binary, not an OTA update. Before promotion, run the composed smoke on a
narrow emulator with Android font scale 1.3 so the German actions and TalkBack
labels are exercised on the exact candidate head.

## Play Console listing

- **Title** Pulpe · **Category** Finance · **Copy** French
- Icon: `assets/images/adaptive-icon.png` (adaptive, `#C6F0BA` background)
- Feature graphic: edited in the Play Console.
- Phone screenshots: generated from the real app, never edited in the Play
  Console (see [Store screenshots](#store-screenshots)).
- **Data safety**: internal-only releases are currently exempt from publishing
  the form, but complete it before any closed, open or production track. Audit
  the current build and privacy policy against this inventory — do not reduce
  the declaration to email and amounts:

  | Play data family         | Current Android flow                                                                                                                         | Purpose and control                                                                                                      |
  | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
  | Personal info            | Supabase/backend receive account email, user ID and profile name. PostHog receives the account user ID (`identify`).                         | Account management, authentication and app functionality; the user ID also for analytics, under the diagnostics control. |
  | Financial info           | User-entered amounts, balances and savings goals reach the backend as AES-256-GCM ciphertext.                                                | Core app functionality; TLS in transit, server has no vault key.                                                         |
  | Other user content       | Budget, operation and goal names, tags, descriptions and dates support the user's records.                                                   | Core app functionality; review each field's encryption before declaring.                                                 |
  | App activity             | PostHog receives screen names and allow-listed onboarding/auth interaction events, without route IDs, typed text or amounts.                 | Analytics; production only, controlled by “Partager les diagnostics”.                                                    |
  | App info and performance | PostHog receives uncaught JavaScript exceptions, unhandled rejections and JVM crash logs, plus app version, build, platform and environment. | Diagnostics (declare “Crash logs”); no session replay, same user control.                                                |
  | Device or other IDs      | PostHog assigns a distinct/device identifier and SDK device/app/OS properties.                                                               | Analytics and diagnostics; same user control.                                                                            |

  Verify the final Play answers against the PostHog/Supabase processor terms,
  retention, deletion path and whether each transfer qualifies as “sharing”
  under Play's definitions. The encryption note in `docs/ENCRYPTION.md` is
  stronger than transport encryption, but it does not remove these collection
  categories.

Once the listing is published, its URL becomes `ANDROID_STORE_URL` on the
backend (item 7). Until that variable is set, the force-update gate has no
destination: it will still block the app, but its button has nowhere to go.

## Store screenshots

The six phone screenshots of the listing are the App Store ones on Android:
the same headlines, around captures of the real app taken on every release
that ships Android changes.

```bash
pnpm --filter pulpe-android store:screenshots
```

It needs this workspace's backend on port 3000 and the local Supabase with its
seed; it starts neither. It builds a release APK against them, boots the
dedicated `Pulpe_Play_Captures` emulator without a window, signs in to
`demo@pulpe.test`, and runs `maestro/store-screenshots.yaml` once per language
folder of `fastlane/metadata/android/`, with a fixed status bar (9:41, full
battery). `landing/scripts/generate-store-screenshots.ts` then frames each
capture under its headline and writes
`fastlane/metadata/android/<language>/images/phoneScreenshots/`, and
`fastlane/metadata/android/screenshots-version` records the app version they
show. Look at every image before committing them: a loading state, a toast, a
text cut off or figures that differ from the App Store visuals (a negative
year-end balance) is a reason to run it again, not to ship it. The script runs
on macOS only and needs the `system-images;android-36;google_apis_playstore;arm64-v8a`
image installed.

- **Upload.** The `internal` lane uploads these screenshots with the AAB, in the
  same Play edit, so `validate_only` checks both. Leading images already
  identical on Play stay; from the first one that changed, the rest are sent
  again in order. The listing text and the feature graphic stay in the Play
  Console.
- **Freshness.** The `internal` job of `android-distribute.yml` stops before
  the build when `screenshots-version` differs from `app.json`'s version.
- **Languages.** Each folder is a Play listing language and must already exist
  in the Play Console, because the upload never writes listing text (a folder
  without a listing would publish an empty translation). Today: `fr-FR`. After
  adding a translation in the Play Console, generate its folder once with
  `pnpm --filter pulpe-android store:screenshots de-DE` (or `it-IT`, `en-US`);
  it then joins every refresh. Headlines live in the generator, French first.
- **Seed.** The seed only holds 2026 budgets, so the emulator clock is pinned
  to Saturday 7 November 2026, the day the App Store captures show. Every row
  a test or a hand edit adds to `demo@pulpe.test` lands in the captures too
  (a few transfers in December are enough to turn the year-end balance
  negative): capture from a freshly seeded database (`bun run supabase:reset`
  in `backend-nest`).

## Release notes

`GET /whats-new/android` exists and works, and the app asks it once per
upgrade. It answers with nothing today: every entry in
`landing/data/releases.json` is tagged `["web", "ios"]` or narrower, and the
Android feed only returns entries whose `platforms` include `android`.

So the first Android release has one extra step the iOS ones do not: add
`"android"` to the `platforms` array of that release in
`landing/data/releases.json`, and mirror it into
`backend-nest/src/modules/whats-new/domain/releases-data.ts`, which is the
checked-in copy the deployed backend actually reads. Miss it and the sheet
simply never appears — no error, no log, nothing to notice.

Android reads `version` (the repo version, which the bundle ships verbatim)
where iOS reads `iosVersion`, so no separate Android numbering is needed.

## App Links

`app.json` declares the intent filter for `https://app.pulpe.app/reset-password`
with `autoVerify`. The webapp serves the matching
`https://app.pulpe.app/.well-known/assetlinks.json` from
`frontend/projects/webapp/public/.well-known/assetlinks.json`. It lists the
**Play app-signing SHA-256** (Play Console → Signature d'application), so only
builds Play delivers verify. Add a fingerprint there for any other distribution
that must open links in the app, and for every new key after a signing-key
rotation.

Check a Play-installed build with `adb shell pm get-app-links app.pulpe.android`:
`verified` means password-reset links open the app. Without verification they
open in the browser, where the web page still handles the reset.
