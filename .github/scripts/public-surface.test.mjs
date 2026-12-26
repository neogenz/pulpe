import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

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

test("public CI guide mirrors the enforced workflow contracts", () => {
  const workflow = read(".github/workflows/ci.yml");
  const guide = read("docs/CI.md");

  assert.doesNotMatch(workflow, /pull-requests:\s*write/);
  assert.match(guide, /`contents: read`/);
  assert.match(workflow, /NODE_VERSION:\s*["']24\.22\.1["']/);
  assert.match(guide, /NODE_VERSION:\s*["']24\.22\.1["']/);
});

test("active tracked context does not reference the retired memory bank", () => {
  const retiredContextPattern = [
    "memory-bank/",
    "DA\\.md",
    "productContext\\.md",
    "systemPatterns\\.md",
    "techContext\\.md",
    "projectbrief\\.md",
    "INFRASTRUCTURE\\.md",
    "roadmap\\.md",
    "RG-010",
  ].join("|");

  assert.equal(
    git(
      "grep",
      "-n",
      "-I",
      "-E",
      retiredContextPattern,
      "--",
      ".",
      ":(exclude).github/scripts/public-surface.test.mjs",
      ":(exclude)aidd_docs/tasks/2026_07/2026_07_27_currency_gate_retirement/review.md",
      ":(exclude)aidd_docs/tasks/2026_07/2026_07_28_durcir-preview-open-source/phase-7.md",
    ),
    "",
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

test("tracked project files preserve AIDD history and skill contracts", () => {
  const ignore = read(".gitignore");
  const seed = read("backend-nest/supabase/seed.sql");

  assert.notEqual(git("ls-files", "--", "aidd_docs/tasks"), "");
  assert.doesNotMatch(ignore, /^aidd_docs\/tasks\/?$/m);
  assert.equal(git("ls-files", "--", "aidd_docs/tasks/**/evidence/**"), "");
  assert.match(ignore, /^aidd_docs\/tasks\/\*\*\/evidence\/$/m);
  assert.equal(git("ls-files", "--", "backend-nest/schema.sql"), "");
  assert.match(ignore, /^backend-nest\/schema\.sql$/m);
  assert.match(seed, /demo@pulpe\.test/);

  const productDesigner = read(".claude/skills/product-designer/SKILL.md");
  assert.match(productDesigner, /Revolut, UBS, PostFinance, Raiffeisen/);
  assert.match(productDesigner, /Lois UX/);

  const productOwner = read(".claude/skills/product-owner/SKILL.md");
  assert.match(productOwner, /Calculer la vélocité d'un sprint/);
  assert.match(
    productOwner,
    /Additionner uniquement les estimations déjà enregistrées dans Linear/,
  );
  assert.match(
    productOwner,
    /Ne jamais estimer rétroactivement ni modifier une issue "Done"/,
  );

  const storyFormat = read(
    ".claude/skills/product-owner/references/user-story-format.md",
  );
  assert.match(storyFormat, /Template \(copier-coller exact\)/);
  assert.match(storyFormat, /Barème d'estimation \(Story Points\)/);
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

test("the historical OAuth probe logs observations, never response fields", () => {
  const probe = new URL(
    "../../aidd_docs/tasks/2026_08/2026_08_23_pulpe-mcp-agent-connector/oauth-isolation-probe.ts",
    import.meta.url,
  ).href;
  for (const writesAllowed of [true, false]) {
    const result = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        import assert from 'node:assert/strict';
        const writesAllowed = ${writesAllowed};
        const sensitive = 'response-field-not-for-logs';
        const claims = { client_id: 'client', sub: 'owner', role: sensitive };
        const bearer = 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
        const responses = [
          { id: 'owner' }, { access_token: sensitive }, { client_id: 'client' },
          null, {}, null, { access_token: bearer }, {}, {},
          { user_metadata: { firstName: writesAllowed ? 'Changed by OAuth client' : sensitive } },
          [{ id: 'template' }], [{ id: 'budget' }], [{ description: sensitive }],
          {}, [{ description: sensitive }], {}, {},
        ];
        process.argv[2] = 'mock-workdir';
        globalThis.Bun = { spawnSync: () => ({ exitCode: 0, stdout: Buffer.from(JSON.stringify({
          API_URL: 'http://127.0.0.1:56421', SERVICE_ROLE_KEY: sensitive, ANON_KEY: sensitive,
        })) }) };
        let calls = 0;
        let state;
        globalThis.fetch = async (input) => {
          const url = new URL(input);
          assert.equal(url.origin, 'http://127.0.0.1:56421');
          const index = calls++;
          if (index === 3) {
            state = url.searchParams.get('state');
            return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1:56421/consent?authorization_id=authorization' } });
          }
          if (index === 5) return Response.json({ redirect_url: 'http://127.0.0.1:46567/callback?code=code&state=' + state });
          return Response.json(responses[index], { status: !writesAllowed && [8, 12, 14].includes(index) ? 403 : 200 });
        };
        await import(${JSON.stringify(probe)});
        assert.equal(calls, responses.length, 'both disposable resources must be cleaned up');
        `,
      ],
      { encoding: "utf8", timeout: 20000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(
      result.stdout + result.stderr,
      /response-field-not-for-logs/,
    );
    assert.equal(
      result.stdout.trim(),
      [
        "Real OAuth token issued for the disposable owner.",
        writesAllowed
          ? "Auth metadata boundary: native OAuth write persisted."
          : "Auth metadata boundary: native OAuth write did not persist.",
        writesAllowed
          ? "Data API without MCP grant: owner row updated."
          : "Data API without MCP grant: owner row update not confirmed.",
        writesAllowed
          ? "Data API after OAuth revocation: owner row updated."
          : "Data API after OAuth revocation: owner row update not confirmed.",
        "Disposable user and client cleaned up.",
      ].join("\n"),
    );
  }
});
