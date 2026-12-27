#!/usr/bin/env bun
// Checks that the release being prepared matches the approved mode. The tests of the
// landing and of the webapp check the rules every release follows.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { LATEST_RELEASE } from "../../../../frontend/projects/webapp/src/app/layout/whats-new/whats-new-releases";
import releases from "../../../../landing/data/releases.json";
import productPackage from "../../../../package.json";

const [version, mode, iosVersion] = process.argv.slice(2);
assert(
  ["none", "notes", "silent", "build", "skip"].includes(mode),
  "Usage: validate-whats-new-release.ts <product-version> <none|notes|silent|build|skip> [ios-version]",
);
assert.equal(version, productPackage.version, "Root product version mismatch");

const release = releases.find((entry) => entry.version === version);
if (mode === "skip") {
  assert(!release, "Skipped release leaked to landing");
} else {
  assert(release, "Expected one landing release entry");
  assert.equal(
    release.githubUrl,
    `https://github.com/neogenz/pulpe/releases/tag/v${version}`,
    "Landing GitHub URL mismatch",
  );
  assert.equal(
    release.iosVersion,
    mode === "notes" || mode === "silent" ? iosVersion : undefined,
    `Landing iOS version does not match the ${mode} mode`,
  );
  assert.equal(
    release.iosSilence !== undefined,
    mode === "silent",
    `Landing iosSilence does not match the ${mode} mode`,
  );
  if (mode !== "none") {
    const projectYml = readFileSync(
      new URL("../../../../ios/project.yml", import.meta.url),
      "utf8",
    );
    assert.equal(
      projectYml.match(/MARKETING_VERSION:\s*["']?(\d+\.\d+\.\d+)/)?.[1],
      iosVersion,
      "ios/project.yml version mismatch",
    );
  }
}

assert(
  LATEST_RELEASE.version !== version || release?.platforms.includes("web"),
  `Webapp toast ${version} has no web scope`,
);
const toastItems = LATEST_RELEASE.features.fr.length;
assert(
  toastItems >= 1 && toastItems <= 4,
  "Webapp toast must contain 1–4 items",
);

console.log(`Validated What's New release ${version}: ${mode}`);
