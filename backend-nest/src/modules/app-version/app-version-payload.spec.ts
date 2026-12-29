import { describe, it, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createMockConfigService } from '@/test/test-mocks';
import { buildAppVersionResponse } from './app-version-payload';
import type { IosVersionGate } from './ios-version-gate.service';

const IOS_VERSIONS: IosVersionGate = {
  minVersion: '1.0.0',
  latestVersion: '1.0.2',
};
const PRODUCT_VERSION = (
  JSON.parse(
    readFileSync(join(__dirname, '../../../package.json'), 'utf8'),
  ) as {
    version: string;
  }
).version;

const build = (
  variables: Record<string, string> = {},
  iosVersions: IosVersionGate = IOS_VERSIONS,
) =>
  buildAppVersionResponse(
    createMockConfigService({
      IOS_STORE_URL: 'https://apps.apple.com/app/pulpe',
      MIN_ANDROID_VERSION: '0.42.0',
      LATEST_ANDROID_VERSION: '0.43.0',
      ANDROID_STORE_URL:
        'https://play.google.com/store/apps/details?id=app.pulpe.android',
      MIN_WEB_VERSION: '0.0.1',
      ...variables,
    }),
    iosVersions,
  );

describe('buildAppVersionResponse', () => {
  it('answers each app its minimum, its latest version and its store', () => {
    expect(build()).toEqual({
      success: true,
      data: {
        ios: {
          ...IOS_VERSIONS,
          storeUrl: 'https://apps.apple.com/app/pulpe',
        },
        web: { minVersion: '0.0.1', latestVersion: PRODUCT_VERSION },
        android: {
          minVersion: '0.42.0',
          latestVersion: '0.43.0',
          storeUrl:
            'https://play.google.com/store/apps/details?id=app.pulpe.android',
        },
      },
    });
  });

  it('keeps the configured web minimum across an artifact rollback', () => {
    expect(build({ MIN_WEB_VERSION: '99.0.0' }).data.web).toEqual({
      minVersion: '99.0.0',
      latestVersion: PRODUCT_VERSION,
    });
  });

  it.each([
    ['android', 'storeUrl', { ANDROID_STORE_URL: 'not-a-url' }, IOS_VERSIONS],
    ['ios', 'storeUrl', { IOS_STORE_URL: 'not-a-url' }, IOS_VERSIONS],
    ['ios', 'minVersion', {}, { ...IOS_VERSIONS, minVersion: 'latest' }],
  ])('refuses a malformed %s %s', (app, field, variables, iosVersions) => {
    expect(() => build(variables, iosVersions)).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ path: ['data', app, field] })],
      }),
    );
  });
});
