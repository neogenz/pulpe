import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from 'pulpe-shared';

// eslint-disable-next-line boundaries/no-unknown -- root product metadata, not an app layer import
import productPackage from '../../../../../../../package.json';
import { LATEST_RELEASE, SILENT_RELEASE } from './whats-new-releases';

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;
// Read rather than imported: the spec is bundled by esbuild, which has no
// loader for `.md`. `process.cwd()` is the frontend project root under `ng test`.
const frontendChangelog = readFileSync(
  resolve(process.cwd(), 'CHANGELOG.md'),
  'utf8',
);
const changelogLines: readonly string[] = frontendChangelog.split(/\r?\n/);

describe('webapp release data', () => {
  it('announces the current product version or says why it stays silent', () => {
    const { version } = productPackage;
    if (LATEST_RELEASE.version === version) {
      expect(SILENT_RELEASE).toBeNull();
      return;
    }

    expect(SILENT_RELEASE?.version).toBe(version);
    expect(SILENT_RELEASE?.reason.trim()).toBeTruthy();
    expect(
      changelogLines.filter((line) => line === `## ${version}`),
      'A silent version needs exactly one frontend changelog heading',
    ).toHaveLength(1);
  });

  it('keeps the displayed release version valid', () => {
    expect(LATEST_RELEASE.version).toMatch(SEMVER_PATTERN);
  });

  it('keeps one non-empty feature list for every product locale', () => {
    expect(Object.keys(LATEST_RELEASE.features).sort()).toEqual(
      [...SUPPORTED_LOCALES].sort(),
    );

    const itemCounts = SUPPORTED_LOCALES.map((locale) => {
      const features = LATEST_RELEASE.features[locale];
      expect(features.every((feature) => feature.trim().length > 0)).toBe(true);
      return features.length;
    });
    expect(new Set(itemCounts).size).toBe(1);
  });
});
