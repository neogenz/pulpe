import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const github = fileURLToPath(new URL("..", import.meta.url));
const workflow = readFileSync(join(github, "workflows/ci.yml"), "utf8");

// Runs a real step of ci.yml with a fake xcodebuild that prints `log`, then
// exits or hangs. Fake sleeps and a 10 s timeout keep the hangs short, yet leave
// a busy machine the time to detect one.
const runStep = (name, log, { hangs = false } = {}) => {
  const step = workflow
    .split(`- name: ${name}\n`)[1]
    ?.match(/ {8}run: \|\n((?: {10}.*\n|\n)+)/)?.[1];
  assert.ok(step, `missing step ${name}`);
  const directory = mkdtempSync(join(tmpdir(), "pulpe-xcode-tests-"));
  const bin = join(directory, "bin");
  try {
    symlinkSync(github, join(directory, ".github"));
    mkdirSync(join(directory, "ios"));
    mkdirSync(bin);
    writeFileSync(
      join(bin, "xcodebuild"),
      `#!/bin/bash\nprintf '%s\\n' "$LOG"\n[ "$HANGS" = false ] || exec tail -f /dev/null\n`,
      { mode: 0o755 },
    );
    writeFileSync(join(bin, "sleep"), "#!/bin/bash\nexec /bin/sleep 0.02\n", {
      mode: 0o755,
    });
    const result = spawnSync(
      "bash",
      ["-ec", step.replace(/(\.log) \d+/, "$1 10")],
      {
        cwd: join(directory, "ios"),
        encoding: "utf8",
        timeout: 60000,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          LOG: log,
          HANGS: String(hangs),
        },
      },
    );
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

const SUCCEEDED = "** TEST SUCCEEDED **";
const FAILED = "** TEST FAILED **";

test("the iOS unit step only accepts a run that reached its last test", () => {
  const run = (log, options) => runStep("🧪 Run Unit Tests", log, options);
  const unfinished = [
    "✔ Suite AppStateLockReasonTests passed after 0.192 seconds.",
    "◇ Suite AppStateLogoutBiometricTests started.",
    ...Array(500).fill('✔ Test "a test" passed after 0.001 seconds.'),
  ].join("\n");
  const total = (verdict) =>
    `${unfinished}\nTest run with 3238 tests in 362 suites ${verdict} after 176.642 seconds.`;

  assert.equal(run(unfinished).status, 1);
  // A quiet log before the last test is a slow build: only the timeout ends it.
  const stuck = run(unfinished, { hangs: true });
  assert.equal(stuck.status, 1);
  assert.doesNotMatch(stuck.stdout, /after the last test/);
  const failedThenHung = run(total("failed"), { hangs: true });
  assert.equal(failedThenHung.status, 1);
  assert.match(failedThenHung.stdout, /after the last test/);
  assert.equal(run(`${total("passed")}\n${FAILED}`).status, 1);

  const passedThenHung = run(total("passed"), { hangs: true });
  assert.equal(passedThenHung.status, 0);
  assert.match(passedThenHung.stdout, /Suite AppStateLockReasonTests passed/);
  assert.equal(run(`${total("passed")}\n${SUCCEEDED}`).status, 0);
});

test("the iOS smoke step demands both tests and a finished run", () => {
  const run = (log, options) => runStep("🧪 Run the smoke test", log, options);
  const executed = (count) => `Executed ${count} tests, with 0 failures`;

  assert.equal(run(`${executed(2)}\n${SUCCEEDED}`).status, 0);
  assert.equal(run(`${executed(2)}\n${SUCCEEDED}`, { hangs: true }).status, 0);
  assert.equal(run(`${executed(0)}\n${SUCCEEDED}`).status, 1);
  assert.equal(run(`${executed(2)}\n${FAILED}`).status, 1);
  const hung = run(executed(2), { hangs: true });
  assert.equal(hung.status, 1);
  assert.doesNotMatch(hung.stdout, /after the last test/);
});

test(
  "a killed run leaves neither xcodebuild nor its log reader running",
  { timeout: 20000 },
  async () => {
    const directory = mkdtempSync(join(tmpdir(), "pulpe-xcode-tests-"));
    writeFileSync(
      join(directory, "xcodebuild"),
      "#!/bin/bash\necho '✔ started'\nexec tail -f /dev/null\n",
      { mode: 0o755 },
    );
    writeFileSync(
      join(directory, "sleep"),
      "#!/bin/bash\nexec /bin/sleep 0.02\n",
      {
        mode: 0o755,
      },
    );
    // Its own process group, so that whatever it leaves behind can be found.
    const script = spawn(
      "bash",
      [join(github, "scripts/run-xcode-tests.sh"), "log", "600", "", "x", "--"],
      {
        cwd: directory,
        detached: true,
        stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, PATH: `${directory}:${process.env.PATH}` },
      },
    );
    const alive = () => {
      try {
        return process.kill(-script.pid, 0);
      } catch {
        return false;
      }
    };
    try {
      // The line only comes out once the log reader is up.
      await new Promise((resolve) => script.stdout.once("data", resolve));
      script.kill("SIGTERM");
      for (let tries = 0; alive() && tries < 50; tries++) await delay(100);
      assert.equal(alive(), false);
    } finally {
      if (alive()) process.kill(-script.pid, "SIGKILL");
      rmSync(directory, { recursive: true, force: true });
    }
  },
);
