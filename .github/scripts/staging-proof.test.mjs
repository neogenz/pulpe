import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const stagingWorkflow = readFileSync(
  new URL("../workflows/staging-proof.yml", import.meta.url),
  "utf8",
);
const lookupStart = stagingWorkflow.indexOf(
  '          pr_number=$(jq -r .pr_number "$RUNNER_TEMP/merged-pr.json")',
);
const lookupEnd = stagingWorkflow.indexOf(
  '          ci_run_id=$(cat "$RUNNER_TEMP/canonical-ci-run-id")',
);
assert.ok(lookupStart > 0 && lookupEnd > lookupStart);
const lookupScript = stagingWorkflow
  .slice(stagingWorkflow.indexOf("\n", lookupStart) + 1, lookupEnd)
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const canonicalRun = {
  id: 42,
  path: ".github/workflows/ci.yml",
  event: "pull_request",
  head_branch: "fix/fixture",
  head_sha: "a".repeat(40),
  repository: { full_name: "neogenz/pulpe" },
};

// Execute the workflow's real shell and Python; only the external API and
// sleep are fixtures. No Git commands or real credentials enter this harness.
function runStagingLookup(responses) {
  const directory = mkdtempSync(join(tmpdir(), "staging-ci-lookup-"));
  const fixtureProgram = `#!${process.execPath}
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
const root = process.env.RUNNER_TEMP;
const args = process.argv.slice(2);
if (process.argv[1].endsWith("/sleep")) {
  appendFileSync(root + "/sleeps", JSON.stringify(args) + "\\n");
} else if (args[0] === "--version") {
  console.log("gh fixture version");
} else {
  const calls = JSON.parse(readFileSync(root + "/calls.json", "utf8"));
  const responses = JSON.parse(readFileSync(root + "/responses.json", "utf8"));
  const response = responses[Math.min(calls.length, responses.length - 1)];
  calls.push(args);
  writeFileSync(root + "/calls.json", JSON.stringify(calls));
  if (response.error) {
    console.error(response.error);
    process.exit(1);
  }
  if (response.raw !== undefined) console.log(response.raw);
  else for (const run of response) console.log(JSON.stringify(run));
}
`;
  try {
    for (const name of ["gh", "sleep"])
      writeFileSync(join(directory, name), fixtureProgram, { mode: 0o755 });
    writeFileSync(join(directory, "responses.json"), JSON.stringify(responses));
    writeFileSync(join(directory, "calls.json"), "[]");
    const env = { ...process.env };
    delete env.GH_TOKEN;
    delete env.GITHUB_TOKEN;
    const result = spawnSync("bash", ["-euo", "pipefail", "-c", lookupScript], {
      encoding: "utf8",
      timeout: 20000,
      env: {
        ...env,
        PATH: `${directory}:${env.PATH}`,
        RUNNER_TEMP: directory,
        GITHUB_REPOSITORY: "neogenz/pulpe",
        head_ref: canonicalRun.head_branch,
        head_sha: canonicalRun.head_sha,
        pr_number: "747",
      },
    });
    const optionalRead = (name) => {
      try {
        return readFileSync(join(directory, name), "utf8");
      } catch (error) {
        if (error.code === "ENOENT") return "";
        throw error;
      }
    };
    return {
      ...result,
      calls: JSON.parse(optionalRead("calls.json")),
      sleeps: optionalRead("sleeps").trim().split("\n").filter(Boolean),
      selected: optionalRead("canonical-ci-run-id"),
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("staging lookup recovers when the exact CI run becomes visible", () => {
  const result = runStagingLookup([[], [canonicalRun]]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.selected, "42");
  assert.equal(result.calls.length, 2);
  assert.equal(result.sleeps.length, 1);
});

test("staging lookup stops after three misses with safe query diagnostics", () => {
  const result = runStagingLookup([[]]);
  assert.equal(result.status, 1);
  assert.equal(result.selected, "");
  assert.equal(result.calls.length, 3);
  assert.equal(result.sleeps.length, 2);
  assert.match(result.stdout, /canonical CI run missing for PR #747/);
  assert.match(result.stdout, /gh fixture version/);
  const diagnostics = result.stdout
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line));
  assert.equal(diagnostics.length, 3);
  assert.deepEqual(diagnostics[2], {
    canonical_ci_lookup: {
      attempt: 3,
      pr_number: 747,
      expected: {
        path: canonicalRun.path,
        event: canonicalRun.event,
        head_branch: canonicalRun.head_branch,
        head_sha: canonicalRun.head_sha,
        repository: canonicalRun.repository.full_name,
      },
      received: 0,
      matched: 0,
    },
  });
});

test("staging lookup selects the newest exact run without a sleep", () => {
  const result = runStagingLookup([
    [
      canonicalRun,
      { ...canonicalRun, id: 43 },
      { ...canonicalRun, id: 99, head_sha: "b".repeat(40) },
    ],
  ]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.selected, "43");
  assert.equal(result.calls.length, 1);
  assert.equal(result.sleeps.length, 0);
  assert.deepEqual(result.calls[0], [
    "api",
    "--paginate",
    "-X",
    "GET",
    "repos/neogenz/pulpe/actions/workflows/ci.yml/runs",
    "-f",
    "event=pull_request",
    "-f",
    "branch=fix/fixture",
    "-f",
    "per_page=100",
    "--jq",
    ".workflow_runs[]",
  ]);
});

for (const key of ["path", "event", "head_branch", "head_sha", "repository"]) {
  test(`staging lookup rejects a mismatched ${key} and names it safely`, () => {
    const wrong = {
      ...canonicalRun,
      [key]: key === "repository" ? { full_name: "someone/else" } : "wrong",
      private_marker: "do-not-log-raw-response",
    };
    const result = runStagingLookup([[wrong]]);
    assert.equal(result.status, 1);
    assert.equal(result.selected, "");
    assert.equal(result.calls.length, 3);
    const rejected = result.stdout
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line))
      .filter((line) => line.rejected_run);
    assert.equal(rejected.length, 3);
    assert.deepEqual(rejected[0].mismatched_fields, [key]);
    assert.doesNotMatch(result.stdout, /do-not-log-raw-response/);
  });
}

for (const [name, response, error] of [
  ["API denial", { error: "gh: HTTP 403" }, /HTTP 403/],
  ["invalid JSON", { raw: "not JSON" }, /JSONDecodeError/],
]) {
  test(`staging lookup does not retry or suppress ${name}`, () => {
    const result = runStagingLookup([response, [canonicalRun]]);
    assert.equal(result.status, 1);
    assert.equal(result.selected, "");
    assert.equal(result.calls.length, 1);
    assert.equal(result.sleeps.length, 0);
    assert.match(result.stderr, error);
  });
}

const deploymentsStart = stagingWorkflow.indexOf(
  "      - name: 🚦 Wait for exact staging deployments",
);
const deploymentsEnd = stagingWorkflow.indexOf(
  "      - name: 🩺 Smoke test exact staging",
);
assert.ok(deploymentsStart > 0 && deploymentsEnd > deploymentsStart);
const deploymentsScript = stagingWorkflow
  .slice(
    stagingWorkflow.indexOf("run: |\n", deploymentsStart) + "run: |\n".length,
    deploymentsEnd,
  )
  .split("\n")
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

// Serves GitHub deployments and statuses from a fixture world and applies
// `--jq` with the real jq. `sleep` stops the run: reaching it means "would wait",
// unless the scenario waits until the step gives up.
const providerFixture = `#!${process.execPath}
import { appendFileSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const root = process.env.RUNNER_TEMP;
const args = process.argv.slice(2);
if (process.argv[1].endsWith("/sleep")) {
  appendFileSync(root + "/sleeps", "sleep\\n");
  process.exit(process.env.TIMES_OUT ? 0 : 1);
}
const world = JSON.parse(readFileSync(root + "/world.json", "utf8"));
const path = args.find((arg) => arg.startsWith("repos/"));
const field = (name) =>
  args.find((arg) => arg.startsWith(name + "="))?.slice(name.length + 1);
let body;
if (path.endsWith("/branches/main")) {
  body = { commit: { sha: process.env.GITHUB_SHA } };
} else if (path.endsWith("/deployments")) {
  body = world.deployments.filter(
    (deployment) =>
      deployment.environment === field("environment") &&
      deployment.sha === field("sha"),
  );
} else if (/\\/deployments\\/\\d+\\/statuses$/.test(path)) {
  body = world.statuses[path.split("/")[4]] ?? [];
} else if (path.includes("/commits/" + process.env.GITHUB_SHA + "/statuses")) {
  body = world.commitStatuses;
} else {
  console.error("unexpected gh call: " + args.join(" "));
  process.exit(1);
}
const jq = args.indexOf("--jq");
if (jq === -1) {
  console.log(JSON.stringify(body));
} else {
  const result = spawnSync("jq", ["-r", args[jq + 1]], {
    input: JSON.stringify(body),
    encoding: "utf8",
  });
  process.stdout.write(result.stdout);
  process.exit(result.status);
}
`;

const read = (file) =>
  readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const ignoreCommands = Object.fromEntries(
  ["vercel.json", "landing/vercel.json"].map((file) => [file, read(file)]),
);

// A pre-commit hook exports GIT_DIR and GIT_INDEX_FILE: inherited, they would
// point the fixture's Git commands at the real repository instead.
const isolatedEnv = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) =>
      !key.startsWith("GIT_") &&
      !key.startsWith("LEFTHOOK") &&
      !["GH_TOKEN", "GITHUB_TOKEN"].includes(key),
  ),
);

// Main is A, then the merges M1 and M of the PR commits P1 and P, each
// changing the listed files (or [file, content] pairs). Only A and M1 are earlier main pushes: P1 is
// reachable from M but is a PR build. The projects' real Ignored Build Steps
// are used. `edit` adjusts the GitHub world of the 9de264c96 shape.
function runStagingDeployments({
  m1Changes = ["frontend/app.txt"],
  mChanges = ["frontend/app.txt"],
  edit = () => {},
  timesOut = false,
} = {}) {
  const directory = mkdtempSync(join(tmpdir(), "staging-deployments-"));
  const script = timesOut
    ? deploymentsScript.replace("{1..120}", "{1..2}")
    : deploymentsScript;
  const repo = join(directory, "repo");
  const git = (...args) =>
    execFileSync(
      "git",
      ["-c", "user.name=fixture", "-c", "user.email=fixture@example.com"]
        .concat(["-c", "init.defaultBranch=main", "-c", "commit.gpgsign=false"])
        .concat(["-c", "core.hooksPath=/dev/null"], args),
      { cwd: repo, env: isolatedEnv, encoding: "utf8" },
    ).trim();
  const write = (file, content) => {
    mkdirSync(join(repo, file, ".."), { recursive: true });
    writeFileSync(join(repo, file), content);
  };
  try {
    mkdirSync(repo);
    git("init", "--quiet");
    for (const [file, content] of Object.entries(ignoreCommands))
      write(file, content);
    for (const file of ["landing/page.txt", "frontend/app.txt", "ios/app.txt"])
      write(file, file);
    git("add", ".");
    git("commit", "--quiet", "-m", "A");
    const a = git("rev-parse", "HEAD");
    const merge = (name, files) => {
      git("switch", "--quiet", "-c", name);
      for (const change of files) {
        const [file, content] = [change].flat();
        write(file, content ?? `${file} ${name}`);
      }
      git("commit", "--quiet", "-am", name);
      const pr = git("rev-parse", "HEAD");
      git("switch", "--quiet", "main");
      git("merge", "--quiet", "--no-ff", "-m", `merge ${name}`, name);
      return pr;
    };
    const p1 = merge("p1", m1Changes);
    const m1 = git("rev-parse", "HEAD");
    merge("p", mChanges);
    const m = git("rev-parse", "HEAD");

    const shas = { a, p1, m1, m };
    const world = stagingWorld(shas);
    edit(world, shas);
    for (const name of ["gh", "sleep"])
      writeFileSync(join(directory, name), providerFixture, { mode: 0o755 });
    writeFileSync(join(directory, "world.json"), JSON.stringify(world));
    writeFileSync(join(directory, "output"), "");
    const result = spawnSync("bash", ["-c", script], {
      cwd: repo,
      encoding: "utf8",
      timeout: 20000,
      env: {
        ...isolatedEnv,
        PATH: `${directory}:${isolatedEnv.PATH}`,
        RUNNER_TEMP: directory,
        GITHUB_OUTPUT: join(directory, "output"),
        GITHUB_API_URL: "https://api.github.com",
        GITHUB_REPOSITORY: "neogenz/pulpe",
        GITHUB_SHA: m,
        ...(timesOut && { TIMES_OUT: "true" }),
      },
    });
    let sleeps = "";
    try {
      sleeps = readFileSync(join(directory, "sleeps"), "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    // The deployment ids and commits are only logged, the URLs reach the smoke step.
    const assignments = (text) =>
      Object.fromEntries(
        [...text.matchAll(/^(\w+)=(.*)$/gm)].map(([, key, value]) => [
          key,
          value,
        ]),
      );
    const output = assignments(result.stdout);
    const published = assignments(
      readFileSync(join(directory, "output"), "utf8"),
    );
    return { ...result, ...shas, output, published, waited: sleeps.length > 0 };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const vercel = { login: "vercel[bot]" };
const railway = { login: "railway-app[bot]" };
const LANDING = "Preview – pulpe-landing";
const FRONTEND = "Preview – pulpe-frontend";
const SKIPPED = "Canceled by Ignored Build Step";

function addDeployment(world, id, environment, sha, state = "success") {
  const creator = environment.startsWith("Preview") ? vercel : railway;
  world.deployments.push({ id, environment, sha, creator });
  world.statuses[id] = [
    {
      id: id * 10,
      state,
      creator,
      environment_url: `https://deployment-${id}.example`,
    },
  ];
}

const removeDeployment = (world, id) => {
  world.deployments = world.deployments.filter((d) => d.id !== id);
};

const commitStatus = (id, project, state, description, creator = vercel) => ({
  id,
  context: `Vercel – ${project}`,
  state,
  description,
  creator,
});

// The shape recorded on 9de264c96: frontend and Railway built the exact SHA,
// the landing build was skipped and its last main build is A. P1 has a PR
// build of the landing and M1 a frontend build in the same environments.
function stagingWorld({ a, p1, m1, m }) {
  const world = {
    deployments: [],
    statuses: {},
    commitStatuses: [
      commitStatus(
        1,
        "pulpe-landing",
        "pending",
        "Vercel is deploying your app",
      ),
      commitStatus(2, "pulpe-landing", "success", SKIPPED),
    ],
  };
  addDeployment(world, 1, LANDING, a);
  addDeployment(world, 2, LANDING, p1);
  addDeployment(world, 3, FRONTEND, m);
  addDeployment(world, 4, "pulpe-backend / preview", m);
  addDeployment(world, 5, FRONTEND, m1);
  return world;
}

const skipFrontend = (world) => {
  removeDeployment(world, 3);
  world.commitStatuses.push(
    commitStatus(3, "pulpe-frontend", "success", SKIPPED),
  );
};

test("staging deployments accept a landing build skipped on an unchanged tree", () => {
  const result = runStagingDeployments();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.waited, false);
  assert.equal(result.output.landing_id, "1");
  assert.equal(result.output.landing_build_sha, result.a);
  assert.equal(result.output.frontend_id, "3");
  assert.equal(result.output.frontend_build_sha, result.m);
  assert.equal(result.output.railway_id, "4");
  assert.deepEqual(result.published, {
    frontend_url: "https://deployment-3.example",
    landing_url: "https://deployment-1.example",
  });
});

test("staging deployments accept two skipped projects, each on its own build", () => {
  const result = runStagingDeployments({
    mChanges: ["ios/app.txt"],
    edit: skipFrontend,
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.output.frontend_id, "5");
  assert.equal(result.output.frontend_build_sha, result.m1);
  assert.equal(result.output.landing_id, "1");
  assert.equal(result.output.landing_build_sha, result.a);
});

test("staging deployments step past a failed main build to the live one", () => {
  const result = runStagingDeployments({
    edit: (world, { m1 }) => addDeployment(world, 6, LANDING, m1, "failure"),
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.output.landing_id, "1");
});

for (const [name, options, project] of [
  [
    "a skipped landing changed by the last push",
    { mChanges: ["frontend/app.txt", "landing/page.txt"] },
    "pulpe-landing",
  ],
  [
    // Only a comparison with the last successful build sees this change: the
    // push before the exact SHA changed the landing and its build failed.
    "a skipped landing changed since its last successful build",
    {
      m1Changes: ["landing/page.txt"],
      edit: (world, { m1 }) => addDeployment(world, 6, LANDING, m1, "failure"),
    },
    "pulpe-landing",
  ],
  [
    "a skipped frontend whose tree changed",
    { mChanges: ["frontend/app.txt"], edit: skipFrontend },
    "pulpe-frontend",
  ],
]) {
  test(`staging deployments reject ${name}`, () => {
    const result = runStagingDeployments(options);
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      new RegExp(`${project} changed since its last successful main build`),
    );
  });
}

test("staging deployments reject a skip whose own ignoreCommand broke", () => {
  // A wrong path makes `git diff --quiet` see no file, so it always exits 0:
  // Vercel skips the changed landing and a replay of that command agrees.
  const broken = ignoreCommands["landing/vercel.json"].replace(
    "HEAD -- . ",
    "HEAD -- landing ",
  );
  assert.notEqual(broken, ignoreCommands["landing/vercel.json"]);
  const result = runStagingDeployments({
    mChanges: ["landing/page.txt", ["landing/vercel.json", broken]],
  });
  assert.equal(result.status, 1);
  assert.match(
    result.stdout,
    /pulpe-landing vercel.json changed since its last successful main build/,
  );
});

test("staging deployments keep waiting without an exact Railway deployment", () => {
  const result = runStagingDeployments({
    edit: (world) => removeDeployment(world, 4),
  });
  assert.equal(result.status, 1);
  assert.equal(result.waited, true);
});

test("staging deployments never take a PR branch build as the live landing", () => {
  const result = runStagingDeployments({
    edit: (world) => removeDeployment(world, 1),
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /no successful main build of pulpe-landing/);
});

test("staging deployments fail at once on a real Vercel failure", () => {
  const result = runStagingDeployments({
    edit: (world) => {
      Object.assign(world.commitStatuses[1], {
        state: "failure",
        description: "Deployment has failed",
      });
    },
  });
  assert.equal(result.status, 1);
  assert.equal(result.waited, false);
  assert.match(result.stdout, /provider deployment failed: success\/failure/);
});

for (const [name, change] of [
  ["not written by Vercel", { creator: { login: "someone" } }],
  ["of a completed build", { description: "Deployment has completed" }],
]) {
  test(`staging deployments keep waiting on a success status ${name}`, () => {
    const result = runStagingDeployments({
      edit: (world) => Object.assign(world.commitStatuses[1], change),
    });
    assert.equal(result.status, 1);
    assert.equal(result.waited, true);
  });
}

for (const [state, timesOut, reason] of [
  ["failure", false, /provider deployment failed/],
  ["in_progress", true, /Timed out waiting for staging deployments/],
]) {
  test(`staging deployments name the provider that blocks on ${state}`, () => {
    const result = runStagingDeployments({
      timesOut,
      edit: (world) => {
        world.statuses[4][0].state = state;
      },
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, reason);
    assert.deepEqual(result.output, {});
    assert.deepEqual(result.published, {});
    for (const line of [
      /Vercel frontend: state=success .* deployment=3 /,
      /Vercel landing: state=skipped .* deployment=none /,
    ])
      assert.match(result.stderr, line);
    assert.ok(
      result.stderr.includes(
        `Railway backend: state=${state} sha=${result.m} deployment=4 https://api.github.com/repos/neogenz/pulpe/deployments/4/statuses`,
      ),
      result.stderr,
    );
  });
}

const smokeRun =
  stagingWorkflow.indexOf("run: |\n", deploymentsEnd) + "run: |\n".length;
const smokeScript = stagingWorkflow
  .slice(smokeRun, stagingWorkflow.indexOf("\n  production:\n"))
  .replace(/^ {10}/gm, "");
const smokeEnv = [
  ...stagingWorkflow
    .slice(deploymentsEnd, smokeRun)
    .matchAll(/^ {10}(\w+): \$\{\{ (.+) \}\}$/gm),
];

// Built from the sources, so a PR that removes a mark the smoke step looks for
// fails here instead of on staging. The Angular build adds the script tag.
const appPage = read("frontend/projects/webapp/src/index.html").replace(
  "</body>",
  '<script src="main-1A2B.js" type="module"></script></body>',
);
const [, siteName] = read("landing/lib/metadata.ts").match(
  /applicationName: "(.+)"/,
);
const sitePage = `<meta name="application-name" content="${siteName}"/>`;

const html = { "Content-Type": "text/html; charset=utf-8" };
const script = { "Content-Type": "application/javascript; charset=utf-8" };

// The step's real shell and curl, against a server that answers like Vercel:
// without the project's secret, a redirect to the login page; for a missing app
// file, a 200 with the app page.
async function runStagingSmoke({
  appSecret = "app-secret",
  siteSecret = "site-secret",
  edit = () => {},
} = {}) {
  const pages = {
    "/app/": [html, appPage],
    "/app/main-1A2B.js": [script, "boot()"],
    "/site/": [html, sitePage],
    "/health": [{}, "{}"],
  };
  edit(pages);
  const expectedSecret = { app: "app-secret", site: "site-secret" };
  const server = createServer((request, response) => {
    const secret = expectedSecret[request.url.split("/")[1]];
    const [headers, body] =
      secret && request.headers["x-vercel-protection-bypass"] !== secret
        ? [{ Location: "https://vercel.com/login" }]
        : (pages[request.url] ?? pages["/app/"]);
    response.writeHead(headers.Location ? 302 : 200, headers).end(body);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const values = {
    "github.token": "",
    "steps.deployments.outputs.frontend_url": `${origin}/app`,
    "steps.deployments.outputs.landing_url": `${origin}/site`,
    "secrets.VERCEL_AUTOMATION_BYPASS_SECRET_FRONTEND": appSecret,
    "secrets.VERCEL_AUTOMATION_BYPASS_SECRET_LANDING": siteSecret,
  };
  const directory = mkdtempSync(join(tmpdir(), "staging-smoke-"));
  try {
    writeFileSync(join(directory, "gh"), providerFixture, { mode: 0o755 });
    writeFileSync(join(directory, "world.json"), "{}");
    const env = {
      ...isolatedEnv,
      ...Object.fromEntries(
        smokeEnv.map(([, name, expression]) => [name, values[expression]]),
      ),
      PATH: `${directory}:${isolatedEnv.PATH}`,
      RUNNER_TEMP: directory,
      PREVIEW_BACKEND_HEALTH_URL: `${origin}/health`,
      GITHUB_REPOSITORY: "neogenz/pulpe",
      GITHUB_SHA: "a".repeat(40),
    };
    return await new Promise((resolve) => {
      execFile(
        "bash",
        ["-c", smokeScript],
        { env, timeout: 20000 },
        (error, stdout, stderr) =>
          resolve({ status: error ? error.code : 0, output: stdout + stderr }),
      );
    });
  } finally {
    server.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

test("staging smoke passes on the real app and site", async () => {
  const { status, output } = await runStagingSmoke();
  assert.equal(status, 0, output);
});

for (const [name, scenario, reason] of [
  [
    "the app behind Vercel's login",
    { appSecret: "" },
    /Vercel asked for a login instead of serving \S+\/app\/:/,
  ],
  [
    "the site behind Vercel's login",
    { siteSecret: "app-secret" },
    /Vercel asked for a login instead of serving \S+\/site\/:/,
  ],
  [
    "an app that redirects to the production one",
    {
      edit: (pages) => {
        pages["/production/"] = pages["/app/"];
        pages["/app/"] = [{ Location: "/production/" }];
      },
    },
    /\/app\/ answered without <pulpe-root/,
  ],
  [
    "a page that is not the app",
    { edit: (pages) => (pages["/app/"] = pages["/site/"]) },
    /\/app\/ answered without <pulpe-root/,
  ],
  [
    "a page that is not the site",
    { edit: (pages) => (pages["/site/"] = pages["/app/"]) },
    /\/site\/ answered without name="application-name" content="Pulpe"/,
  ],
  [
    "an app page that names no script",
    { edit: (pages) => (pages["/app/"] = [html, "<pulpe-root>"]) },
    /the app page names no main script/,
  ],
  [
    "an app page whose script is missing",
    { edit: (pages) => delete pages["/app/main-1A2B.js"] },
    /main-1A2B\.js answered without content-type: application\/javascript/,
  ],
]) {
  test(`staging smoke rejects ${name}`, async () => {
    const { status, output } = await runStagingSmoke(scenario);
    assert.notEqual(status, 0, output);
    assert.match(output, reason);
  });
}
