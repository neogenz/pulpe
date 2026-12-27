import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const workflow = readFileSync(
  new URL("../workflows/ios-distribute.yml", import.meta.url),
  "utf8",
);
const BUILD_STATE = workflow.match(/ {6}BUILD_STATE: >-\n((?: {8}.*\n)+)/)[1];

// Runs a real step for version 1.4.2 build 3. The fake `asc` prints `answers`
// one call after the other and fails once there is none left.
const runStep = (name, answers, env = {}) => {
  const step = workflow
    .split(`- name: ${name}\n`)[1]
    ?.match(/ {8}run: \|\n((?: {10}.*\n|\n)+)/)?.[1];
  assert.ok(step, `missing step ${name}`);
  const directory = mkdtempSync(join(tmpdir(), "pulpe-ios-distribute-"));
  const bin = join(directory, "bin");
  try {
    mkdirSync(bin);
    answers.forEach((data, index) =>
      writeFileSync(join(directory, String(index)), JSON.stringify({ data })),
    );
    for (const [command, script] of Object.entries({
      asc: 'n=$(cat calls 2>/dev/null || echo 0); echo $((n + 1)) > calls; cat "$n"',
      sleep: "",
      gh: 'echo "$SOURCE_SHA"',
      node: 'echo "node $*"',
    }))
      writeFileSync(join(bin, command), `#!/bin/bash\n${script}\n`, {
        mode: 0o755,
      });
    const result = spawnSync("bash", ["-ec", step], {
      cwd: directory,
      encoding: "utf8",
      timeout: 20000,
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        BUILD_STATE,
        EXPECTED_MARKETING_VERSION: "1.4.2",
        BUILD_NUMBER: "3",
        CHANNEL: "internal",
        SOURCE_SHA: "a".repeat(40),
        GITHUB_REPOSITORY: "neogenz/pulpe",
        GITHUB_OUTPUT: join(directory, "output"),
        GITHUB_ENV: join(directory, "env"),
        ...env,
      },
    });
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};
const status = (...args) => runStep(...args).status;

const build = (version, processingState = "VALID", expired = false) => ({
  id: `build-${version}`,
  attributes: { version, processingState, expired },
});
const version = (versionString, appStoreState, appVersionState) => ({
  attributes: { versionString, appStoreState, appVersionState },
});
const unusable = [
  [build("3", "FAILED")],
  [build("3", "INVALID")],
  [build("3", "FUTURE_STATE")],
  [build("3", "VALID", true)],
  [build("3"), build("3")],
];

test("an existing build stops a release, and an unusable one stops everything", () => {
  const query = "Query exact App Store build";
  const release = { CHANNEL: "release" };
  assert.equal(status(query, [[build("2")]]), 0);
  assert.equal(status(query, [[build("2")]], release), 0);
  assert.equal(status(query, [[build("3")]]), 0);
  assert.equal(status(query, [[build("3")]], release), 1);
  for (const builds of unusable) assert.equal(status(query, [builds]), 1);
  assert.notEqual(status(query, []), 0);
});

test("only a version newer than every distributed one accepts a build", () => {
  const verify = (...versions) =>
    status("Verify marketing version accepts new builds", [versions]);
  const live = ["READY_FOR_SALE", "READY_FOR_DISTRIBUTION"];
  assert.equal(verify(), 0);
  assert.equal(verify(version("1.4.1", ...live)), 0);
  for (const state of ["PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED"])
    assert.equal(verify(version("1.4.2", state, state)), 0);
  for (const closed of [
    version("1.4.2", ...live),
    version("1.4.10", ...live),
    version("1.4.10", "READY_FOR_SALE", "PREPARE_FOR_SUBMISSION"),
    version("1.4.10", "PREPARE_FOR_SUBMISSION", "READY_FOR_DISTRIBUTION"),
    version("1.4.2", "WAITING_FOR_REVIEW", "WAITING_FOR_REVIEW"),
    version("1.4.2", "PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED"),
    version("latest", ...live),
  ])
    assert.notEqual(verify(closed), 0, JSON.stringify(closed));
});

test("a build takes the number after the highest one of its version", () => {
  const verify = (builds, number) =>
    status("Verify next build number for marketing version", [builds], {
      BUILD_NUMBER: number,
    });
  assert.equal(verify([], "1"), 0);
  assert.equal(verify([], "2"), 1);
  const builds = [build("9"), build("10", "FAILED"), build("2", "VALID", true)];
  assert.equal(verify(builds, "11"), 0);
  assert.equal(verify(builds, "10"), 1);
  assert.equal(verify([build("beta")], "1"), 1);
  assert.equal(verify([build("2"), build("2")], "3"), 1);
});

test("the polls wait for a valid build and stop on an unusable one", () => {
  const uploaded = "Poll uploaded App Store build";
  const existing = "Poll App Store build processing";
  const processing = [build("3", "PROCESSING")];
  assert.equal(status(uploaded, [[], processing, [build("3")]]), 0);
  assert.equal(status(uploaded, Array(30).fill(processing)), 1);
  assert.equal(status(existing, [processing, [build("3")]]), 0);
  assert.equal(status(existing, [[]]), 1);
  for (const builds of unusable) {
    assert.equal(status(uploaded, [builds]), 1);
    assert.equal(status(existing, [builds]), 1);
  }
});

test("only the exact valid build is submitted", () => {
  const submit = (builds) =>
    runStep("Submit approved App Store version once", [builds]);
  const sent = submit([build("2"), build("3")]);
  assert.equal(sent.status, 0, sent.stderr);
  assert.match(sent.stdout, /submit-app-store\.mjs build-3$/m);
  for (const builds of [[], [build("3", "PROCESSING")], ...unusable]) {
    const { status: code, stdout } = submit(builds);
    assert.notEqual(code, 0);
    assert.doesNotMatch(stdout, /submit-app-store/);
  }
});
