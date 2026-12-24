#!/usr/bin/env bash
# Runs `xcodebuild test` and judges it from its log, because since Xcode 26 the
# process can hang after its last test (actions/runner-images#13143).
#
# run-xcode-tests.sh <log> <timeout in s> <last test> <proof>... -- <xcodebuild args>
#
#   last test  pattern of the line printed once every test has run: a log that
#              stops growing for 60 s after it is that hang. Empty: never assume it.
#   proof      pattern the log must contain for the run to pass; all are required.
set -eu

log=$1 timeout=$2 last_test=$3
shift 3
proofs=()
while [ "$1" != "--" ]; do
  proofs+=("$1")
  shift
done
shift

touch "$log"
NSUnbufferedIO=YES xcodebuild test "$@" \
  CODE_SIGNING_ALLOWED=NO \
  -parallel-testing-enabled NO \
  -collect-test-diagnostics never \
  >> "$log" 2>&1 &
xcode_pid=$!

tail -n +1 -f "$log" > >(grep --line-buffered -E '✔|✘|Test Case|Executed|passed|failed|error:|XCTAssert|Suite|TEST (SUCCEEDED|FAILED)') &
tail_pid=$!
stop() { kill "$tail_pid" "$xcode_pid" 2>/dev/null || true; }
# A killed run must not leave xcodebuild and the log reader behind.
trap stop EXIT
trap 'exit 1' HUP INT TERM

size=0
idle=0
while kill -0 "$xcode_pid" 2>/dev/null && [ "$SECONDS" -lt "$timeout" ]; do
  if grep -Eq '\*\* TEST (SUCCEEDED|FAILED) \*\*' "$log"; then
    sleep 5
    break
  fi

  last_size=$size
  size=$(wc -c < "$log")
  if [ "$size" = "$last_size" ]; then idle=$((idle + 10)); else idle=0; fi
  if [ -n "$last_test" ] && [ "$idle" -ge 60 ] && grep -Eq "$last_test" "$log"; then
    echo "📋 No log activity for ${idle}s after the last test: xcodebuild hung, proceeding"
    break
  fi

  # Waiting on a background sleep lets a signal stop the script at once.
  sleep 10 &
  wait $!
done
stop

fail() {
  echo "❌ $1"
  tail -40 "$log"
  exit 1
}
if grep -q '\*\* TEST FAILED \*\*' "$log"; then fail "Tests failed"; fi
for proof in "${proofs[@]}"; do
  grep -Eq "$proof" "$log" || fail "No line of the log matches: $proof"
done
echo "✅ All tests passed"
