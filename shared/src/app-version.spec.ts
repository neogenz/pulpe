import { describe, expect, it } from 'vitest';
import { appVersionResponseSchema } from '../schemas.js';
import { refusals } from './test-helpers.js';

const ANDROID = { minVersion: '0.43.0', latestVersion: '0.43.0' };
const IOS = { minVersion: '1.0.0', latestVersion: '1.0.0' };
const WEB = { minVersion: '0.0.1', latestVersion: '0.0.1' };

function payload(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    data: { android: ANDROID, ios: IOS, web: WEB, ...overrides },
  };
}

describe('appVersionResponseSchema', () => {
  it('should accept a well-formed payload with storeUrl', () => {
    const result = appVersionResponseSchema.safeParse(
      payload({
        android: {
          ...ANDROID,
          storeUrl:
            'https://play.google.com/store/apps/details?id=app.pulpe.android',
        },
        ios: { ...IOS, storeUrl: 'https://apps.apple.com/app/pulpe' },
      }),
    );

    expect(result.success).toBe(true);
  });

  it('should accept a payload without storeUrl', () => {
    const result = appVersionResponseSchema.safeParse(payload());

    expect(result.success).toBe(true);
  });

  it.each(['1.0', '1', 'latest', '1.0.0-beta', '1.0.0.1', ''])(
    'should reject non-semver version: %s',
    (value) => {
      expect(
        refusals(
          appVersionResponseSchema,
          payload({ ios: { minVersion: value, latestVersion: '1.0.0' } }),
        ),
      ).toEqual(['data.ios.minVersion invalid_format']);
    },
  );

  it('should reject non-URL storeUrl', () => {
    expect(
      refusals(
        appVersionResponseSchema,
        payload({ ios: { ...IOS, storeUrl: 'oops' } }),
      ),
    ).toEqual(['data.ios.storeUrl invalid_format']);
  });

  it('should reject success=false', () => {
    expect(
      refusals(appVersionResponseSchema, {
        ...payload(),
        success: false,
      }),
    ).toEqual(['success invalid_value']);
  });

  it.each(['android', 'ios', 'web'] as const)(
    'should reject a payload missing the %s platform',
    (platform) => {
      const { [platform]: _dropped, ...remaining } = payload().data;

      expect(
        refusals(appVersionResponseSchema, {
          success: true,
          data: remaining,
        }),
      ).toEqual([`data.${platform} invalid_type`]);
    },
  );
});
