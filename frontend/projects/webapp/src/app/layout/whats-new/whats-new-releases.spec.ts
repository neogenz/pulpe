import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from 'pulpe-shared';

// eslint-disable-next-line boundaries/no-unknown -- root product metadata, not an app layer import
import productPackage from '../../../../../../../package.json';
import { LATEST_RELEASE, SILENT_RELEASE } from './whats-new-releases';

const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

describe('webapp release data', () => {
  it('announces the current product version or says why it stays silent', () => {
    const { version } = productPackage;
    if (LATEST_RELEASE.version === version) {
      expect(SILENT_RELEASE).toBeNull();
      return;
    }

    expect(SILENT_RELEASE?.version).toBe(version);
    expect(SILENT_RELEASE?.reason.trim()).toBeTruthy();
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
