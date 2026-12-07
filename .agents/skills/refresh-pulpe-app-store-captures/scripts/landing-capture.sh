#!/usr/bin/env bash
# Captures the landing screens (Accueil, année 2027, juillet 2027) of the QA account built
# by landing-dataset.ts, on the dedicated capture simulator, into $1 (PNG, full resolution).
set -euo pipefail

SKILL_DIR=$(cd "$(dirname "$0")/.." && pwd)
WORKSPACE_DIR=$(cd "$SKILL_DIR/../../.." && pwd)
OUT_DIR=$(mkdir -p "${1:?usage: landing-capture.sh <output-dir>}" && cd "$1" && pwd)
DATASET="$SKILL_DIR/scripts/landing-dataset.ts"
DRIVER="$WORKSPACE_DIR/ios/PulpeUITests/LandingCaptureUITests.swift"
DERIVED_DATA="${PULPE_CAPTURE_DERIVED_DATA:-$WORKSPACE_DIR/ios/build/landing-capture}"
DEVICE_NAME="Pulpe Landing Captures"
DEVICE_TYPE="com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max"

# Fails loudly when the dataset changes its quoting, instead of signing in with an
# empty email and timing out 90 s later.
constant() {
  local value
  value=$(sed -n "s/^export const $1 = '\(.*\)';/\1/p" "$DATASET")
  [[ -n "$value" ]] || { echo "constant $1 not found in $DATASET" >&2; exit 1; }
  echo "$value"
}
QA_EMAIL=$(constant QA_EMAIL)
QA_PASSWORD=$(constant QA_PASSWORD)
QA_PIN=$(constant QA_PIN)

curl --fail --silent http://127.0.0.1:3000/health >/dev/null ||
  { echo "Start this worktree's backend on port 3000 first." >&2; exit 1; }

UDID=$(xcrun simctl list -j devices available | python3 -c "
import json, sys
devices = [d for runtime in json.load(sys.stdin)['devices'].values() for d in runtime
           if d['name'] == '$DEVICE_NAME' and d.get('deviceTypeIdentifier') == '$DEVICE_TYPE']
print(devices[0]['udid'] if devices else '')")
if [[ -z "$UDID" ]]; then
  RUNTIME=$(xcrun simctl list -j runtimes available | python3 -c "
import json, sys
runtimes = [r['identifier'] for r in json.load(sys.stdin)['runtimes'] if r['platform'] == 'iOS'
            and any(d['identifier'] == '$DEVICE_TYPE' for d in r.get('supportedDeviceTypes', []))]
if not runtimes:
    sys.exit('No installed iOS runtime supports $DEVICE_TYPE: install one in Xcode > Settings > Components.')
print(runtimes[-1])")
  UDID=$(xcrun simctl create "$DEVICE_NAME" "$DEVICE_TYPE" "$RUNTIME")
fi
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl ui "$UDID" appearance light
xcrun simctl status_bar "$UDID" override --time 09:41 --batteryState charged \
  --batteryLevel 100 --wifiBars 3 --cellularBars 4

cp "$SKILL_DIR/scripts/LandingCaptureUITests.swift" "$DRIVER"
cleanup() {
  rm -f "$DRIVER"
  (cd "$WORKSPACE_DIR/ios" && xcodegen generate --use-cache >/dev/null) || true
  xcrun simctl status_bar "$UDID" clear || true
}
trap cleanup EXIT

cd "$WORKSPACE_DIR/ios"
xcodegen generate --use-cache >/dev/null
TEST_RUNNER_PULPE_CAPTURE_EMAIL=$QA_EMAIL \
TEST_RUNNER_PULPE_CAPTURE_PASSWORD=$QA_PASSWORD \
TEST_RUNNER_PULPE_CAPTURE_PIN=$QA_PIN \
TEST_RUNNER_CAPTURE_OUTPUT_DIR="$OUT_DIR" \
  xcodebuild test -project Pulpe.xcodeproj -scheme PulpeUITests -configuration Local \
    -derivedDataPath "$DERIVED_DATA" -destination "id=$UDID" \
    -only-testing:PulpeUITests/LandingCaptureUITests

ls -l "$OUT_DIR"/ios-*.png
