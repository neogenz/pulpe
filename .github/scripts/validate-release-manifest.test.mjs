import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { validateReleaseManifest } from "./validate-release-manifest.mjs";

const script = fileURLToPath(
  new URL("./validate-release-manifest.mjs", import.meta.url),
);

const valid = {
  productVersion: "0.49.0",
  githubReleaseNotes:
    "## v0.49.0\n\n### Nouveautés\n\n- Un budget plus clair.\n\n---\n\n[Roadmap](https://github.com/neogenz/pulpe/issues)",
};

test("accepts exact immutable GitHub release notes", () => {
  assert.deepEqual(validateReleaseManifest(valid, "0.49.0"), valid);
});

test("rejects stale or malformed release identity", () => {
  assert.throws(
    () => validateReleaseManifest(valid, "0.49.1"),
    /productVersion/,
  );
  for (const productVersion of ["01.49.0", "0.049.0", "0.49.00"]) {
    assert.throws(
      () =>
        validateReleaseManifest(
          {
            ...valid,
            productVersion,
            githubReleaseNotes: `## v${productVersion}\n`,
          },
          productVersion,
        ),
      /productVersion/,
    );
  }
  assert.throws(
    () =>
      validateReleaseManifest(
        { ...valid, githubReleaseNotes: "Notes without a version heading" },
        "0.49.0",
      ),
    /githubReleaseNotes/,
  );
});

test("rejects mutable-shape extras and oversized notes", () => {
  assert.throws(
    () => validateReleaseManifest({ ...valid, extra: true }, "0.49.0"),
    /unexpected field/,
  );
  assert.throws(
    () =>
      validateReleaseManifest(
        { ...valid, githubReleaseNotes: `## v0.49.0\n${"x".repeat(20_000)}` },
        "0.49.0",
      ),
    /githubReleaseNotes/,
  );
});

test("the command exits 0 only for the approved identity", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "pulpe-release-manifest-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, "input.json");
  writeFileSync(file, JSON.stringify(valid));
  const run = (...args) =>
    spawnSync(process.execPath, [script, "--file", file, ...args]).status;

  assert.equal(run("--product-version", "0.49.0"), 0);
  assert.notEqual(run("--product-version", "0.49.1"), 0);
  assert.notEqual(run("--product-version"), 0);
});
