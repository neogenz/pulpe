import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

import { ANALYTICS_EVENTS } from "../../shared/src/feature-flags.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const git = (...args) => {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.ok([0, 1].includes(result.status), result.stderr);
  return result.stdout;
};

test("a clone does not pre-authorize sensitive repository automation", () => {
  const settings = JSON.parse(read(".claude/settings.json"));
  assert.equal(settings.permissions, undefined);
  assert.equal(settings.enableAllProjectMcpServers, undefined);
  assert.doesNotMatch(
    JSON.stringify(settings.hooks?.SessionStart ?? []),
    /(?:sync-env|\.env\b|CONDUCTOR_ROOT_PATH|PULPE_MAIN_WORKSPACE)/i,
  );
  assert.equal(
    existsSync(
      new URL(
        "../../.claude/hooks/sync-env-on-worktree-start.sh",
        import.meta.url,
      ),
    ),
    false,
  );

  for (const agent of [
    ".claude/agents/backend-developer.md",
    ".claude/agents/frontend-developer.md",
    ".claude/agents/ios-developer.md",
  ]) {
    assert.doesNotMatch(read(agent), /permissionMode:\s*bypassPermissions/);
  }

  assert.match(read(".gitignore"), /^\.claude\/settings\.local\.json$/m);
});

test("public security and deletion claims describe the implemented model", () => {
  // La copie de la landing vit dans les catalogues depuis qu'elle est traduite.
  // Les quatre langues entrent dans le corpus : une promesse excessive glissée
  // dans la version allemande ne se verrait nulle part ailleurs.
  const claims = [
    "docs/BUSINESS_WORKFLOW.md",
    "docs/ENCRYPTION.md",
    "ios/Pulpe/Core/Encryption/ClientKeyManager.swift",
    "landing/content/dictionaries/fr.ts",
    "landing/content/dictionaries/en.ts",
    "landing/content/dictionaries/de.ts",
    "landing/content/dictionaries/it.ts",
    "landing/data/releases.json",
  ]
    .map(read)
    .join("\n");

  assert.doesNotMatch(
    claims,
    /chiffr[^\s]*(?:\s+\w+){0,3}\s+de bout en bout|zero[- ]knowledge|end.to.end encryption|Ende-zu-Ende|crittografi[^\s]*(?:\s+\w+){0,3}\s+end.to.end|da un capo all'altro/i,
  );
  assert.match(claims, /AES-256-GCM/);
  assert.match(claims, /déchiffr[^\s]*\s+(?:côté\s+)?serveur/i);

  const support = read("landing/content/dictionaries/fr.ts");
  assert.doesNotMatch(support, /rien n['’]est conservé|zéro trace/i);
  assert.match(support, /systèmes actifs/i);
  assert.match(support, /sauvegardes/i);
  assert.doesNotMatch(support, /tes données ne sortent jamais de ton compte/i);
  assert.match(
    support,
    /tes montants et libellés financiers ne sont ni transmis\s+à des fins publicitaires ni revendus/i,
  );

  for (const [locale, scope] of [
    ["fr", /prochaines.*déjà en cours.*déjà envoyées/],
    ["en", /future.*already in progress.*already sent/],
    ["de", /künftige.*bereits laufende.*bereits gesendete/],
    ["it", /future.*già in corso.*già inviati/],
  ]) {
    const copy = read(`landing/content/dictionaries/${locale}.ts`).match(
      /revokeText:\s*"([^"]+)"/,
    )?.[1];
    assert.ok(copy, `${locale}: missing assistant revocation explanation`);
    assert.match(
      copy,
      scope,
      `${locale}: revocation must distinguish future access, in-flight actions and previously shared data`,
    );
  }

  const consent = read("docs/CONSENT.md");
  assert.match(consent, /Paramètres → Données de diagnostic/);
  assert.match(consent, /Préférences → Données et confidentialité/);
  assert.doesNotMatch(
    consent,
    /intérêt légitime|jurisprudence|valeur probatoire|problème produit n°1/i,
  );
});

test("tracked AIDD history excludes workstation paths, personal emails, and credentials", () => {
  const taskPaths = git("ls-files", "-z", "--", "aidd_docs/tasks")
    .split("\0")
    .filter(Boolean);
  for (const path of taskPaths) {
    assert.equal(
      readFileSync(new URL(`../../${path}`, import.meta.url)).includes(0),
      false,
      `${path} contains a NUL byte`,
    );
  }

  assert.equal(
    git(
      "grep",
      "-n",
      "-I",
      "-E",
      String.raw`/(Users|home)/[A-Za-z0-9._-]+/|[A-Za-z0-9._%+-]+@(gmail|icloud|outlook|protonmail|yahoo)\.[A-Za-z]{2,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{16,}|sb_secret_[A-Za-z0-9_-]{12,}`,
      "--",
      "aidd_docs/tasks",
      ".impeccable/critique",
    ),
    "",
  );
});

test("task notes stay tracked while their evidence and schema dumps stay out", () => {
  const ignore = read(".gitignore");
  const seed = read("backend-nest/supabase/seed.sql");

  assert.notEqual(git("ls-files", "--", "aidd_docs/tasks"), "");
  assert.doesNotMatch(ignore, /^aidd_docs\/tasks\/?$/m);
  assert.equal(git("ls-files", "--", "aidd_docs/tasks/**/evidence/**"), "");
  assert.match(ignore, /^aidd_docs\/tasks\/\*\*\/evidence\/$/m);
  assert.equal(git("ls-files", "--", "backend-nest/schema.sql"), "");
  assert.match(ignore, /^backend-nest\/schema\.sql$/m);
  assert.match(seed, /demo@pulpe\.test/);
});

test("CLAUDE.md links every file at the root of the project memory", () => {
  const files = git("ls-files", "--", ":(glob)aidd_docs/memory/*.md")
    .split("\n")
    .filter((path) => path && path !== "aidd_docs/memory/README.md");
  const links = [
    ...read("CLAUDE.md").matchAll(/\]\((aidd_docs\/memory\/[^/)]+\.md)\)/g),
  ].map(([, path]) => path);

  assert.deepEqual(
    [...new Set(links)].sort(),
    files.sort(),
    "CLAUDE.md, Memory Management: add the link of each new aidd_docs/memory/*.md file, remove the link of a deleted one",
  );
});

test("every event iOS sends has its name in ANALYTICS_EVENTS", () => {
  const cases = read("ios/Pulpe/Core/Analytics/AnalyticsEvent.swift").matchAll(
    /^\s*case (\w+)(?: = "([^"]*)")?/gm,
  );
  // Swift uses the case name as the event name when none is written.
  const names = [...cases].map(([, name, rawValue]) => rawValue ?? name);
  const shared = new Set(Object.values(ANALYTICS_EVENTS));

  assert.notEqual(names.length, 0, "no case read from AnalyticsEvent.swift");
  assert.deepEqual(
    names.filter((name) => !shared.has(name)),
    [],
    "add these events to shared/src/feature-flags.ts, or fix their name in AnalyticsEvent.swift",
  );
});

test("the plugin manifest lets Claude Code see every release", () => {
  const manifest = JSON.parse(read("plugins/pulpe/.claude-plugin/plugin.json"));
  const marketplace = JSON.parse(read(".claude-plugin/marketplace.json"));
  const marketplaceEntry = marketplace.plugins.find(
    ({ name }) => name === manifest.name,
  );

  // Declaring `version` in either place pins the plugin. On a git source,
  // omitting both fields makes the resolved commit SHA the update signal.
  assert.ok(marketplaceEntry, "the Pulpe marketplace entry must exist");
  assert.equal(
    manifest.version,
    undefined,
    "plugins/pulpe/.claude-plugin/plugin.json must not declare a version",
  );
  assert.equal(
    marketplaceEntry.version,
    undefined,
    ".claude-plugin/marketplace.json Pulpe entry must not declare a version",
  );
});
