#!/usr/bin/env node

const { execSync } = require("child_process");
const fs = require("fs");
const { version } = require("../package.json");

const DIST_DIR = "./dist/webapp/browser";

const {
  CI,
  VERCEL,
  GITHUB_ACTIONS,
  POSTHOG_PERSONAL_API_KEY: apiKey,
  POSTHOG_CLI_ENV_ID: envId,
} = process.env;
const host = process.env.POSTHOG_HOST || "https://eu.i.posthog.com";
const isCI = !!(CI || VERCEL || GITHUB_ACTIONS);

function stop(message, exitCode = 1) {
  console.error(message);
  process.exit(exitCode);
}

function posthog(command, timeout) {
  console.log(`posthog-cli sourcemap ${command}`);
  // pnpm exec, not npx: on Vercel, npx falls back to the musl build of the CLI.
  execSync(`pnpm exec posthog-cli sourcemap ${command}`, {
    stdio: isCI ? "pipe" : "inherit",
    env: {
      ...process.env,
      POSTHOG_CLI_TOKEN: apiKey,
      POSTHOG_CLI_HOST: host,
      POSTHOG_CLI_ENV_ID: envId,
    },
    timeout,
  });
}

if (!version) {
  stop("No version in package.json: PostHog could not name the release.");
}
if (!apiKey || !envId) {
  stop(
    `POSTHOG_PERSONAL_API_KEY (${apiKey ? "set" : "missing"}) and POSTHOG_CLI_ENV_ID (${envId ? "set" : "missing"}) are needed to upload source maps to PostHog.`,
    isCI ? 1 : 0,
  );
}
if (!fs.existsSync(DIST_DIR)) {
  stop(`${DIST_DIR} not found: run "pnpm build" first.`);
}
if (!fs.readdirSync(DIST_DIR).some((file) => file.endsWith(".js.map"))) {
  stop("No source map files found: check sourceMap in angular.json.");
}

try {
  console.log(`PostHog source maps of pulpe-webapp v${version}, to ${host}`);
  posthog(`inject --directory ${DIST_DIR}`, 60_000);
  posthog(
    `upload --directory ${DIST_DIR} --release-name pulpe-webapp --release-version ${version}`,
    120_000,
  );
  console.log("PostHog source maps processing completed!");
} catch (error) {
  stop(
    `PostHog source maps failed: ${error.message}\n${error.stderr ?? ""}`,
    isCI ? 1 : 0,
  );
}
