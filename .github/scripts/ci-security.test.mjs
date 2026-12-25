import assert from "node:assert/strict";
import {
  readFileSync,
  readdirSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const require = createRequire(import.meta.url);

const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const readOptional = (path) => {
  try {
    return read(path);
  } catch (error) {
    if (error.code === "ENOENT") return "";
    throw error;
  }
};

const action = read(".github/actions/setup-supabase-cli/action.yml");
const startSupabase = read(".github/scripts/start-supabase.sh");
const workflow = read(".github/workflows/ci.yml");
const androidE2eWorkflow = read(".github/workflows/android-e2e.yml");
const stagingProof = read(".github/workflows/staging-proof.yml");
const releasePromotion = read(".github/workflows/release-promotion.yml");
const production = read(".github/workflows/production.yml");
const productionFinalize = readOptional(
  ".github/workflows/production-finalize.yml",
);
const iosDistribution = read(".github/workflows/ios-distribute.yml");
const workflowProof = read(".github/scripts/resolve-workflow-proof.mjs");
const workflowProofTest = read(
  ".github/scripts/resolve-workflow-proof.test.mjs",
);
const appStoreBuildStatus = readOptional(
  ".github/scripts/app-store-build-status.rb",
);
const dockerfile = read("backend-nest/Dockerfile");
const rootPackage = JSON.parse(read("package.json"));
const frontendPackage = JSON.parse(read("frontend/package.json"));
const landingPackage = JSON.parse(read("landing/package.json"));
const backendPackage = JSON.parse(read("backend-nest/package.json"));
const sharedPackage = JSON.parse(read("shared/package.json"));
const androidPackage = JSON.parse(read("android/package.json"));
const androidApp = JSON.parse(read("android/app.json"));
const changesetsConfig = JSON.parse(read(".changeset/config.json"));
const ciGuide = read("docs/CI.md");
const releaseSkill = read(".claude/skills/release/SKILL.md");
const jstsRelease = read(".claude/skills/release/references/jsts-release.md");
const iosRelease = read(".claude/skills/release/references/ios-release.md");
const deploymentGuide = read("docs/DEPLOYMENT.md");
const versioningGuide = read("docs/VERSIONING.md");
const backendEnvironment = read("backend-nest/src/config/environment.ts");
const backendMain = read("backend-nest/src/main.ts");
const backendEnvExample = read("backend-nest/.env.example");
const frontendEslintConfig = require("../../frontend/eslint.config.js");

const assertProductVersionInvariant = ({
  packages,
  appVersion,
  fixedGroup,
}) => {
  const expected = packages[0].version;
  assert.ok(expected, "the root product version must be present");
  for (const packageJson of packages) {
    assert.equal(
      packageJson.version,
      expected,
      `${packageJson.name} version mismatch`,
    );
  }
  assert.equal(appVersion, expected, "android/app.json version mismatch");
  assert.ok(
    fixedGroup.includes("pulpe-android"),
    "pulpe-android must remain in the fixed release group",
  );
};

test("product versions and the Android release contract stay in lockstep", () => {
  const packages = [
    rootPackage,
    frontendPackage,
    landingPackage,
    backendPackage,
    sharedPackage,
    androidPackage,
  ];
  const fixedGroup = changesetsConfig.fixed.flat();

  assertProductVersionInvariant({
    packages,
    appVersion: androidApp.expo.version,
    fixedGroup,
  });
  assert.deepEqual(changesetsConfig.privatePackages, {
    version: true,
    tag: false,
  });

  assert.throws(() =>
    assertProductVersionInvariant({
      packages: [
        ...packages.slice(0, -1),
        { name: "pulpe-android", version: "0.0.0" },
      ],
      appVersion: androidApp.expo.version,
      fixedGroup,
    }),
  );
  assert.throws(() =>
    assertProductVersionInvariant({
      packages,
      appVersion: androidApp.expo.version,
      fixedGroup: fixedGroup.filter((name) => name !== "pulpe-android"),
    }),
  );

  assert.match(releaseSkill, /android\/\*\*/);
  assert.match(
    releaseSkill,
    /git log \$BASE_REF\.\.HEAD --oneline -- android\//,
  );
  assert.match(
    releaseSkill,
    /android\/package\.json android\/app\.json android\/CHANGELOG\.md/,
  );
  assert.match(jstsRelease, /android\/app\.json/);
});

test("release instructions use only the Railway-owned production path", () => {
  assert.match(releaseSkill, /production-finalize\.yml/);
  assert.doesNotMatch(releaseSkill, /RAILWAY_PREVIEW_TOKEN/);
  assert.doesNotMatch(
    jstsRelease,
    /skip deploy: false|environment: preview, then production/,
  );
  assert.doesNotMatch(
    versioningGuide,
    /railway variables --set "LATEST_WEB_VERSION/,
  );
  for (const artifactVersionSurface of [
    production,
    releaseSkill,
    jstsRelease,
    deploymentGuide,
    versioningGuide,
    backendEnvironment,
    backendMain,
    backendEnvExample,
  ]) {
    assert.doesNotMatch(artifactVersionSurface, /LATEST_WEB_VERSION/);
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

test("Supabase type generation pulls postgres-meta inside the retry boundary", () => {
  // Every stack image resolves from the GHCR mirror, never Public ECR.
  assert.match(
    action,
    /echo "SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr\.io" >> "\$GITHUB_ENV"/,
  );
  assert.doesNotMatch(action, /public\.ecr\.aws/);

  // postgres-meta stays inside the start retry loop (3 attempts, clean stop
  // between attempts); no second retry wraps the generation itself. The only
  // sanctioned way to drop it is the explicit skip flag, wired to the
  // DB-contract detection in the workflow.
  assert.doesNotMatch(
    startSupabase,
    /^EXCLUDE=.*postgres-meta/m,
    "postgres-meta must start inside the rate-limit retry loop",
  );
  assert.match(startSupabase, /SUPABASE_SKIP_PG_META:-0/);
  assert.match(startSupabase, /SUPABASE_START_ATTEMPTS:-3/);
  assert.match(startSupabase, /supabase stop --no-backup/);

  // Types are generated into RUNNER_TEMP, refused when empty, compared to the
  // tracked file — never written over it, and never shipped via artifact.
  assert.match(workflow, /generated="\$RUNNER_TEMP\/database\.types\.ts"/);
  assert.match(workflow, /trap 'rm -f "\$generated"' EXIT/);
  assert.match(workflow, /supabase gen types typescript > "\$generated"/);
  assert.doesNotMatch(workflow, /> src\/types\/database\.types\.ts/);
  assert.match(workflow, /\[ ! -s "\$generated" \]/);
  assert.match(
    workflow,
    /diff -u src\/types\/database\.types\.ts "\$generated"/,
  );
  assert.doesNotMatch(
    workflow,
    /supabase-state/,
    "no artifact may ship Supabase state between runners",
  );
});

test("one DB runner starts one stack for SQL, types, and backend integration", () => {
  const backendDb = workflow.slice(
    workflow.indexOf("\n  backend-db:"),
    workflow.indexOf("\n  workspace:"),
  );

  // One stack, one CLI install, no artifact plumbing, parallel to workspace.
  assert.equal([...workflow.matchAll(/start-supabase\.sh/g)].length, 1);
  assert.equal(
    [...workflow.matchAll(/uses: \.\/\.github\/actions\/setup-supabase-cli/g)]
      .length,
    1,
  );
  assert.ok(backendDb.length > 0, "the backend-db job must exist");
  assert.match(
    backendDb,
    /needs: \[classify\]\n\s+if: needs\.classify\.outputs\.backend_db == 'true'/,
  );
  assert.doesNotMatch(backendDb, /download-artifact|upload-artifact/);

  // postgres-meta starts only when the PR touches the DB contract, and the
  // detection fails closed to verifying the types.
  assert.match(
    backendDb,
    /SUPABASE_SKIP_PG_META: \$\{\{ steps\.db\.outputs\.contract == 'true' && '0' \|\| '1' \}\}/,
  );
  assert.match(backendDb, /contract=true\n/);
  assert.match(backendDb, /backend-nest\/supabase\/migrations/);
  assert.match(backendDb, /backend-nest\/supabase\/config\.toml/);
  assert.match(backendDb, /backend-nest\/src\/types\/database\.types\.ts/);
  assert.match(
    backendDb,
    /Verify TypeScript Types\n\s+if: steps\.db\.outputs\.contract == 'true'/,
  );

  // Order on the shared stack: SQL suites, then types, then integration —
  // with diagnostics and cleanup surviving a red step.
  const sql = backendDb.indexOf("SQL Integration Tests");
  const types = backendDb.indexOf("Verify TypeScript Types");
  const integration = backendDb.indexOf("Run backend integration tests");
  assert.ok(sql >= 0 && sql < types && types < integration);
  assert.match(backendDb, /ON_ERROR_STOP=1/);
  assert.match(backendDb, /bun test \.integration\.spec \.e2e\.spec/);
  assert.match(backendDb, /if: failure\(\)/);
  assert.match(
    backendDb,
    /if: always\(\) && steps\.start-supabase\.outcome == 'success'/,
  );
});

test("the main CI token is read-only and E2E diagnostics stay native", () => {
  const workflowPermissions = workflow.match(
    /^permissions:\n((?:[ ]{2}.+\n)+)/m,
  )?.[1];
  assert.equal(
    workflowPermissions,
    "  contents: read\n",
    "ci.yml must grant only contents: read at the workflow level",
  );
  assert.doesNotMatch(workflow, /checks:\s*write/);
  assert.doesNotMatch(workflow, /pull-requests:\s*write/);
  assert.doesNotMatch(workflow, /permissions:\s*(?:write-all|read-all)/);
  assert.doesNotMatch(workflow, /publish-unit-test-result-action/);

  const playwrightConfig = read("frontend/playwright.config.ts");
  assert.match(playwrightConfig, /\['blob'\]/);
  assert.match(playwrightConfig, /\['github'\]/);
  assert.match(
    playwrightConfig,
    /\['junit', \{ outputFile: 'test-results\/junit\.xml' \}\]/,
  );
  assert.match(
    workflow,
    /Upload E2E artifacts\n\s+if: always\(\)[\s\S]{0,400}playwright-report\/[\s\S]{0,80}test-results\//,
    "E2E diagnostics must stay uploaded even when the tests fail",
  );
});

test("E2E runs both mocked projects explicitly in one runner", () => {
  const e2e = workflow.slice(
    workflow.indexOf("\n  test-e2e:"),
    workflow.indexOf("\n  actionlint:"),
  );
  assert.doesNotMatch(e2e, /strategy:|matrix:/);
  assert.match(
    e2e,
    /pnpm test:e2e --project="Critical User Journeys \(Mocked\)" --project="Feature Tests \(Mocked\)"/,
  );
  assert.doesNotMatch(e2e, /Chromium - Smoke/);
  assert.equal([...e2e.matchAll(/uses: actions\/checkout@/g)].length, 1);
  assert.equal([...e2e.matchAll(/pnpm install --frozen-lockfile/g)].length, 1);
  assert.equal([...e2e.matchAll(/playwright install chromium/g)].length, 1);
  assert.match(e2e, /name: playwright-report\n/);
});

test("CI is PR-only and production owns migration credentials", () => {
  // `main` is the trunk: feature PRs and the single preparation PR alike.
  assert.match(workflow, /pull_request:\n\s+branches: \[main\]/);
  assert.doesNotMatch(workflow, /^\s{2}push:/m);
  assert.doesNotMatch(workflow, /secrets\.|supabase db push/);
  assert.match(production, /environment: production/);
  const dryRun = production.indexOf(
    "run: supabase db push --remote --dry-run --include-all\n",
  );
  const apply = production.indexOf(
    "          supabase db push --remote --include-all --yes\n",
  );
  assert.notEqual(dryRun, -1);
  assert.notEqual(apply, -1);
  assert.ok(
    dryRun < apply,
    "the production dry-run must precede migration apply",
  );
  assert.doesNotMatch(
    production,
    /supabase (?:migration repair|db reset)|--include-seed|--include-roles/,
    "late migrations must not replay seeds, roles or repair remote history",
  );
});

test("the migration contract is required and replayed before production apply", () => {
  assert.match(
    workflow,
    /\n  migration-contract:[\s\S]*migration-contract\.test\.cjs[\s\S]*github\.event\.pull_request\.base\.sha[\s\S]*github\.event\.pull_request\.head\.sha[\s\S]*check-migration-contract\.cjs[\s\S]*\n  ci-success:[\s\S]*RESULT_MIGRATION: \$\{\{ needs\.migration-contract\.result \}\}[\s\S]*require "Migration Contract" "\$RESULT_MIGRATION"/,
  );
  const replay = production.indexOf("Verify migration contract");
  const dryRun = production.indexOf(
    "run: supabase db push --remote --dry-run --include-all\n",
  );
  assert.ok(replay >= 0 && replay < dryRun);
  assert.match(
    production.slice(replay, dryRun),
    /check-migration-contract\.cjs "\$ANCHOR_SHA" "\$GITHUB_SHA"/,
  );
});

test("successful PRs to main emit one immutable tested-tree proof", () => {
  const successStart = workflow.indexOf("\n  ci-success:");
  const success = workflow.slice(successStart);

  assert.match(success, /permissions:\n\s+contents: read/);
  assert.match(success, /HEAD_REF:.*github\.head_ref/);
  assert.match(success, /git rev-parse "\$\{HEAD_SHA\}\^".*BASE_SHA/s);
  assert.match(success, /tree_sha.*git rev-parse/s);
  assert.match(success, /"run_attempt": int\(os\.environ\["RUN_ATTEMPT"\]\)/);
  assert.match(
    success,
    /name: ci-evidence-pr-.*-run-.*-attempt-.*\n\s+path: ci-evidence\.json\n\s+retention-days: 14/,
  );
  assert.doesNotMatch(success, /secrets\./);
  assert.ok(
    success.indexOf("✅ Check all jobs") <
      success.indexOf("📤 Upload tested-tree evidence"),
    "the proof must be emitted only after the complete matrix gate",
  );
});

const runTestedTreeRecord = ({ mainMoved = false, apiFails = false } = {}) => {
  const directory = mkdtempSync(join(tmpdir(), "ci-tested-tree-"));
  // Never let Git fixtures inherit the invoking checkout or hook context.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith("GIT_") && !key.startsWith("LEFTHOOK"),
    ),
  );
  const git = (...args) => {
    const result = spawnSync(
      "git",
      ["-c", "core.hooksPath=/dev/null", ...args],
      {
        cwd: directory,
        env,
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    git("init", "--initial-branch=main");
    git("config", "user.name", "CI fixture");
    git("config", "user.email", "ci-fixture@example.invalid");
    git("commit", "--allow-empty", "-m", "base");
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

test("the shadow staging proof fails closed on identity or deployment drift", () => {
  assert.match(stagingProof, /on:\n  push:\n    branches: \[main\]/);
  assert.doesNotMatch(stagingProof, /deployment_status/);
  assert.doesNotMatch(
    stagingProof,
    /pull_request_target|secrets\.|:\s*write\b/,
  );
  assert.match(stagingProof, /actions: read/);
  assert.match(stagingProof, /deployments: read/);
  assert.match(stagingProof, /pull-requests: read/);
  assert.match(stagingProof, /statuses: read/);
  assert.match(stagingProof, /timeout-minutes: 55/);
  assert.match(stagingProof, /for iteration in \{1\.\.180\}/);
  assert.match(stagingProof, /actions\/runs\/\$ci_run_id/);
  assert.match(stagingProof, /queued\|in_progress/);
  assert.match(
    stagingProof,
    /canonical CI run did not complete within 30 minutes/,
  );
  assert.match(stagingProof, /unknown canonical CI status/);
  assert.match(stagingProof, /canonical CI run failed/);
  assert.match(stagingProof, /if \[ "\$conclusion" != success \]/);
  assert.match(stagingProof, /\.run_attempt \| select\(type == "number"\)/);
  assert.match(stagingProof, /for _ in \{1\.\.120\}/);
  assert.match(stagingProof, /output=\$\(gh api [^\n]+\/statuses[^\n]+ 2>&1\)/);
  assert.match(stagingProof, /elif \[\[ "\$output" == \*"HTTP 404"\* \]\]/);
  assert.match(stagingProof, /HTTP 404[\s\S]*return 0[\s\S]*return 1/);
  assert.match(stagingProof, /\.tree_sha == \$tree_sha/);
  assert.match(stagingProof, /Preview – pulpe-frontend/);
  assert.match(stagingProof, /Preview – pulpe-landing/);
  assert.match(stagingProof, /pulpe-backend \/ preview/);
  assert.match(stagingProof, /vercel\[bot\]/);
  assert.match(stagingProof, /railway-app\[bot\]/);
  assert.match(stagingProof, /main moved from/);
  assert.match(stagingProof, /git rev-parse "\$\{GITHUB_SHA\}\^1"/);
  assert.match(stagingProof, /backend-preview-34f4\.up\.railway\.app\/health/);
  assert.match(
    stagingProof,
    /name: staging-proof-\$\{\{ github\.sha \}\}-run-\$\{\{ github\.run_id \}\}-attempt-\$\{\{ github\.run_attempt \}\}/,
  );
  assert.ok(
    stagingProof.indexOf("canonical CI run failed") <
      stagingProof.indexOf("📥 Download tested-tree evidence"),
    "canonical CI success must be checked before evidence download",
  );
  assert.ok(
    stagingProof.indexOf("branches/main") <
      stagingProof.indexOf(
        "canonical CI run did not complete within 30 minutes",
      ),
    "main must remain fixed while canonical CI is pending",
  );

  for (const actionUse of stagingProof.matchAll(/^\s*uses:\s*([^\s#]+)/gm)) {
    assert.match(
      actionUse[1],
      /^(?:.*@[0-9a-f]{40}|\.\/\.github\/workflows\/production\.yml)$/,
      `workflow action is not pinned: ${actionUse[1]}`,
    );
  }
});

const runStagingWait = (scenario) => {
  const directory = mkdtempSync(join(tmpdir(), "ci-staging-wait-"));
  const step = stagingProof
    .split("      - name: 🚦 Wait for exact staging deployments\n")[1]
    .split("\n      - name:")[0]
    .split("        run: |\n")[1]
    .replace(/^ {10}/gm, "");
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  const git = (...args) => {
    const result = spawnSync(
      "git",
      ["-c", "core.hooksPath=/dev/null", ...args],
      {
        cwd: directory,
        env,
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    git("init", "--initial-branch=main");
    git("config", "user.name", "CI fixture");
    git("config", "user.email", "ci-fixture@example.invalid");
    mkdirSync(join(directory, "landing"));
    writeFileSync(
      join(directory, "landing/vercel.json"),
      read("landing/vercel.json"),
    );
    git("add", ".");
    git("commit", "-m", "Previous staging build");
    const previous = git("rev-parse", "HEAD");
    if (scenario === "changed") {
      writeFileSync(join(directory, "landing/change"), "updated");
      git("add", ".");
    }
    git("commit", "--allow-empty", "-m", "Staging candidate");
    const candidate = git("rev-parse", "HEAD");
    const output = join(directory, "output");
    writeFileSync(output, "");
    const mock = String.raw`
gh() {
  case "$*" in
    *"/branches/main "*) printf "%s\n" "$GITHUB_SHA" ;;
    *"/deployments "*"environment=Preview – pulpe-frontend"*)
      printf '[{"id":11,"sha":"%s","creator":{"login":"vercel[bot]"}}]\n' "$GITHUB_SHA" ;;
    *"/deployments "*"environment=Preview – pulpe-landing"*)
      if [[ "$*" == *"sha=$PREVIOUS "* ]]; then
        printf '[{"id":22,"sha":"%s","creator":{"login":"vercel[bot]"}}]\n' "$PREVIOUS"
      else
        echo "[]"
      fi ;;
    *"/deployments "*"environment=pulpe-backend / preview"*)
      printf '[{"id":33,"sha":"%s","creator":{"login":"railway-app[bot]"}}]\n' "$GITHUB_SHA" ;;
    *"/commits/"*"/statuses?"*)
      echo '[{"id":1,"context":"Vercel – pulpe-landing","state":"success","description":"Canceled by Ignored Build Step","creator":{"login":"vercel[bot]"}}]' ;;
    *"/deployments/11/statuses "*|*"/deployments/22/statuses "*)
      printf '[{"id":1,"state":"success","creator":{"login":"vercel[bot]"},"environment_url":"https://preview.example"}]' | jq -r "$4" ;;
    *"/deployments/33/statuses "*)
      local state=success
      case "$SCENARIO" in
        provider-failure) state=failure ;;
        timeout) state=in_progress ;;
      esac
      printf '[{"id":1,"state":"%s","creator":{"login":"railway-app[bot]"}}]' "$state" | jq -r "$4" ;;
    *) echo "Unexpected gh call: $*" >&2; return 19 ;;
  esac
}
sleep() { :; }
`;
    const result = spawnSync("bash", ["-c", mock + step], {
      cwd: directory,
      encoding: "utf8",
      env: {
        ...env,
        GITHUB_API_URL: "https://api.github.com",
        GITHUB_REPOSITORY: "fixture/pulpe",
        GITHUB_SHA: candidate,
        GITHUB_OUTPUT: output,
        PREVIOUS: previous,
        SCENARIO: scenario,
      },
    });
    assert.ifError(result.error);
    return {
      ...result,
      candidate,
      previous,
      output: readFileSync(output, "utf8"),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

test("staging reuses a deliberately skipped landing build only if unchanged", () => {
  const result = runStagingWait("skip");
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.output.includes(`frontend_build_sha=${result.candidate}\n`));
  assert.ok(result.output.includes(`landing_build_sha=${result.previous}\n`));
  assert.match(result.output, /^railway_id=33$/m);
  assert.doesNotMatch(result.stderr, /Last observed staging states/);

  const changed = runStagingWait("changed");
  assert.notEqual(changed.status, 0);
  assert.match(changed.stderr, /Last observed staging states/);
  assert.match(
    changed.stdout,
    /pulpe-landing changed since its last successful main build/,
  );
  assert.equal(changed.output, "");
});

test("staging names the blocking provider when a deployment fails or times out", () => {
  for (const [scenario, state, reason] of [
    ["provider-failure", "failure", /provider deployment failed/],
    ["timeout", "in_progress", /Timed out waiting for staging deployments/],
  ]) {
    const result = runStagingWait(scenario);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout, reason);
    assert.match(
      result.stderr,
      /Vercel frontend: state=success .* deployment=11/,
    );
    assert.match(
      result.stderr,
      /Vercel landing: state=skipped .* deployment=none/,
    );
    assert.ok(
      result.stderr.includes(
        `Railway backend: state=${state} sha=${result.candidate} deployment=33 https://api.github.com/repos/fixture/pulpe/deployments/33/statuses`,
      ),
    );
    assert.equal(result.output, "");
  }
});

test("the proof resolver's own suite runs in the automation gate", () => {
  // Every release proof — staging, production authorization, iOS
  // distribution — flows through resolve-workflow-proof.mjs. Its suite was
  // never wired into a script, so it never ran in CI.
  assert.equal(
    rootPackage.scripts["test:workflow-proof"],
    "node --test .github/scripts/resolve-workflow-proof.test.mjs",
  );
  assert.match(
    rootPackage.scripts["quality:automation"],
    /test:workflow-proof/,
  );

  // A run of another intention must be skipped, not fatal: `plan` and
  // `publish` share release-promotion.yml, and a successful `plan` carries
  // none of `publish`'s jobs.
  assert.match(workflowProof, /\n {6}if \(jobs\.length === 0\) continue;\n/);
  assert.match(
    workflowProofTest,
    /ignores a newer successful run of another intention/,
  );
  assert.match(
    workflowProofTest,
    /still fails closed when the named job exists but did not succeed/,
  );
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
  for (const source of [releasePromotion, production, releaseSkill]) {
    assert.doesNotMatch(
      source,
      /behind_by\s*==\s*0|git\s+merge-base\s+--is-ancestor\s+origin\/main\b/,
    );
  }
});

const jobBody = (source, name) => {
  const body = source.match(
    new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [\\w-]+:|$(?![\\s\\S]))`, "m"),
  )?.[1];
  assert.ok(body, `missing job: ${name}`);
  return body;
};
const assertOrdered = (source, ...markers) => {
  let previous = -1;
  for (const marker of markers) {
    const index = source.indexOf(marker);
    assert.notEqual(index, -1, `missing marker: ${marker}`);
    assert.ok(index > previous, `out-of-order marker: ${marker}`);
    previous = index;
  }
};

test("release contract helpers reject missing jobs and ordering markers", () => {
  assert.throws(() => jobBody("", "plan"), /missing job/);
  assert.throws(
    () => assertOrdered("second", "first", "second"),
    /missing marker/,
  );
  assert.throws(
    () => assertOrdered("first", "first", "second"),
    /missing marker/,
  );
  assert.throws(
    () => assertOrdered("second first", "first", "second"),
    /out-of-order/,
  );
});

test("release planning remains a read-only diagnostic", () => {
  assert.match(releasePromotion, /^on:\n  workflow_dispatch:/m);
  assert.deepEqual(
    [...releasePromotion.matchAll(/^  (\w+):/gm)]
      .map((m) => m[1])
      .filter((name) =>
        [
          "push",
          "pull_request",
          "workflow_call",
          "workflow_run",
          "workflow_dispatch",
        ].includes(name),
      ),
    ["workflow_dispatch"],
  );
  assert.match(
    releasePromotion,
    /^permissions:\n  actions: read\n  contents: read\n  deployments: read\n  pull-requests: read\n/m,
  );
  assert.match(releasePromotion, /options:\n\s+- plan\n\s+default: plan/);
  assert.doesNotMatch(
    releasePromotion,
    /secrets\.|environment:|:\s*write\b|write-all|create-github-app-token/,
  );
  const plan = jobBody(releasePromotion, "plan");
  assert.match(plan, /GH_TOKEN: \$\{\{ github.token \}\}/);
  assert.match(plan, /ref: \$\{\{ github.event.repository.default_branch \}\}/);
  assert.match(plan, /persist-credentials: false/);
  assert.doesNotMatch(
    plan,
    /gh api[^\n]*(?:-X|--method)\s+(?:POST|PUT|PATCH|DELETE)|git push|gh workflow run/,
  );
});

test("production authorization invokes the approved manifest validator", () => {
  const authorize = jobBody(production, "authorize");
  assert.match(
    authorize,
    /node \.github\/scripts\/release-approval\.mjs "\$RUNNER_TEMP\/preparation-full\.json" \.release\/manifest\.json "\$GITHUB_REPOSITORY"/,
  );
  assert.doesNotMatch(authorize, /secrets\.|environment:/);
  assert.match(authorize, /GH_TOKEN: \$\{\{ github.token \}\}/);
});

test("the finalizer verifies exact providers before publication and iOS", () => {
  assert.match(productionFinalize, /^on:\n  workflow_call:/m);
  assert.doesNotMatch(
    productionFinalize,
    /^  (?:workflow_dispatch|workflow_run|push|pull_request|deployment_status):/m,
  );
  const verify = jobBody(productionFinalize, "verify");
  const publish = jobBody(productionFinalize, "publish");
  const ios = jobBody(productionFinalize, "ios");
  assert.match(publish, /needs: verify\n/);
  assert.match(ios, /needs: \[verify, publish\]/);
  assert.match(ios, /uses: \.\/\.github\/workflows\/ios-distribute.yml/);
  assert.match(ios, /channel: release/);
  for (const marker of [
    "Production – pulpe-frontend",
    "Production – pulpe-landing",
    ".sha == $sha and .ref == $sha",
    '.creator.login == "vercel[bot]"',
    'test "$frontend_state $landing_state" = "success success"',
    "https://app.pulpe.app/",
    "https://pulpe.app/",
  ])
    assert.ok(verify.includes(marker), `missing Vercel proof: ${marker}`);
  assert.doesNotMatch(verify, /secrets\.|environment:/);
  for (const marker of [
    'railway deployment list --project "$RAILWAY_PROJECT" --environment production --service "$RAILWAY_SERVICE"',
    '.[0].status == "SUCCESS" and .[0].meta.commitHash == $sha and .[0].meta.branch == "production"',
    '.status == "healthy"',
    ".data.web.latestVersion == $version",
  ])
    assert.ok(publish.includes(marker), `missing Railway proof: ${marker}`);
  assertOrdered(
    publish,
    "sha256sum --check",
    "tar --extract",
    "Verify active Railway production deployment",
    "Verify public backend after exact Railway deployment",
    "Create short-lived GitHub App token",
    "Publish exact tag and GitHub Release idempotently",
    "Read back published tag and exact notes",
  );
});

test("production retains essential mutation and credential boundaries", () => {
  assert.doesNotMatch(production, /:\s*write\b|--force/);
  const authorize = jobBody(production, "authorize");
  assert.doesNotMatch(authorize, /secrets\.|environment:/);
  for (const name of ["migrate", "advance"]) {
    const job = jobBody(production, name);
    assert.match(job, /environment: production/);
    assert.match(job, /branches\/main.*--jq \.commit\.sha.*GITHUB_SHA/);
  }
  assert.match(production, /needs: \[authorize, migrate\]/);
  assert.match(
    production,
    /needs\.migrate\.result == 'success' \|\| needs\.migrate\.result == 'skipped'/,
  );
  assert.match(production, /refs\/heads\/production.*-F force=false/);
  assertOrdered(
    productionFinalize,
    "Verify active Railway production deployment",
    "Create short-lived GitHub App token",
  );
  for (const source of [production, productionFinalize, iosDistribution]) {
    for (const match of source.matchAll(/^\s*uses:\s*([^\s#]+)/gm))
      assert.match(
        match[1],
        /^(?:\.\/\.github\/(?:workflows|actions)\/[^\s]+|[^\s]+@[0-9a-f]{40})$/,
      );
  }
  const headers = iosDistribution
    .split("\n")
    .filter((line) => line.includes("Authorization: Bearer"));
  assert.equal(headers.length, 2);
  for (const header of headers)
    assert.ok(header.includes("${POSTHOG_PERSONAL_API_KEY}"));
});

test("iOS distribution serializes allocation and upload across channels", () => {
  const concurrency = iosDistribution.slice(
    iosDistribution.indexOf("\nconcurrency:"),
    iosDistribution.indexOf("\npermissions:"),
  );
  assert.match(concurrency, /group: ios-distribution\n/);
  assert.doesNotMatch(concurrency, /inputs\.channel/);
  assert.match(concurrency, /cancel-in-progress: false/);
});

test("iOS archive uses the imported App Store profiles without automatic provisioning", () => {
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
    /CODE_SIGN_STYLE=Automatic|-allowProvisioningUpdates|-authenticationKey(?:Path|ID|IssuerID)/,
  );
  const signing = iosDistribution.slice(
    iosDistribution.indexOf("Configure manual App Store signing"),
    iosDistribution.indexOf("Generate Xcode project"),
  );
  assert.match(signing, /PULPE_APP_PROVISIONING_PROFILE_SPECIFIER/);
  assert.match(signing, /PULPE_WIDGET_PROVISIONING_PROFILE_SPECIFIER/);
  assert.match(signing, /PROVISIONING_PROFILE_SPECIFIER/);
  assert.ok(
    iosDistribution.indexOf("Configure manual App Store signing") <
      iosDistribution.indexOf("Generate Xcode project"),
  );
});

test("iOS distribution resumes the exact App Store build idempotently", () => {
  assert.match(appStoreBuildStatus, /appstoreconnect-v1/);
  assert.match(iosDistribution, /git merge-base --is-ancestor "\$SOURCE_SHA"/);
  assert.doesNotMatch(iosDistribution, /remote_sha.*!=.*SOURCE_SHA/s);
  const query = iosDistribution.indexOf("Query exact App Store build");
  const versionPreflight = iosDistribution.indexOf(
    "Verify marketing version accepts new builds",
  );
  const buildNumberPreflight = iosDistribution.indexOf(
    "Verify next build number for marketing version",
  );
  const provenance = iosDistribution.indexOf(
    "Verify existing App Store build provenance",
  );
  const archive = iosDistribution.indexOf("Archive signed application");
  const verifyIpa = iosDistribution.indexOf(
    "Verify exported application identity",
  );
  const createIntent = iosDistribution.indexOf(
    "Create iOS distribution intent",
  );
  const uploadIntent = iosDistribution.indexOf(
    "Upload iOS distribution intent",
  );
  const upload = iosDistribution.indexOf("Upload to App Store Connect");
  const proof = iosDistribution.indexOf("Create iOS distribution proof");
  assert.ok(query >= 0 && query < archive);
  assert.ok(query < versionPreflight && versionPreflight < archive);
  assert.ok(
    versionPreflight < buildNumberPreflight && buildNumberPreflight < archive,
  );
  assert.ok(buildNumberPreflight < provenance && provenance < archive);
  assert.ok(
    verifyIpa < createIntent &&
      createIntent < uploadIntent &&
      uploadIntent < upload &&
      upload < proof,
  );
  assert.match(
    iosDistribution,
    /Verify marketing version accepts new builds[\s\S]*if: steps\.asc\.outputs\.state == 'not_found'[\s\S]*--marketing-version-status/,
  );
  assert.match(iosDistribution, /ASC_INITIAL_STATE.*not_found/);
  assert.match(
    iosDistribution,
    /Verify next build number for marketing version[\s\S]*if: steps\.asc\.outputs\.state == 'not_found'[\s\S]*--next-build-number[\s\S]*BUILD_NUMBER/,
  );
  assert.match(
    iosDistribution,
    /Verify existing App Store build provenance[\s\S]*if: steps\.asc\.outputs\.state != 'not_found'[\s\S]*resolve-ios-distribution-intent\.mjs/,
  );
  assert.match(
    iosDistribution,
    /Upload iOS distribution intent[\s\S]*if: steps\.asc\.outputs\.state == 'not_found'[\s\S]*ios-distribution-intent-/,
  );
  assert.match(iosDistribution, /Poll App Store build processing/);
  assert.match(iosDistribution, /ios-distribution-proof-/);
  for (const field of ["marketing_version", "build_number", "source_sha"])
    assert.match(iosDistribution, new RegExp(`"${field}"`));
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

test("one macOS CI job proves units and the targeted iOS smoke", () => {
  const iosJob = workflow.slice(
    workflow.indexOf("\n  test-ios:"),
    workflow.indexOf("\n  ci-success:"),
  );
  assert.match(iosJob, /-scheme PulpeLocal/);
  assert.match(iosJob, /-scheme PulpeUITests/);
  assert.match(
    iosJob,
    /-only-testing:PulpeUITests\/BudgetOpensFromListUITests/,
  );
  assert.match(
    iosJob,
    /-only-testing:PulpeUITests\/ReconcileResumeAfterLockUITests/,
  );
  assert.match(iosJob, /Executed 2 tests/);
  assert.doesNotMatch(iosJob, /-scheme PulpeTests|xcodebuild build/);
  assert.equal(
    [...iosJob.matchAll(/xcodebuild test/g)].length,
    2,
    "units and smoke must remain separate, explicit xcodebuild invocations",
  );
  assert.equal([...iosJob.matchAll(/uses: actions\/checkout@/g)].length, 1);
  assert.equal(
    [...iosJob.matchAll(/uses: maxim-lobanov\/setup-xcode@/g)].length,
    1,
  );
  assert.equal([...iosJob.matchAll(/uses: actions\/cache@/g)].length, 1);
  assert.equal(
    [...iosJob.matchAll(/name: 🔨 Generate Xcode project/g)].length,
    1,
  );
  assert.ok(
    iosJob.indexOf("🧪 Run Unit Tests") <
      iosJob.indexOf("🧪 Run the smoke test") &&
      iosJob.indexOf("🧪 Run the smoke test") <
        iosJob.indexOf("🧹 Cleanup Simulator"),
  );
  assert.doesNotMatch(workflow, /\n  smoke-ios:/);

  const success = workflow.slice(workflow.indexOf("\n  ci-success:"));
  const successNeeds = success.slice(0, success.indexOf("\n    steps:"));
  assert.equal([...successNeeds.matchAll(/\btest-ios\b/g)].length, 1);
  assert.doesNotMatch(success, /smoke-ios|RESULT_SMOKE_IOS|iOS Smoke/);

  // The distributor is the only other workflow allowed to run xcodebuild.
  const workflowsDir = new URL("../workflows/", import.meta.url);
  const buildWorkflows = readdirSync(workflowsDir).filter((file) =>
    read(`.github/workflows/${file}`).includes("xcodebuild"),
  );
  assert.deepEqual(buildWorkflows.sort(), ["ci.yml", "ios-distribute.yml"]);

  // The classifier keeps routing iOS: dedicated surfaces run the unit, and
  // shared or mirrored-formula changes force the full run.
  const classifier = read(".github/scripts/classify-ci-changes.mjs");
  assert.match(classifier, /kind: "ios"/);
  assert.ok(
    classifier.includes('path.startsWith("ios/Pulpe/Domain/Formulas/")'),
  );
  assert.ok(classifier.includes('path.startsWith("shared/")'));

  // The PostHog release follows the valid Apple proof but precedes the
  // submission, so a failed submit finished by hand still gets its release.
  const posthog = iosDistribution.indexOf("Create PostHog release");
  assert.ok(
    iosDistribution.indexOf("Upload iOS distribution proof") < posthog &&
      posthog <
        iosDistribution.indexOf("Submit approved App Store version once"),
  );
  assert.doesNotMatch(iosDistribution, /Create PostHog annotation/);
  assert.match(iosDistribution, /readback/);
});

test("Expo patch alignment stays out of the PR gate", () => {
  // `expo install --check` reads the live registry: in the PR gate, every Expo
  // patch release would fail unrelated PRs. A scheduled job fixes it instead.
  assert.doesNotMatch(rootPackage.scripts["deps:check"], /expo/);
  const expoDrift = read(".github/workflows/expo-drift.yml");
  assert.match(expoDrift, /pnpm --dir android exec expo install --fix\n/);
  assert.match(expoDrift, /gh pr merge "\$BRANCH" .* --auto --squash\n/);
  assert.match(expoDrift, /app-id: \$\{\{ secrets\.PULPE_RELEASE_APP_ID \}\}/);
});

test("Node runtimes include the October 2026 security fixes", () => {
  const version = read(".nvmrc").trim();
  assert.equal(version, "24.22.1");
  for (const path of [
    ".github/workflows/ci.yml",
    ".github/workflows/android-e2e.yml",
    ".github/workflows/expo-drift.yml",
  ]) {
    assert.ok(read(path).includes(`NODE_VERSION: "${version}"`), path);
  }
  const images = [...dockerfile.matchAll(/^FROM (node:\S+) AS /gm)];
  assert.equal(images.length, 2);
  assert.ok(images[0][1].startsWith(`node:${version}-slim@sha256:`));
  assert.equal(images[0][1], images[1][1]);
});

test("the backend image does not install Bun", () => {
  assert.doesNotMatch(dockerfile, /bun\.sh\/install|\/root\/\.bun/);
});

test("schema consumers use the same Zod version as shared", () => {
  for (const consumer of [frontendPackage, backendPackage, androidPackage]) {
    assert.equal(
      consumer.dependencies.zod,
      sharedPackage.dependencies.zod,
      consumer.name,
    );
  }
});

test("critical dependency audit stays in CI", () => {
  assert.equal(
    rootPackage.scripts["audit:critical"],
    "pnpm audit --audit-level critical",
  );
  assert.match(workflow, /run: pnpm audit:critical\n/);
});

test("the workspace unit runs every gate once without a prewarm job", () => {
  assert.doesNotMatch(workflow, /^ {2}install:/m);
  const workspaceJob = workflow.slice(
    workflow.indexOf("\n  workspace:"),
    workflow.indexOf("\n  test-e2e:"),
  );
  const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const command of [
    "pnpm install --frozen-lockfile",
    'pnpm build ${TURBO_AFFECTED:+"--affected"}',
    'pnpm test:unit ${TURBO_AFFECTED:+"--affected"}',
    'pnpm lint ${TURBO_AFFECTED:+"--affected"}',
    "pnpm format:check",
    "pnpm quality",
    "pnpm deps:check",
    "pnpm audit:critical",
  ]) {
    assert.equal(
      [
        ...workspaceJob.matchAll(
          new RegExp(`run: ${escapeRegExp(command)}\\n`, "g"),
        ),
      ].length,
      1,
      `${command} must run exactly once in the workspace unit`,
    );
  }
  assert.match(workspaceJob, /cache: "pnpm"/);
  assert.match(workspaceJob, /name: build-artifacts/);
  assert.doesNotMatch(workspaceJob, /matrix:|download-artifact/);

  const success = workflow.slice(workflow.indexOf("\n  ci-success:"));
  for (const dependency of [
    "classify",
    "automation",
    "workspace",
    "backend-db",
    "test-e2e",
    "actionlint",
    "test-ios",
    "migration-contract",
  ]) {
    assert.match(success, new RegExp(`needs\\.${dependency}\\.result`));
  }
  assert.doesNotMatch(
    success,
    /needs\.build\.|needs\.test-unit\.|needs\.quality\./,
  );
});

test("changes route through a fail-closed classifier and an explicit skip contract", () => {
  const classifier = read(".github/scripts/classify-ci-changes.mjs");

  // The trigger keeps no paths filter: the required check exists on every PR.
  const trigger = workflow.slice(0, workflow.indexOf("\njobs:"));
  assert.doesNotMatch(trigger, /paths/);

  // The classifier owns only the boundaries the package graph cannot see,
  // and every uncertain surface degrades to a full run with its reason.
  for (const marker of [
    '".github/workflows/ci.yml"',
    '".github/scripts/classify-ci-changes.mjs"',
    '".github/scripts/classify-ci-changes.test.mjs"',
    '".github/scripts/ci-security.test.mjs"',
    '"pnpm-lock.yaml"',
    '"turbo.json"',
    '".changeset/config.json"',
    '"android/app.json"',
    "ios/Pulpe/Domain/Formulas/",
    "^release\\/v\\d+\\.\\d+\\.\\d+$",
    "shared package:",
    "unknown surface:",
    "turbo graph unavailable:",
    "unknown package:",
    "affectedPackages(base:",
    "classification failed:",
  ]) {
    assert.ok(classifier.includes(marker), `classifier must keep: ${marker}`);
  }

  // The classify job resolves full history and hands validated SHAs over.
  assert.match(workflow, /\n  classify:[\s\S]{0,900}fetch-depth: 0/);
  assert.match(
    workflow,
    /classify-ci-changes\.mjs \\\n\s+--base "\$BASE_SHA" --head "\$HEAD_SHA" --head-ref "\$HEAD_REF"/,
  );

  // Every routed unit is gated by an explicit classifier output.
  assert.match(
    workflow,
    /\n  automation:[\s\S]{0,400}needs: \[classify\]\n\s+if: needs\.classify\.outputs\.automation == 'true'/,
  );
  assert.match(
    workflow,
    /\n  workspace:[\s\S]{0,400}needs: \[classify\]\n\s+if: needs\.classify\.outputs\.workspace == 'true'/,
  );
  assert.match(
    workflow,
    /\n  test-e2e:[\s\S]{0,400}needs: \[classify, workspace\]\n\s+if: needs\.classify\.outputs\.e2e == 'true'/,
  );
  assert.match(
    workflow,
    /\n  test-ios:[\s\S]{0,400}needs: \[classify\]\n\s+if: needs\.classify\.outputs\.ios == 'true'/,
  );
  assert.match(workflow, /run: pnpm quality:automation\n/);

  // The affected scope comes from the same decision, never a local guess.
  assert.match(
    workflow,
    /TURBO_SCM_BASE: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/,
  );
  assert.match(
    workflow,
    /TURBO_AFFECTED: \$\{\{ needs\.classify\.outputs\.scope == 'affected' && '1' \|\| '' \}\}/,
  );

  // ci-success accepts a skip only when the decision declares the unit not
  // required, and the decision itself lands in the tested-tree evidence.
  const success = workflow.slice(workflow.indexOf("\n  ci-success:"));
  assert.match(
    success,
    /if \[ "\$2" = "skipped" \] && \[ "\$3" = "false" \]; then return; fi/,
  );
  assert.match(success, /require "Classify" "\$RESULT_CLASSIFY"/);
  assert.match(success, /require "Workflow Lint" "\$RESULT_ACTIONLINT"/);
  for (const [label, envKey] of [
    ["Automation Gates", "AUTOMATION"],
    ["Workspace", "WORKSPACE"],
    ["Backend & Database", "BACKEND_DB"],
    ["E2E Tests", "E2E"],
    ["iOS Tests", "IOS"],
  ]) {
    assert.match(
      success,
      new RegExp(
        `routed "${label}" "\\$RESULT_${envKey}" "\\$REQUIRED_${envKey}"`,
      ),
    );
  }
  assert.match(success, /"routing": json\.loads\(os\.environ\["ROUTING"\]\)/);

  // The root gate owns the classifier's own tests, in one shared chain.
  assert.equal(
    rootPackage.scripts.quality,
    "turbo quality && pnpm quality:automation",
  );
  assert.equal(
    rootPackage.scripts["test:ci-routing"],
    "node --test .github/scripts/classify-ci-changes.test.mjs",
  );
  assert.match(rootPackage.scripts["quality:automation"], /test:ci-routing/);
  assert.match(rootPackage.scripts["quality:automation"], /test:ci-security/);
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
  const beforeFlows = script.slice(0, script.indexOf("for flow in"));
  assert.match(
    beforeFlows,
    /adb shell settings put global hide_error_dialogs 1;/,
  );
  assert.match(
    beforeFlows,
    /adb shell am broadcast -a android\.intent\.action\.CLOSE_SYSTEM_DIALOGS /,
  );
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
            "shell dumpsys activity exit-info")
              echo "          timestamp=2026-12-23 03:09:05.634 pid=1234 user=0"
              echo "          process=com.example.launcher reason=6 (ANR) status=0"
              echo "          description=private-test-marker keyCode=1234"
              echo "          process=com.example.closed reason=10 (USER REQUESTED) status=0" ;;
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
      assert.doesNotMatch(result.stdout, /com\.example\.closed/);
      // Read before the flows, then again once one of them has failed.
      for (const part of result.stdout.split("::error::"))
        assert.match(
          part,
          /^Android ANR: process=com\.example\.launcher timestamp=2026-12-23 03:09:05\.634$/m,
        );
      assert.equal(
        result.stdout.includes("Android ANR window: app.pulpe.android\n"),
        focus[1] === "ANR_DIALOG",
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

  assert.equal(
    readOptional("android/.eas/workflows/deploy-production.yml"),
    "",
  );
  assert.match(distribution, /^on:\n  workflow_dispatch:\n/m);
  assert.doesNotMatch(distribution, /^ {2}(push|pull_request|schedule):/m);
  assert.match(
    distribution,
    /eas-cli@\$\{EAS_CLI_VERSION\}" build [^\n]*\n\s+--local /,
  );
  for (const actionUse of distribution.matchAll(/^\s*uses:\s*([^\s#]+)/gm)) {
    assert.match(actionUse[1], /@[0-9a-f]{40}$/, `unpinned: ${actionUse[1]}`);
  }

  const tracks = [...fastfile.matchAll(/track(?:_promote_to)?: "([^"]+)"/g)];
  assert.ok(tracks.length > 0, "the Fastfile must name its Play tracks");
  for (const [, track] of tracks) {
    assert.ok(["internal", "alpha"].includes(track), `track ${track}`);
  }
});

test("the boundaries upgrade keeps a modern explicit policy", () => {
  const settings = frontendEslintConfig.find(
    (config) => config.settings?.["boundaries/dependency-nodes"],
  )?.settings;
  const rules = frontendEslintConfig.find(
    (config) => config.rules?.["boundaries/dependencies"]?.[1]?.rules,
  )?.rules;

  assert.deepEqual(settings?.["boundaries/dependency-nodes"], [
    "import",
    "dynamic-import",
  ]);
  assert.equal(settings?.["boundaries/legacy-templates"], false);
  assert.ok(rules, "the boundaries dependency policy must be configured");
  for (const deprecatedRule of [
    "boundaries/element-types",
    "boundaries/entry-point",
    "boundaries/external",
    "boundaries/no-private",
  ]) {
    assert.equal(rules[deprecatedRule], "off");
  }
  assert.doesNotMatch(JSON.stringify(rules), /\$\{/);

  const privacyRule = rules["boundaries/dependencies"][1].rules.at(-1);
  assert.deepEqual(privacyRule, {
    disallow: {
      to: { parent: { type: "*" } },
      dependency: {
        relationship: { to: [null, "!(child|sibling|uncle)"] },
      },
    },
  });
});
