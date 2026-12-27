import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  classifyChanges,
  resolveChangedFiles,
} from "./classify-ci-changes.mjs";

const EVERY_UNIT = ["automation", "backend_db", "e2e", "ios", "workspace"];

const route = (...files) => classifyChanges({ headRef: "feat/x", files });
const activeUnits = ({ units }) =>
  Object.keys(units)
    .filter((unit) => units[unit])
    .sort();

test("each surface runs exactly the units that can prove it", () => {
  for (const [files, expected] of [
    [[".github/workflows/staging-proof.yml"], ["automation"]],
    [[".github/scripts/release-approval.mjs"], ["automation"]],
    [["aidd_docs/tasks/2026_11/feature/plan.md"], ["automation"]],
    [["aidd_docs/memory/testing.md"], ["automation"]],
    [["ios/Pulpe/Features/Home/HomeView.swift"], ["automation", "ios"]],
    [["ios/project.yml"], ["automation", "ios"]],
    [[".github/scripts/run-xcode-tests.sh"], ["automation", "ios"]],
    [["frontend/projects/webapp/src/app/app.ts"], ["e2e", "workspace"]],
    [["backend-nest/src/main.ts"], ["backend_db", "workspace"]],
    [["landing/app/page.tsx"], ["workspace"]],
    [["android/src/app/index.tsx"], ["workspace"]],
    [
      ["frontend/package.json", "backend-nest/package.json"],
      ["backend_db", "e2e", "workspace"],
    ],
    [
      ["ios/project.yml", "landing/app/page.tsx"],
      ["ios", "workspace"],
    ],
    // The workspace run absorbs the automation unit.
    [["aidd_docs/a.md", ".github/b.yml", "landing/c.ts"], ["workspace"]],
  ]) {
    const decision = route(...files);
    assert.equal(decision.decision, "routed");
    assert.equal(decision.scope, "affected");
    assert.deepEqual(activeUnits(decision), expected, files.join());
  }
});

test("one file that needs every unit forces a full run and names itself", () => {
  for (const path of [
    ".github/workflows/ci.yml",
    ".github/scripts/classify-ci-changes.mjs",
    ".github/scripts/classify-ci-changes.test.mjs",
    ".github/scripts/ci-security.test.mjs",
    ".github/actions/setup-supabase-cli/action.yml",
    ".github/scripts/start-supabase.sh",
    "android/app.json",
    "ios/Pulpe/Domain/Formulas/BudgetFormulas.swift",
    "shared/src/calculators/budget.ts",
    "landing/data/releases.json",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "turbo.json",
    "docs/CI.md",
    "CLAUDE.md",
    ".claude/skills/release/SKILL.md",
  ]) {
    const decision = route("landing/app/page.tsx", path);
    assert.equal(decision.decision, "full", path);
    assert.equal(decision.scope, "full", path);
    assert.ok(decision.reason.endsWith(path), decision.reason);
    assert.deepEqual(activeUnits(decision), EVERY_UNIT);
  }
});

test("a release branch or an empty diff forces a full run", () => {
  for (const [headRef, files, reason] of [
    ["release/v1.2.3", [".github/README.md"], /release branch/],
    ["feat/x", [], /empty diff/],
  ]) {
    const decision = classifyChanges({ headRef, files });
    assert.equal(decision.decision, "full");
    assert.match(decision.reason, reason);
    assert.deepEqual(activeUnits(decision), EVERY_UNIT);
  }
});

test("an unreadable diff still answers, with a full run", () => {
  const script = new URL("classify-ci-changes.mjs", import.meta.url).pathname;
  const output = execFileSync(
    "node",
    [script, "--base", "HEAD", "--head", "HEAD", "--head-ref", "feat/x"],
    { encoding: "utf8" },
  );
  const decision = JSON.parse(output);
  assert.match(decision.reason, /classification failed: invalid commit sha/);
  assert.deepEqual(activeUnits(decision), EVERY_UNIT);
});

test("shared is the only package other packages depend on", () => {
  // A new workspace dependency needs its dependents' units in the route table.
  for (const name of [
    "frontend",
    "backend-nest",
    "landing",
    "android",
    "shared",
  ]) {
    const { dependencies, devDependencies } = JSON.parse(
      readFileSync(new URL(`../../${name}/package.json`, import.meta.url)),
    );
    for (const [dependency, range] of Object.entries({
      ...dependencies,
      ...devDependencies,
    }))
      if (range.startsWith("workspace:"))
        assert.equal(dependency, "pulpe-shared", name);
  }
});

test("changed files come from a validated three-dot diff without renames", () => {
  const calls = [];
  const exec = (command, args) => {
    calls.push([command, ...args]);
    return command === "git" && args[0] === "diff" ? "a.ts\n\nb.ts\n" : "sha\n";
  };
  const base = "a".repeat(40);
  const head = "b".repeat(40);
  const files = resolveChangedFiles({ base, head, exec });
  assert.deepEqual(files, ["a.ts", "b.ts"]);
  assert.deepEqual(calls[0], ["git", "merge-base", base, head]);
  assert.deepEqual(calls[1], [
    "git",
    "diff",
    "--name-only",
    "--no-renames",
    `${base}...${head}`,
  ]);

  assert.throws(
    () => resolveChangedFiles({ base: "HEAD", head, exec }),
    /invalid commit sha/,
  );
  assert.throws(
    () => resolveChangedFiles({ base, head: undefined, exec }),
    /invalid commit sha/,
  );
});
