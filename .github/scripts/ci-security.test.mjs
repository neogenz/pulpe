import assert from "node:assert/strict";
import {
  readFileSync,
  readdirSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const readPackage = (path) => JSON.parse(read(`${path}/package.json`));
const filesIn = (path) =>
  readdirSync(new URL(`../../${path}`, import.meta.url));

const action = read(".github/actions/setup-supabase-cli/action.yml");
const workflow = read(".github/workflows/ci.yml");
const androidE2eWorkflow = read(".github/workflows/android-e2e.yml");
const production = read(".github/workflows/production.yml");
const iosDistribution = read(".github/workflows/ios-distribute.yml");
const backendPackage = readPackage("backend-nest");
const ciGuide = read("docs/CI.md");
const releaseSkill = read(".claude/skills/release/SKILL.md");

const jobsOf = (yaml) =>
  yaml
    .split("\njobs:\n")[1]
    .split(/^ {2}(?=[\w-]+:$)/m)
    .slice(1)
    .map((body) => [body.slice(0, body.indexOf(":")), body]);

test("every product version field equals the root version", () => {
  const { version } = readPackage(".");
  assert.ok(version);
  for (const path of [
    "frontend",
    "landing",
    "backend-nest",
    "shared",
    "android",
  ])
    assert.equal(readPackage(path).version, version, path);
  assert.equal(JSON.parse(read("android/app.json")).expo.version, version);
});

test("schema consumers use the same Zod version as shared", () => {
  const { zod } = readPackage("shared").dependencies;
  for (const path of ["frontend", "backend-nest", "android"])
    assert.equal(readPackage(path).dependencies.zod, zod, path);
});

test("the backend image runs the Node version of the repository", () => {
  const version = read(".nvmrc").trim();
  const images = [
    ...read("backend-nest/Dockerfile").matchAll(/^FROM (node:\S+) AS /gm),
  ].map(([, image]) => image);
  assert.equal(images.length, 2);
  for (const image of images)
    assert.ok(image.startsWith(`node:${version}-slim@sha256:`), image);
});

test("workflows pin their actions and keep secrets and write tokens away from PRs", () => {
  const files = [
    ...filesIn(".github/workflows").map((file) => `.github/workflows/${file}`),
    ...filesIn(".github/actions").map(
      (name) => `.github/actions/${name}/action.yml`,
    ),
  ];
  const nodeVersion = read(".nvmrc").trim();
  const readsSecretsOnPullRequest = [
    ".github/workflows/android-e2e.yml",
    ".github/workflows/claude-code-review.yml",
  ];
  // Claude posts review comments with the job token.
  const writesWithJobToken = [
    ".github/workflows/claude-code-review.yml",
    ".github/workflows/claude-on-demand.yml",
  ];
  for (const file of files) {
    const yaml = read(file);
    for (const [, use] of yaml.matchAll(/^\s*(?:- )?uses:\s*([^\s#]+)/gm))
      assert.match(
        use,
        /^\.\/|@[0-9a-f]{40}$/,
        `${file}: ${use} is not pinned`,
      );
    for (const [, version] of yaml.matchAll(/NODE_VERSION: "([^"]+)"/g))
      assert.equal(version, nodeVersion, file);
    assert.doesNotMatch(yaml, /pull_request_target/, file);
    if (!writesWithJobToken.includes(file))
      assert.doesNotMatch(yaml, /:\s*write\b|write-all/, file);
    if (
      /^ {2}pull_request:/m.test(yaml) &&
      !readsSecretsOnPullRequest.includes(file)
    )
      assert.doesNotMatch(yaml, /secrets\./, file);
  }
});

test("release jobs read secrets only inside their protected environment", () => {
  for (const [file, environment] of [
    ["staging-proof.yml", "production"],
    ["production.yml", "production"],
    ["production-finalize.yml", "production"],
    ["ios-distribute.yml", "ios-distribution"],
    ["android-distribute.yml", "android-distribution"],
  ])
    for (const [name, body] of jobsOf(read(`.github/workflows/${file}`)))
      if (body.includes("secrets."))
        assert.match(
          body,
          new RegExp(`^ {4}environment: ${environment}$`, "m"),
          `${file}: ${name}`,
        );
});

test("CI Success waits for every other job and judges each of them", () => {
  const jobs = new Map(jobsOf(workflow));
  const success = jobs.get("ci-success");
  jobs.delete("ci-success");
  const needs = success.match(/needs:\s*\[([^\]]+)\]/)[1].match(/[\w-]+/g);
  assert.deepEqual(needs.toSorted(), [...jobs.keys()].toSorted());

  const gate = success.match(
    /- name: ✅ Check all jobs[\s\S]*?\n        run: \|\n([\s\S]*?)(?=\n      - name:)/,
  )[1];
  const results = [
    ...success.matchAll(/RESULT_(\w+): \$\{\{ needs\.([\w-]+)\.result \}\}/g),
  ];
  const routed = [
    ...success.matchAll(
      /REQUIRED_(\w+): \$\{\{ needs\.classify\.outputs\.(\w+) \}\}/g,
    ),
  ];
  assert.deepEqual(
    results.map(([, , job]) => job).toSorted(),
    needs.toSorted(),
  );
  const judge = (changed) =>
    spawnSync("bash", ["-c", gate.replace(/^ {10}/gm, "")], {
      env: {
        PATH: process.env.PATH,
        ...Object.fromEntries(
          results.map(([, unit]) => [`RESULT_${unit}`, "success"]),
        ),
        ...Object.fromEntries(
          routed.map(([, unit]) => [`REQUIRED_${unit}`, "true"]),
        ),
        ...changed,
      },
    }).status;

  assert.equal(judge({}), 0);
  for (const [, unit, job] of results)
    for (const result of ["failure", "cancelled", "skipped"])
      assert.equal(
        judge({ [`RESULT_${unit}`]: result }),
        1,
        `${job} ${result}`,
      );
  for (const [, unit, output] of routed) {
    assert.equal(unit.toLowerCase(), output);
    const notRequired = { [`REQUIRED_${unit}`]: "false" };
    assert.equal(judge({ ...notRequired, [`RESULT_${unit}`]: "skipped" }), 0);
    assert.equal(judge({ ...notRequired, [`RESULT_${unit}`]: "failure" }), 1);
  }
});

test("Supabase archives are pinned and verified before extraction", () => {
  assert.match(
    action,
    /bde26c74b368a8f564e931fd2094c1549405ed62e047e42238eb8e38a9fa869c/,
  );
  assert.match(
    action,
    /d2f9dff3c7f26f90f886df4ea5d9c3db49a9695a4df9a43c3582542c8c5187b8/,
  );
  assert.match(action, /key:.*sha256/);

  const verify = action.indexOf("sha256sum --check");
  const extract = action.indexOf("tar -xzf");
  assert.notEqual(verify, -1);
  assert.notEqual(extract, -1);
  assert.ok(verify < extract, "the archive must be verified before extraction");
});

test("Supabase CLI version stays aligned across CI, local tooling, and docs", () => {
  const version = workflow.match(
    /SUPABASE_CLI_VERSION:\s*["']([^"']+)["']/,
  )?.[1];

  assert.ok(version, "the CI Supabase version must be pinned");
  assert.equal(backendPackage.devDependencies.supabase, version);
  assert.match(action, new RegExp(`${version.replaceAll(".", "\\.")}:amd64`));
  assert.match(action, new RegExp(`${version.replaceAll(".", "\\.")}:arm64`));
  assert.match(
    ciGuide,
    new RegExp(`CLI Supabase ${version.replaceAll(".", "\\.")}`),
  );
});

// Never let Git fixtures inherit the invoking checkout or hook context.
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !key.startsWith("GIT_") && !key.startsWith("LEFTHOOK"),
  ),
);
const initRepository = (directory) => {
  const git = (...args) =>
    execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], {
      cwd: directory,
      env,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  git("init", "--initial-branch=main");
  git("config", "user.name", "CI fixture");
  git("config", "user.email", "ci-fixture@example.invalid");
  git("commit", "--allow-empty", "-m", "base");
  return git;
};

const runTestedTreeRecord = ({ mainMoved = false, apiFails = false } = {}) => {
  const directory = mkdtempSync(join(tmpdir(), "ci-tested-tree-"));
  try {
    const git = initRepository(directory);
    const base = git("rev-parse", "HEAD");
    git("checkout", "-b", "fix/fixture");
    git("commit", "--allow-empty", "-m", "candidate");
    const head = git("rev-parse", "HEAD");
    git("checkout", "--detach", base);
    git("merge", "--no-ff", "-m", "tested merge", head);
    const merge = git("rev-parse", "HEAD");
    const tree = git("rev-parse", "HEAD^{tree}");
    git("checkout", "main");
    if (mainMoved) git("commit", "--allow-empty", "-m", "main advanced");
    const currentMain = git("rev-parse", "HEAD");
    git("checkout", "--detach", merge);
    const bin = join(directory, "bin");
    mkdirSync(bin);
    writeFileSync(
      join(bin, "gh"),
      '#!/bin/sh\n[ "$*" = "api repos/fixture/repo/branches/main --jq .commit.sha" ] || exit 90\n[ "$FIXTURE_API_FAILS" = "false" ] || exit 1\nprintf "%s\\n" "$FIXTURE_MAIN_SHA"\n',
      { mode: 0o755 },
    );
    const step = workflow.match(
      /- name: 🧾 Record tested tree[\s\S]*?\n        run: \|\n([\s\S]*?)(?=\n      - name:)/,
    );
    assert.ok(step, "missing real tested-tree record step");
    const result = spawnSync("bash", ["-c", step[1].replace(/^ {10}/gm, "")], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...env,
        PATH: `${bin}:${env.PATH}`,
        GH_TOKEN: "fixture-only",
        GITHUB_REPOSITORY: "fixture/repo",
        GITHUB_SHA: merge,
        BASE_REF: "main",
        // PR metadata can lag the actual merge parent; it is not evidence.
        BASE_SHA: "0".repeat(40),
        HEAD_REF: "fix/fixture",
        HEAD_SHA: head,
        MERGE_SHA: merge,
        PR_NUMBER: "1",
        RUN_ID: "2",
        RUN_ATTEMPT: "1",
        ROUTING: '{"decision":"full"}',
        FIXTURE_MAIN_SHA: currentMain,
        FIXTURE_API_FAILS: String(apiFails),
      },
    });
    let evidence = null;
    try {
      evidence = JSON.parse(readFileSync(join(directory, "ci-evidence.json")));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return { ...result, evidence, base, head, merge, tree };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

test("CI refuses tested-tree proof when main advanced during its gates", () => {
  const result = runTestedTreeRecord({ mainMoved: true });
  assert.notEqual(
    result.status,
    0,
    "stale CI must fail before publishing proof",
  );
  assert.equal(result.evidence, null);
  assert.match(result.stdout, /main advanced/);
});

test("tested-tree proof records the actual merge parent, not stale PR metadata", () => {
  const result = runTestedTreeRecord();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.evidence.base_sha, result.base);
  assert.equal(result.evidence.head_sha, result.head);
  assert.equal(result.evidence.merge_sha, result.merge);
  assert.equal(result.evidence.tree_sha, result.tree);
});

test("CI refuses tested-tree proof when the main lookup fails", () => {
  const result = runTestedTreeRecord({ apiFails: true });
  assert.notEqual(result.status, 0, "API failure must not authorize proof");
  assert.equal(result.evidence, null);
});

test("production starts only from the last published release", () => {
  const start = production.indexOf("          tag=$(gh api");
  const script = production
    .slice(start, production.indexOf("\n          {\n", start))
    .replace(/^ {10}/gm, "");
  const mock = String.raw`
set -euo pipefail
gh() {
  case "$*" in
    *"/releases/latest "*) printf '%s\n' "$LATEST"; [ -n "$LATEST" ] ;;
    *"/branches/production "*) echo "$PRODUCTION" ;;
    *) exit 90 ;;
  esac
}
`;
  const authorize = ({
    latest = "v1.2.3",
    publish = (git) => git("tag", "-a", "v1.2.3", "-m", "v1.2.3", "main~"),
    production = "main~",
  } = {}) => {
    const directory = mkdtempSync(join(tmpdir(), "ci-release-anchor-"));
    try {
      const git = initRepository(directory);
      git("commit", "--allow-empty", "-m", "candidate");
      publish(git);
      const { status } = spawnSync("bash", ["-c", mock + script], {
        cwd: directory,
        env: {
          ...env,
          GITHUB_REPOSITORY: "fixture/repo",
          GITHUB_SHA: git("rev-parse", "main"),
          LATEST: latest,
          PRODUCTION: git("rev-parse", production),
        },
      });
      return status === 0;
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  };

  assert.equal(authorize(), true);
  for (const [name, options] of Object.entries({
    "no published release": { latest: "" },
    "a release that is not a version": { latest: "nightly" },
    "a missing tag": { publish: () => {} },
    "a lightweight tag": { publish: (git) => git("tag", "v1.2.3", "main~") },
    "a tag object written for another version": {
      publish: (git) => {
        git("tag", "-a", "v9.9.9", "-m", "v9.9.9", "main~");
        git("update-ref", "refs/tags/v1.2.3", "refs/tags/v9.9.9");
      },
    },
    "a release outside main": {
      production: "v1.2.3^{commit}",
      publish: (git) => {
        git("switch", "--detach", "main~");
        git("commit", "--allow-empty", "-m", "side");
        git("tag", "-a", "v1.2.3", "-m", "v1.2.3");
      },
    },
    "a production branch on another commit": { production: "main" },
  }))
    assert.equal(authorize(options), false, name);
});

test("production replays the migration contract, then the dry run, then applies", () => {
  const [contract, dryRun, apply] = [
    'check-migration-contract.cjs "$ANCHOR_SHA" "$GITHUB_SHA"',
    "supabase db push --remote --dry-run --include-all\n",
    "supabase db push --remote --include-all --yes\n",
  ].map((command) => production.indexOf(command));
  assert.ok(contract >= 0 && contract < dryRun && dryRun < apply);
  // Late migrations must not replay seeds or roles, nor repair remote history.
  assert.doesNotMatch(
    production,
    /migration repair|db reset|--include-seed|--include-roles|--force/,
  );
  assert.match(production, /refs\/heads\/production.*-F force=false/);
});

test("release lineage uses the shared content-integration check", () => {
  // The workflows enforce candidate == main tip; only the skill's local
  // pre-flight still needs the content-integration script.
  assert.match(
    releaseSkill,
    /node \.github\/scripts\/check-release-lineage\.mjs/,
  );
  assert.match(
    production,
    /branches\/main" --jq \.commit\.sha\)" = "\$GITHUB_SHA"/,
  );
  for (const source of [production, releaseSkill]) {
    assert.doesNotMatch(
      source,
      /behind_by\s*==\s*0|git\s+merge-base\s+--is-ancestor\s+origin\/main\b/,
    );
  }
});

test("the iOS archive uses the imported App Store profiles, never automatic provisioning", () => {
  const archive = iosDistribution.slice(
    iosDistribution.indexOf("Archive signed application"),
    iosDistribution.indexOf("Export signed IPA"),
  );
  assert.match(archive, /CODE_SIGN_STYLE=Manual/);
  assert.match(
    archive,
    /PULPE_APP_PROVISIONING_PROFILE_SPECIFIER="Pulpe App Store CI"/,
  );
  assert.match(
    archive,
    /PULPE_WIDGET_PROVISIONING_PROFILE_SPECIFIER="Pulpe Widget App Store CI"/,
  );
  assert.doesNotMatch(
    archive,
    /CODE_SIGN_STYLE=Automatic|-allowProvisioningUpdates|-authenticationKey/,
  );
});

const runIosUnitStep = (log, { hangs = false } = {}) => {
  const step = workflow.match(
    /- name: 🧪 Run Unit Tests[\s\S]*?\n        run: \|\n([\s\S]*?)(?=\n      - name:)/,
  );
  assert.ok(step, "missing real iOS unit test step");
  const directory = mkdtempSync(join(tmpdir(), "pulpe-ios-units-"));
  // The fake sleep moves bash's own clock ten times faster, so a hang costs no real time.
  const mock = String.raw`
tail() { :; }
xcodebuild() { printf '%s\n' "$LOG"; [ "$HANGS" = "false" ] || exec tail -f /dev/null; }
sleep() { SECONDS=$((SECONDS + 10 * $1)); }
`;
  try {
    const result = spawnSync(
      "bash",
      ["-ec", mock + step[1].replace(/^ {10}/gm, "")],
      {
        cwd: directory,
        encoding: "utf8",
        env: { ...process.env, LOG: log, HANGS: String(hangs) },
      },
    );
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

test("the iOS unit step only accepts a run that reached its last test", () => {
  const unfinished = [
    "✔ Suite AppStateLockReasonTests passed after 0.192 seconds.",
    "◇ Suite AppStateLogoutBiometricTests started.",
    ...Array(500).fill('✔ Test "a test" passed after 0.001 seconds.'),
  ].join("\n");
  const total = (verdict) =>
    `${unfinished}\nTest run with 3238 tests in 362 suites ${verdict} after 176.642 seconds.`;

  for (const hangs of [true, false])
    assert.equal(runIosUnitStep(unfinished, { hangs }).status, 1);
  const failedThenHung = runIosUnitStep(total("failed"), { hangs: true });
  assert.equal(failedThenHung.status, 1);
  assert.match(failedThenHung.stdout, /after the last test/);
  assert.equal(
    runIosUnitStep(`${total("passed")}\n** TEST FAILED **`).status,
    1,
  );

  assert.equal(runIosUnitStep(total("passed"), { hangs: true }).status, 0);
  assert.equal(
    runIosUnitStep(`${total("passed")}\n** TEST SUCCEEDED **`).status,
    0,
  );
});

test("Android E2E verifies Maestro and withholds preview secrets from forks", () => {
  assert.match(
    androidE2eWorkflow,
    /pull_request\.head\.repo\.full_name == github\.repository/,
  );
  assert.match(androidE2eWorkflow, /environment: Preview/);
  assert.match(
    androidE2eWorkflow,
    /a4ccab6b604617e7aef6db4f885666056eabe5cfa32befaa3bc994041b8fcbb5/,
  );

  const download = androidE2eWorkflow.indexOf("curl --fail");
  const verify = androidE2eWorkflow.indexOf("sha256sum --check");
  const extract = androidE2eWorkflow.indexOf("unzip -q");
  assert.ok(download < verify && verify < extract);
});

test("Android E2E never publishes credential-bearing debug artifacts", () => {
  assert.doesNotMatch(
    androidE2eWorkflow,
    /upload-artifact|maestro-artifacts|\.maestro\/tests|adb logcat|screencap/,
  );
  assert.match(
    androidE2eWorkflow,
    /maestro test "android\/maestro\/\$flow\.yaml" --test-output-dir "\$RUNNER_TEMP\/maestro-\$flow" > "\$RUNNER_TEMP\/maestro-\$flow\.log" 2>&1/,
  );
  assert.doesNotMatch(androidE2eWorkflow, /continue-on-error|\|\| true/);
});

test("Android diagnostics identify failed flows without printing their output", () => {
  const lines = androidE2eWorkflow
    .split("          script: >-\n")[1]
    ?.split("\n")
    .filter((line) => line.trim());
  assert.ok(lines?.length);
  assert.ok(
    lines.every((line) => /^ {12}\S/.test(line)),
    "YAML must fold into one shell invocation",
  );
  const script = lines.map((line) => line.trim()).join(" ");
  const flows = [
    ...read("android/maestro/smoke.yaml").matchAll(/runFlow: ([\w-]+)\.yaml/g),
  ].map((match) => match[1]);
  flows.push("vault-resume");
  assert.match(script, new RegExp(`for flow in ${flows.join(" ")}; do`));
  const driverErrors = [
    [
      "MaestroDriverStartupException$AndroidDriverTimeoutException",
      "DRIVER_STARTUP_TIMEOUT",
    ],
    ["StatusRuntimeException: DEADLINE_EXCEEDED", "GRPC_DEADLINE_EXCEEDED"],
    ["StatusRuntimeException: UNAVAILABLE", "GRPC_UNAVAILABLE"],
  ];
  const errors = [
    "private-test-marker",
    {
      message: "Assertion is false: private-test-marker",
      debugMessage: "private-test-marker",
    },
    { message: "Element not found: private-test-marker" },
    { message: "'launchApp' failed: private-test-marker" },
    {
      message:
        "Maestro Android driver did not start up in time on emulator [ private-test-marker",
    },
    { message: 1234 },
    { message: { secret: "private-test-marker" } },
    null,
  ];
  const focusedWindows = [
    [
      "Window{1 u0 Application Not Responding: app.pulpe.android private-test-marker}",
      "ANR_DIALOG",
    ],
    [
      "Window{1 u0 Application Error: app.pulpe.android private-test-marker}",
      "CRASH_DIALOG",
    ],
    [
      "Window{1 u0 app.pulpe.android/app.pulpe.android.MainActivity private-test-marker}",
      "APP_ACTIVITY",
    ],
    ["Window{1 u0 app.pulpe.android private-test-marker}", "APP_DIALOG"],
    ["null", "NONE"],
    ["Window{1 u0 private-test-marker}", "OTHER"],
  ];
  const appExits = [
    ["", "NONE"],
    ["2", "SIGNALED"],
    ["3", "LOW_MEMORY"],
    ["4", "CRASH"],
    ["5", "NATIVE_CRASH"],
    ["6", "ANR"],
    ["10", "USER_REQUESTED"],
    ["13", "OTHER"],
  ];
  const cases = [
    ...["", ...flows].map((failedFlow) => ({ failedFlow, report: true })),
    ...driverErrors.map(([driverError, category]) => ({
      failedFlow: "login-vault",
      report: false,
      driverError,
      category,
    })),
  ].map((testCase, index) => ({
    ...testCase,
    // Cycled so the failing cases, together, reach every category.
    focus: focusedWindows[index % focusedWindows.length],
    appExit: appExits[index % appExits.length],
  }));
  for (const {
    failedFlow,
    report,
    driverError = "",
    category,
    focus,
    appExit,
  } of cases) {
    const directory = mkdtempSync(join(tmpdir(), "pulpe-android-ci-"));
    try {
      const reportDirectory = join(directory, `maestro-${failedFlow}`);
      mkdirSync(reportDirectory);
      if (report) {
        writeFileSync(
          join(reportDirectory, "commands.json"),
          JSON.stringify([
            {},
            ...errors.map((error) => ({
              command: { inputText: "private-test-marker" },
              metadata: { status: "FAILED", error },
            })),
          ]),
        );
      }
      writeFileSync(
        join(reportDirectory, "commands-invalid.json"),
        '{"private-test-marker":{"metadata":{"status":"FAILED"}}}',
      );
      const result = spawnSync(
        "sh",
        [
          "-c",
          `
        adb() {
          case "$*" in
            "shell pidof app.pulpe.android") echo private-test-marker; test "$FAIL_FLOW" != login-vault ;;
            "shell dumpsys activity activities") echo "topResumedActivity=app.pulpe.android/.MainActivity private-test-marker" ;;
            "shell dumpsys window") echo "  mCurrentFocus=$FOCUS" ;;
            "shell dumpsys activity exit-info app.pulpe.android")
              echo "description=private-test-marker"
              test -z "$EXIT_REASON" || echo "    process=app.pulpe.android reason=$EXIT_REASON (private-test-marker) subreason=0 status=0" ;;
          esac
        }
        sleep() { return 0; }
        maestro() {
          echo "$DRIVER_ERROR private-test-marker"
          echo private-test-marker
          echo private-test-marker >&2
          test "$2" != "android/maestro/$FAIL_FLOW.yaml"
        }
        ${script}
      `,
        ],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            RUNNER_TEMP: directory,
            FAIL_FLOW: failedFlow,
            DRIVER_ERROR: driverError,
            FOCUS: focus[0],
            EXIT_REASON: appExit[0],
          },
        },
      );
      assert.equal(result.status, failedFlow ? 1 : 0);
      assert.doesNotMatch(
        result.stdout + result.stderr,
        /private-test-marker|1234/,
      );
      if (failedFlow) {
        assert.match(
          result.stdout,
          new RegExp(`::error::Android flow failed: ${failedFlow}`),
        );
        assert.ok(
          result.stdout.includes(
            `Android app process: ${failedFlow === "login-vault" ? "not detected" : "running"}`,
          ),
        );
        assert.match(result.stdout, /Android app foreground: yes/);
        assert.ok(
          result.stdout.includes(`Android focused window: ${focus[1]}\n`),
        );
        assert.ok(
          result.stdout.includes(`Android last app exit: ${appExit[1]}\n`),
        );
        if (report) {
          assert.match(result.stdout, /Android failed command index: 1/);
          for (const category of [
            "ASSERTION_FAILED",
            "NATIVE_LAUNCH_FAILED",
            "DRIVER_STARTUP_TIMEOUT",
            "UNKNOWN",
          ]) {
            assert.ok(
              result.stdout.includes(`Android failure category: ${category}`),
            );
          }
        } else {
          assert.ok(
            result.stdout.includes(`Android driver category: ${category}`),
          );
        }
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
});

test("Android distribution is dispatched by hand and builds on the runner", () => {
  // Un build cloud EAS consomme le quota mensuel du plan Free, et un
  // déclencheur sur push publierait un AAB à chaque merge. Les pistes
  // production et beta de Play restent vides tant que le test fermé dure.
  const distribution = read(".github/workflows/android-distribute.yml");
  const fastfile = read("android/fastlane/Fastfile");

  assert.match(distribution, /^on:\n  workflow_dispatch:\n/m);
  assert.doesNotMatch(distribution, /^ {2}(push|pull_request|schedule):/m);
  assert.match(
    distribution,
    /eas-cli@\$\{EAS_CLI_VERSION\}" build [^\n]*\n\s+--local /,
  );
  const tracks = [...fastfile.matchAll(/track(?:_promote_to)?: "([^"]+)"/g)];
  assert.ok(tracks.length > 0, "the Fastfile must name its Play tracks");
  for (const [, track] of tracks) {
    assert.ok(["internal", "alpha"].includes(track), `track ${track}`);
  }
});
