#!/usr/bin/env bash
# Regenerates the Play Store phone screenshots from the real app: a release
# build against the local backend and seed account, on a dedicated emulator,
# one pass per listing language. Usage, from the workspace root:
#   pnpm --filter pulpe-android store:screenshots            # every language folder already listed
#   pnpm --filter pulpe-android store:screenshots de-DE      # these languages only (adds the folder)
# SKIP_BUILD=1 reuses the last APK. MAESTRO overrides the maestro binary.
set -euo pipefail

ANDROID_DIR=$(cd "$(dirname "$0")/.." && pwd)
ROOT=$(cd "$ANDROID_DIR/.." && pwd)
LISTING="$ANDROID_DIR/fastlane/metadata/android"
RAW="$ANDROID_DIR/store-screenshots"
APK="$ANDROID_DIR/android/app/build/outputs/apk/release/app-release.apk"
AVD=Pulpe_Play_Captures
APP=app.pulpe.android
MAESTRO=${MAESTRO:-maestro}
export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
export MAESTRO_CLI_NO_ANALYTICS=1

if [ $# -gt 0 ]; then
  locales=("$@")
else
  locales=()
  for dir in "$LISTING"/*/; do [ -d "$dir" ] && locales+=("$(basename "$dir")"); done
fi
[ ${#locales[@]} -gt 0 ] || { echo "No listing language: pass one, e.g. fr-FR" >&2; exit 1; }
for locale in "${locales[@]}"; do
  [[ $locale =~ ^(fr-FR|de-DE|it-IT|en-US)$ ]] || { echo "Unsupported listing language: $locale" >&2; exit 1; }
done

# The seed account lives in the local Supabase, which this script never starts,
# stops or resets: the captures show it as it is.
curl -sf -o /dev/null http://localhost:3000/health || { echo "Start this workspace's backend on port 3000 first" >&2; exit 1; }
curl -s -o /dev/null http://localhost:54321 || { echo "Start the local Supabase first (cd backend-nest && supabase start)" >&2; exit 1; }

if [ "${SKIP_BUILD:-0}" != 1 ]; then
  # The development profile is the one that targets localhost; prebuild runs
  # with it so app.config.js lets that release build use plain HTTP.
  eval "$(node -e 'for (const [k, v] of Object.entries(require(process.argv[1]).build.development.env)) console.log(`export ${k}=${JSON.stringify(v)}`)' "$ANDROID_DIR/eas.json")"
  pnpm --dir "$ROOT" build:shared
  (cd "$ANDROID_DIR" && pnpm exec expo prebuild --platform android --clean --no-install)
  # The generated gradle.properties caps Metaspace at 512 MB, and R8 on the release build runs out of it.
  (cd "$ANDROID_DIR/android" && ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a \
    "-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g")
fi

emulator_pid=
cleanup() {
  if [ -n "${ANDROID_SERIAL:-}" ]; then
    adb shell am broadcast -a com.android.systemui.demo -e command exit > /dev/null || true
    adb shell settings put global auto_time 1 > /dev/null || true
  fi
  if [ -n "$emulator_pid" ]; then kill "$emulator_pid" 2> /dev/null || true; fi
}
trap cleanup EXIT

serial=$(for d in $(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }'); do
  if [ "$(adb -s "$d" emu avd name 2>/dev/null | head -n 1 | tr -d '\r')" = "$AVD" ]; then echo "$d"; fi; done | head -n 1)
if [ -z "$serial" ]; then
  if ! emulator -list-avds | grep -qx "$AVD"; then
    echo no | avdmanager create avd --name "$AVD" --device pixel_6 \
      --package "system-images;android-36;google_apis_playstore;arm64-v8a"
  fi
  before=$(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }')
  mkdir -p "$RAW"
  emulator -avd "$AVD" -no-window -no-snapshot -no-audio -no-boot-anim > "$RAW/emulator.log" 2>&1 &
  emulator_pid=$!
  alive() { kill -0 "$emulator_pid" 2> /dev/null || { tail -n 20 "$RAW/emulator.log" >&2; exit 1; }; }
  until serial=$(adb devices | awk 'NR > 1 && $2 == "device" { print $1 }' | grep -vxF "$before" | head -n 1) && [ -n "$serial" ]; do alive; sleep 2; done
  until [ "$(adb -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do alive; sleep 2; done
fi
export ANDROID_SERIAL=$serial

adb reverse tcp:3000 tcp:3000
adb reverse tcp:54321 tcp:54321
adb install -r "$APK" > /dev/null
# A freshly booted emulator spends minutes optimising its system apps, and the
# app then misses Maestro's timeouts: finish that work before the first tap.
adb shell cmd package bg-dexopt-job > /dev/null
adb shell cmd package compile -m speed -f "$APP" > /dev/null
# On a loaded Mac the "isn't responding" dialog covers the screen Maestro is waiting for.
adb shell settings put global hide_error_dialogs 1
adb shell settings put system font_scale 1.0
adb shell cmd uimode night no
for anim in window_animation_scale transition_animation_scale animator_duration_scale; do
  adb shell settings put global "$anim" 0
done
# Pinned to 7 November of this year, the month the App Store captures show: same
# figures on both stores. The seed covers the year of the last reset and the one
# before, so the local database must have been reset this year.
adb shell settings put global auto_time 0
adb shell cmd alarm set-timezone Europe/Zurich
adb shell cmd alarm set-time "$(TZ=Europe/Zurich date -j -f "%Y-%m-%d %H:%M" "$(date +%Y)-11-07 09:41" +%s)000"
# Same status bar on every capture: 9:41, full battery and signal, no notification.
adb shell settings put global sysui_demo_allowed 1
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" > /dev/null; }
demo enter
demo clock -e hhmm 0941
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4 -e fully true
demo network -e mobile hide
demo notifications -e visible false

# The seed account has no stored language, so the app follows the per-app
# locale set below: one sign-in, then one locale switch per pass.
sign_in() {
  adb shell pm clear "$APP" > /dev/null
  adb shell cmd locale set-app-locales "$APP" --user current --locales fr-FR
  "$MAESTRO" test "$ANDROID_DIR/maestro/login-vault.yaml"
}
# The emulator keyboard now and then doubles the first letter typed into the e-mail field.
sign_in || sign_in

for locale in "${locales[@]}"; do
  lang=${locale%%-*}
  echo "Play Store screenshots: $locale"
  adb shell cmd locale set-app-locales "$APP" --user current --locales "$locale"
  rm -rf "${RAW:?}/$locale" && mkdir -p "$RAW/$locale"
  "$MAESTRO" test --test-output-dir "$RAW/$locale" "$ANDROID_DIR/maestro/store-screenshots.yaml"
  # Maestro files the screenshots under a dated run folder; the composer reads them flat.
  find "$RAW/$locale" -path '*/takeScreenshot/*.png' -exec mv {} "$RAW/$locale/" \;
  # Framed apart and swapped in at the end, so a failed pass never leaves the
  # committed folder half written for the next upload.
  framed="$RAW/$locale/framed"
  mkdir -p "$framed"
  pnpm --dir "$ROOT/landing" exec tsx scripts/generate-store-screenshots.ts "$lang" "$RAW/$locale" "$framed"
  # JPEG keeps each visual near 300 KB in git instead of about 1.5 MB.
  for png in "$framed"/*.png; do
    sips -s format jpeg -s formatOptions 90 "$png" --out "${png%.png}.jpg" > /dev/null
    rm "$png"
  done
  out="$LISTING/$locale/images/phoneScreenshots"
  rm -rf "$out" && mkdir -p "$(dirname "$out")" && mv "$framed" "$out"
done

# Records which app version the screenshots show once every listing language
# is fresh; the Play upload refuses screenshots taken on another version.
for dir in "$LISTING"/*/; do
  [[ " ${locales[*]} " == *" $(basename "$dir") "* ]] || {
    echo "screenshots-version unchanged: run it once with no language to cover every listing before a release." >&2
    exit 0
  }
done
# The version of the APK that was captured, not of app.json, so SKIP_BUILD after a bump cannot stamp old screens.
adb shell dumpsys package "$APP" | sed -n 's/.*versionName=//p' | head -n 1 | tr -d '\r' > "$LISTING/screenshots-version"
echo "Done: inspect $LISTING/*/images/phoneScreenshots before committing them."
