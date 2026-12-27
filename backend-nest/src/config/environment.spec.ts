import { describe, expect, it } from 'bun:test';
import {
  isProductionLike,
  resolveHttpLoggingDecision,
  validateConfig,
} from './environment';

const validEnv = (overrides: Record<string, string | undefined> = {}) => ({
  NODE_ENV: 'production',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
  TURNSTILE_SECRET_KEY: 'turnstile-key',
  ENCRYPTION_MASTER_KEY: '0123456789abcdef'.repeat(4),
  MCP_WRAPPING_KEY: 'fedcba9876543210'.repeat(4),
  MCP_RESOURCE_URL: 'https://api.example/mcp',
  MCP_CONSENT_URL: 'https://app.example/mcp-consent',
  ...overrides,
});
const MCP_CLIENT = {
  MCP_UPSTREAM_CLIENT_ID: '10000000-0000-4000-8000-000000000001',
  MCP_UPSTREAM_CLIENT_SECRET: 'test-private-secret',
};
const LOCAL_MCP_URLS = {
  MCP_RESOURCE_URL: undefined,
  MCP_CONSENT_URL: undefined,
};

describe('validateConfig', () => {
  it.each(['development', 'production', 'preview', 'test'])(
    'boots in %s',
    (nodeEnv) => {
      expect(
        validateConfig(validEnv({ NODE_ENV: nodeEnv })).NODE_ENV as string,
      ).toBe(nodeEnv);
    },
  );

  it.each([
    ['NODE_ENV', undefined],
    ['NODE_ENV', 'staging'],
    ['SUPABASE_URL', undefined],
    ['SUPABASE_URL', 'x.supabase.co'],
    ['SUPABASE_URL', 'localhost:54321'],
    ['SUPABASE_ANON_KEY', undefined],
    ['TURNSTILE_SECRET_KEY', undefined],
    ['ENCRYPTION_MASTER_KEY', undefined],
    ['ENCRYPTION_MASTER_KEY', 'a1'.repeat(16)],
    ['ENCRYPTION_MASTER_KEY', 'zz'.repeat(32)],
    ['MCP_WRAPPING_KEY', 'abcd'],
    ['POSTHOG_HOST', 'not-a-url'],
    ['POSTHOG_HOST', 'http://eu.posthog.com'],
    ['POSTHOG_HOST', 'https://eu.posthog.com/'],
    ['POSTHOG_HOST', 'https://eu.posthog.com/api'],
    ['POSTHOG_PROJECT_ID', 'abc'],
    ['MIN_IOS_VERSION', '1.0'],
  ])('refuses to boot with %s = %p, and names it', (name, value) => {
    expect(() => validateConfig(validEnv({ [name]: value }))).toThrow(
      new RegExp(`^Environment validation failed:\\n- ${name}: [^\\n]+$`),
    );
  });

  it.each(['development', 'test', 'preview', 'production'])(
    'needs the service role key in %s',
    (nodeEnv) => {
      expect(() =>
        validateConfig(
          validEnv({
            NODE_ENV: nodeEnv,
            SUPABASE_SERVICE_ROLE_KEY: undefined,
          }),
        ),
      ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    },
  );

  it('says which URL Supabase expects', () => {
    expect(() =>
      validateConfig(validEnv({ SUPABASE_URL: 'x.supabase.co' })),
    ).toThrow(/SUPABASE_URL must be a valid http/);
  });

  describe('MCP', () => {
    it.each([
      ['off, without its key', {}, { MCP_WRAPPING_KEY: undefined }],
      ['on, at local addresses', MCP_CLIENT, {}],
    ])('boots in development with MCP %s', (_case, client, change) => {
      expect(() =>
        validateConfig(
          validEnv({
            NODE_ENV: 'development',
            ...LOCAL_MCP_URLS,
            ...client,
            ...change,
          }),
        ),
      ).not.toThrow();
    });

    it('boots in production with its client and HTTPS addresses', () => {
      expect(() => validateConfig(validEnv(MCP_CLIENT))).not.toThrow();
    });

    it.each([
      [
        'a client without its secret',
        /MCP_UPSTREAM_CLIENT_SECRET/,
        { ...MCP_CLIENT, MCP_UPSTREAM_CLIENT_SECRET: undefined },
      ],
      [
        'a secret without its client',
        /MCP_UPSTREAM_CLIENT_SECRET/,
        { ...MCP_CLIENT, MCP_UPSTREAM_CLIENT_ID: undefined },
      ],
      [
        'local addresses in production',
        /MCP_RESOURCE_URL: MCP URLs must use HTTPS/,
        { ...MCP_CLIENT, ...LOCAL_MCP_URLS },
      ],
      [
        'no wrapping key in development once MCP is on',
        /MCP_WRAPPING_KEY is required/,
        {
          ...MCP_CLIENT,
          NODE_ENV: 'development',
          MCP_WRAPPING_KEY: undefined,
        },
      ],
      [
        'no wrapping key in production, even with MCP off',
        /MCP_WRAPPING_KEY is required/,
        { MCP_WRAPPING_KEY: undefined },
      ],
    ])('refuses %s', (_case, reason, change) => {
      expect(() => validateConfig(validEnv(change))).toThrow(reason);
    });

    it.each([
      'not a URL',
      'http://remote.example/mcp',
      'https://user:pass@api.example/mcp',
      'https://api.example/mcp#fragment',
      'https://api.example/mcp?query=yes',
      'https://api.example/another-resource',
    ])('refuses the resource address %s', (resourceUrl) => {
      expect(() =>
        validateConfig(
          validEnv({
            ...MCP_CLIENT,
            NODE_ENV: 'test',
            MCP_RESOURCE_URL: resourceUrl,
          }),
        ),
      ).toThrow(/MCP_RESOURCE_URL/);
    });
  });

  it('keeps the PostHog variables, which are optional', () => {
    const posthog = {
      POSTHOG_API_KEY: 'phx_xxx',
      POSTHOG_PROJECT_ID: '12345',
      POSTHOG_HOST: 'https://eu.posthog.com',
    };

    expect(validateConfig(validEnv(posthog))).toMatchObject(posthog);
    expect(Object.keys(validateConfig(validEnv())).join()).not.toContain(
      'POSTHOG',
    );
  });

  describe('versions of the apps', () => {
    it('defaults to versions that force no update', () => {
      expect(validateConfig(validEnv())).toMatchObject({
        MIN_IOS_VERSION: '1.0.0',
        LATEST_IOS_VERSION: '1.0.0',
        IOS_STORE_URL: 'https://apps.apple.com/app/id6758464920',
        MIN_WEB_VERSION: '0.0.1',
        MIN_ANDROID_VERSION: '0.0.1',
        LATEST_ANDROID_VERSION: '0.0.1',
        ANDROID_STORE_URL:
          'https://play.google.com/store/apps/details?id=app.pulpe.android',
      });
    });

    it('takes the versions and stores it is given', () => {
      const given = {
        MIN_IOS_VERSION: '2.1.0',
        LATEST_IOS_VERSION: '2.3.0',
        IOS_STORE_URL: 'https://apps.apple.com/app/id1234567890',
        MIN_WEB_VERSION: '1.5.0',
        MIN_ANDROID_VERSION: '0.42.0',
        LATEST_ANDROID_VERSION: '0.43.0',
        ANDROID_STORE_URL: 'https://play.google.com/store/apps/details?id=demo',
      };

      expect(validateConfig(validEnv(given))).toMatchObject(given);
    });

    it('knows no latest web version', () => {
      expect(
        validateConfig(validEnv({ LATEST_WEB_VERSION: '99.0.0' })),
      ).not.toHaveProperty('LATEST_WEB_VERSION');
    });

    it('lets the iOS minimum be raised before the App Store rollout', () => {
      expect(() =>
        validateConfig(
          validEnv({ MIN_IOS_VERSION: '2.0.0', LATEST_IOS_VERSION: '0.1.0' }),
        ),
      ).not.toThrow();
    });

    it('refuses an Android minimum above the latest version', () => {
      const versions = (minimum: string) =>
        validEnv({
          MIN_ANDROID_VERSION: minimum,
          LATEST_ANDROID_VERSION: '0.43.0',
        });

      expect(() => validateConfig(versions('0.44.0'))).toThrow(
        /LATEST_ANDROID_VERSION/,
      );
      expect(() => validateConfig(versions('0.43.0'))).not.toThrow();
    });
  });
});

describe('isProductionLike', () => {
  it.each([
    ['production', true],
    ['preview', true],
    ['development', false],
  ])('reads the Railway environment %s', (railway, expected) => {
    expect(isProductionLike('development', railway)).toBe(expected);
  });
});

describe('resolveHttpLoggingDecision', () => {
  const STANDARD = { mode: 'standard', productionLocked: false };
  const LOCKED = { mode: 'standard', productionLocked: true };
  const DETAILED = { mode: 'detailed', productionLocked: false };

  it.each([
    ['development', undefined, 'true', DETAILED],
    ['preview', undefined, 'true', DETAILED],
    ['preview', undefined, 'false', STANDARD],
    ['test', undefined, 'true', STANDARD],
    ['production', 'preview', 'true', LOCKED],
    ['preview', 'production', 'true', LOCKED],
  ] as const)(
    'NODE_ENV %s on Railway %p with DEBUG_HTTP_FULL %s',
    (nodeEnv, railway, debug, expected) => {
      expect(
        resolveHttpLoggingDecision({
          NODE_ENV: nodeEnv,
          RAILWAY_ENVIRONMENT_NAME: railway,
          DEBUG_HTTP_FULL: debug,
        }) as object,
      ).toEqual(expected);
    },
  );
});
