#!/usr/bin/env node
// Classify a pull request's changes into the CI units that must run.
//
// Every unknown, ambiguous, or failing input degrades to a full run with its
// reason: the only way to skip a unit is a line of the table below.
import { execFileSync } from "node:child_process";

const UNITS = ["automation", "workspace", "backend_db", "e2e", "ios"];

const RELEASE_BRANCH = /^release\/v\d+\.\d+\.\d+$/;

const FULL = null;

// The first matching prefix wins, so an exception stands before its folder.
const ROUTES = [
  // A PR editing the routing machinery or the invariants that watch it must
  // prove itself on a complete run.
  [".github/workflows/ci.yml", FULL],
  [".github/scripts/classify-ci-changes.", FULL],
  [".github/scripts/ci-security.test.mjs", FULL],
  // Ces fichiers s'exécutent DANS les jobs runtime : l'unité automation ne
  // les prouve que statiquement, seul un run complet exerce leur comportement.
  [".github/actions/", FULL],
  [".github/scripts/start-supabase.sh", FULL],
  // Carries the product version that every package must share.
  ["android/app.json", FULL],
  // Mirrors the TypeScript formulas of shared/.
  ["ios/Pulpe/Domain/Formulas/", FULL],
  // frontend, backend-nest and android all compile it.
  ["shared/", FULL],
  // backend-nest serves it to the phone apps, and `turbo --affected` would only test landing.
  ["landing/data/releases.json", FULL],

  // Only the iOS job runs it.
  [".github/scripts/run-xcode-tests.sh", ["automation", "ios"]],
  [".github/", ["automation"]],
  // Plans, reviews and project memory: no package builds or ships them. The
  // automation unit's public-surface test is the only check that reads them.
  ["aidd_docs/", ["automation"]],
  ["ios/", ["automation", "ios"]],
  ["frontend/", ["workspace", "e2e"]],
  ["backend-nest/", ["workspace", "backend_db"]],
  ["landing/", ["workspace"]],
  ["android/", ["workspace"]],
];

const unitsFrom = (active) =>
  Object.fromEntries(UNITS.map((unit) => [unit, active.has(unit)]));

export const fullDecision = (reason) => ({
  decision: "full",
  scope: "full",
  reason,
  units: unitsFrom(new Set(UNITS)),
});

export function classifyChanges({ headRef, files }) {
  if (RELEASE_BRANCH.test(headRef ?? ""))
    return fullDecision(`release branch: ${headRef}`);
  if (files.length === 0) return fullDecision("empty diff");

  const active = new Set();
  for (const file of files) {
    const units = ROUTES.find(([prefix]) => file.startsWith(prefix))?.[1];
    if (!units) return fullDecision(`needs every unit: ${file}`);
    for (const unit of units) active.add(unit);
  }

  // The workspace quality gate is a strict superset of the automation unit.
  if (active.has("workspace")) active.delete("automation");

  return {
    decision: "routed",
    scope: "affected",
    reason: `units: ${UNITS.filter((unit) => active.has(unit)).join(", ")}`,
    units: unitsFrom(active),
  };
}

const run = (command, args) =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

export function resolveChangedFiles({ base, head, exec = run }) {
  for (const sha of [base, head]) {
    if (!/^[0-9a-f]{40}$/.test(sha ?? ""))
      throw new Error(`invalid commit sha: ${sha}`);
  }
  // Validating the merge base proves the history is deep enough; the
  // three-dot diff then lists exactly the PR's own changes. --no-renames
  // keeps both sides of a rename so each surface classifies itself.
  exec("git", ["merge-base", base, head]);
  return exec("git", [
    "diff",
    "--name-only",
    "--no-renames",
    `${base}...${head}`,
  ])
    .split("\n")
    .filter(Boolean);
}

const parseArgs = (argv) => {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];
    if (!key?.startsWith("--") || value === undefined)
      throw new Error(`invalid argument: ${key}`);
    options[key.slice(2)] = value;
  }
  return options;
};

const isMain = process.argv[1]?.endsWith("classify-ci-changes.mjs");
if (isMain) {
  let decision;
  try {
    const options = parseArgs(process.argv.slice(2));
    const { base, head } = options;
    decision = classifyChanges({
      headRef: options["head-ref"],
      files: resolveChangedFiles({ base, head }),
    });
  } catch (error) {
    decision = fullDecision(`classification failed: ${error.message}`);
  }
  process.stdout.write(`${JSON.stringify(decision)}\n`);
}
