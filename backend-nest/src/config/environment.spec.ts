import { describe, expect, it } from 'bun:test';
import {
  isProductionLike,
  resolveHttpLoggingDecision,
  validateConfig,
} from './environment';

describe('Environment Validation', () => {
  it('keeps only the web minimum as runtime policy', () => {
    const result = validateConfig({
      NODE_ENV: 'test',
      SUPABASE_URL: 'http://localhost:54321',
      SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
      TURNSTILE_SECRET_KEY: 'test-turnstile-key',
      ENCRYPTION_MASTER_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      MCP_WRAPPING_KEY:
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      MIN_WEB_VERSION: '0.40.0',
      LATEST_WEB_VERSION: '99.0.0',
    });

    expect(result.MIN_WEB_VERSION).toBe('0.40.0');
    expect('LATEST_WEB_VERSION' in result).toBe(false);
  });

  describe('NODE_ENV (fail-loud, no default)', () => {
    const baseConfig = {
      SUPABASE_URL: 'http://localhost:54321',
      SUPABASE_ANON_KEY: 'test-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
      TURNSTILE_SECRET_KEY: 'test-turnstile-key',
      ENCRYPTION_MASTER_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      MCP_WRAPPING_KEY:
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
    };

    it('requires a complete confidential MCP configuration and HTTPS outside local development', () => {
      const configured = {
        ...baseConfig,
        NODE_ENV: 'test',
        MCP_UPSTREAM_CLIENT_ID: '10000000-0000-4000-8000-000000000001',
        MCP_UPSTREAM_CLIENT_SECRET: 'test-private-secret',
      };
      expect(() => validateConfig(configured)).not.toThrow();
      for (const field of [
        'MCP_UPSTREAM_CLIENT_ID',
        'MCP_UPSTREAM_CLIENT_SECRET',
      ]) {
        expect(() =>
          validateConfig({ ...configured, [field]: undefined }),
        ).toThrow(/MCP_UPSTREAM/);
      }
      expect(() =>
        validateConfig({ ...configured, NODE_ENV: 'production' }),
      ).toThrow(/MCP/);
      expect(() =>
        validateConfig({
          ...configured,
          NODE_ENV: 'production',
          MCP_RESOURCE_URL: 'https://api.example/mcp',
          MCP_CONSENT_URL: 'https://app.example/mcp-consent',
        }),
      ).not.toThrow();
      for (const invalid of [
        'not a URL',
        'http://remote.example/mcp',
        'https://user:pass@api.example/mcp',
        'https://api.example/mcp#fragment',
        'https://api.example/mcp?query=yes',
        'https://api.example/another-resource',
      ]) {
        expect(() =>
          validateConfig({ ...configured, MCP_RESOURCE_URL: invalid }),
        ).toThrow(/MCP_RESOURCE_URL/);
      }
    });

    it('should boot without MCP_WRAPPING_KEY only while MCP is off outside production', () => {
      const { MCP_WRAPPING_KEY: _omitted, ...without } = baseConfig;
      expect(() =>
        validateConfig({ ...without, NODE_ENV: 'development' }),
      ).not.toThrow();
      expect(() =>
        validateConfig({
          ...without,
          NODE_ENV: 'development',
          MCP_UPSTREAM_CLIENT_ID: '10000000-0000-4000-8000-000000000001',
          MCP_UPSTREAM_CLIENT_SECRET: 'test-private-secret',
        }),
      ).toThrow(/MCP_WRAPPING_KEY/);
      expect(() =>
        validateConfig({
          ...without,
          NODE_ENV: 'production',
          MCP_RESOURCE_URL: 'https://api.example/mcp',
          MCP_CONSENT_URL: 'https://app.example/mcp-consent',
        }),
      ).toThrow(/MCP_WRAPPING_KEY/);
    });

    it('should refuse to boot when MCP_WRAPPING_KEY is mis-sized', () => {
      expect(() =>
        validateConfig({
          ...baseConfig,
          NODE_ENV: 'test',
          MCP_WRAPPING_KEY: 'abcd',
        }),
      ).toThrow(/MCP_WRAPPING_KEY/);
    });

    it('should refuse to boot when NODE_ENV is absent', () => {
      expect(() => validateConfig(baseConfig)).toThrow(/NODE_ENV/);
    });

    it('should refuse to boot on an unknown NODE_ENV value', () => {
      expect(() =>
        validateConfig({ ...baseConfig, NODE_ENV: 'staging' }),
      ).toThrow(/NODE_ENV/);
    });

    it('should accept every explicit environment', () => {
      for (const env of ['development', 'production', 'preview', 'test']) {
        expect(() =>
          validateConfig({ ...baseConfig, NODE_ENV: env }),
        ).not.toThrow();
      }
    });
  });

  describe('SUPABASE_SERVICE_ROLE_KEY', () => {
    it('should be required in all environments including development', () => {
      const config = {
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_ANON_KEY: 'test-anon-key',
        TURNSTILE_SECRET_KEY: 'test-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
        // SERVICE_ROLE_KEY omitted - should fail
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    });

    it('should be required in test environment', () => {
      const config = {
        NODE_ENV: 'test',
        SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_ANON_KEY: 'test-anon-key',
        TURNSTILE_SECRET_KEY: 'test-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
        // SERVICE_ROLE_KEY omitted - should fail
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    });

    it('should be required in production', () => {
      const config = {
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'prod-anon-key',
        TURNSTILE_SECRET_KEY: 'prod-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
        // SERVICE_ROLE_KEY omitted - should fail
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    });

    it('should be required in preview', () => {
      const config = {
        NODE_ENV: 'preview',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'preview-anon-key',
        TURNSTILE_SECRET_KEY: 'preview-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
        // SERVICE_ROLE_KEY omitted - should fail
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    });

    it('should accept SERVICE_ROLE_KEY when provided', () => {
      const config = {
        NODE_ENV: 'production',
        SUPABASE_URL: 'https://example.supabase.co',
        SUPABASE_ANON_KEY: 'prod-anon-key',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
        TURNSTILE_SECRET_KEY: 'prod-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      };

      expect(() => validateConfig(config)).not.toThrow();
    });
  });

  describe('Required variables', () => {
    it('should require SUPABASE_URL', () => {
      const config = {
        NODE_ENV: 'development',
        SUPABASE_ANON_KEY: 'test-key',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
        TURNSTILE_SECRET_KEY: 'test-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_URL/);
    });

    it('should refuse to boot when SUPABASE_URL is not an http(s) URL', () => {
      for (const url of ['x.supabase.co', 'localhost:54321']) {
        expect(() => validateConfig({ SUPABASE_URL: url })).toThrow(
          /SUPABASE_URL must be a valid http/,
        );
      }
    });

    it('should require SUPABASE_ANON_KEY', () => {
      const config = {
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
        TURNSTILE_SECRET_KEY: 'test-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_ANON_KEY/);
    });

    it('should require SUPABASE_SERVICE_ROLE_KEY', () => {
      const config = {
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_ANON_KEY: 'test-key',
        TURNSTILE_SECRET_KEY: 'test-turnstile-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      };

      expect(() => validateConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
    });

    it('should require TURNSTILE_SECRET_KEY', () => {
      const config = {
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://localhost:54321',
        SUPABASE_ANON_KEY: 'test-key',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
        ENCRYPTION_MASTER_KEY:
          '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
        MCP_WRAPPING_KEY:
          'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
      };

      expect(() => validateConfig(config)).toThrow(/TURNSTILE_SECRET_KEY/);
    });
  });

  describe('PostHog person deletion vars (optional)', () => {
    const baseConfig = {
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'prod-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      TURNSTILE_SECRET_KEY: 'prod-turnstile-key',
      ENCRYPTION_MASTER_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      MCP_WRAPPING_KEY:
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
    };

    it('should accept all three PostHog vars when set', () => {
      const config = {
        ...baseConfig,
        POSTHOG_API_KEY: 'phx_xxx',
        POSTHOG_PROJECT_ID: '12345',
        POSTHOG_HOST: 'https://eu.posthog.com',
      };

      const result = validateConfig(config);

      expect(result.POSTHOG_API_KEY).toBe('phx_xxx');
      expect(result.POSTHOG_PROJECT_ID).toBe('12345');
      expect(result.POSTHOG_HOST).toBe('https://eu.posthog.com');
    });

    it('should parse successfully when all three PostHog vars are absent', () => {
      const result = validateConfig(baseConfig);

      expect(result.POSTHOG_API_KEY).toBeUndefined();
      expect(result.POSTHOG_PROJECT_ID).toBeUndefined();
      expect(result.POSTHOG_HOST).toBeUndefined();
    });

    it('should reject POSTHOG_HOST when not a valid URL', () => {
      const config = {
        ...baseConfig,
        POSTHOG_HOST: 'not-a-url',
      };

      expect(() => validateConfig(config)).toThrow(/POSTHOG_HOST/);
    });

    it('should reject POSTHOG_HOST with http:// scheme', () => {
      const config = {
        ...baseConfig,
        POSTHOG_HOST: 'http://eu.posthog.com',
      };

      expect(() => validateConfig(config)).toThrow(/POSTHOG_HOST/);
    });

    it('should reject POSTHOG_HOST with trailing slash', () => {
      const config = {
        ...baseConfig,
        POSTHOG_HOST: 'https://eu.posthog.com/',
      };

      expect(() => validateConfig(config)).toThrow(/POSTHOG_HOST/);
    });

    it('should reject POSTHOG_HOST with path', () => {
      const config = {
        ...baseConfig,
        POSTHOG_HOST: 'https://eu.posthog.com/api',
      };

      expect(() => validateConfig(config)).toThrow(/POSTHOG_HOST/);
    });

    it('should reject POSTHOG_PROJECT_ID when not numeric', () => {
      const config = {
        ...baseConfig,
        POSTHOG_API_KEY: 'phx_xxx',
        POSTHOG_PROJECT_ID: 'abc',
        POSTHOG_HOST: 'https://eu.posthog.com',
      };

      expect(() => validateConfig(config)).toThrow(/POSTHOG_PROJECT_ID/);
    });
  });

  describe('force-update vars defaults', () => {
    const baseConfig = {
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'prod-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      TURNSTILE_SECRET_KEY: 'prod-turnstile-key',
      ENCRYPTION_MASTER_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      MCP_WRAPPING_KEY:
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
    };

    it('should apply default values when force-update vars are absent', () => {
      const result = validateConfig(baseConfig);

      expect(result.MIN_IOS_VERSION).toBe('1.0.0');
      expect(result.LATEST_IOS_VERSION).toBe('1.0.0');
      expect(result.IOS_STORE_URL).toBe(
        'https://apps.apple.com/app/id6758464920',
      );
      expect(result.MIN_WEB_VERSION).toBe('0.0.1');
      expect(result.MIN_ANDROID_VERSION).toBe('0.0.1');
      expect(result.LATEST_ANDROID_VERSION).toBe('0.0.1');
      expect(result.ANDROID_STORE_URL).toBe(
        'https://play.google.com/store/apps/details?id=app.pulpe.android',
      );
    });

    it('should use provided values over defaults when force-update vars are set', () => {
      const config = {
        ...baseConfig,
        MIN_IOS_VERSION: '2.1.0',
        LATEST_IOS_VERSION: '2.3.0',
        IOS_STORE_URL: 'https://apps.apple.com/app/id1234567890',
        MIN_WEB_VERSION: '1.5.0',
        MIN_ANDROID_VERSION: '0.42.0',
        LATEST_ANDROID_VERSION: '0.43.0',
        ANDROID_STORE_URL: 'https://play.google.com/store/apps/details?id=demo',
      };

      const result = validateConfig(config);

      expect(result.MIN_IOS_VERSION).toBe('2.1.0');
      expect(result.LATEST_IOS_VERSION).toBe('2.3.0');
      expect(result.IOS_STORE_URL).toBe(
        'https://apps.apple.com/app/id1234567890',
      );
      expect(result.MIN_WEB_VERSION).toBe('1.5.0');
      expect(result.MIN_ANDROID_VERSION).toBe('0.42.0');
      expect(result.LATEST_ANDROID_VERSION).toBe('0.43.0');
      expect(result.ANDROID_STORE_URL).toBe(
        'https://play.google.com/store/apps/details?id=demo',
      );
    });

    it('should reject force-update version vars that are not semver', () => {
      const config = {
        ...baseConfig,
        MIN_IOS_VERSION: '1.0',
      };

      expect(() => validateConfig(config)).toThrow(/MIN_IOS_VERSION/);
    });
  });

  describe('force-update version policy', () => {
    const baseConfig = {
      NODE_ENV: 'production',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'prod-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      TURNSTILE_SECRET_KEY: 'prod-turnstile-key',
      ENCRYPTION_MASTER_KEY:
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      MCP_WRAPPING_KEY:
        'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210',
    };

    it('should accept MIN_IOS_VERSION above LATEST_IOS_VERSION so the floor can be armed before the App Store rollout', () => {
      const config = {
        ...baseConfig,
        MIN_IOS_VERSION: '2.0.0',
        LATEST_IOS_VERSION: '0.1.0',
      };

      expect(() => validateConfig(config)).not.toThrow();
    });
    it('should reject when MIN_ANDROID_VERSION is above LATEST_ANDROID_VERSION', () => {
      const config = {
        ...baseConfig,
        MIN_ANDROID_VERSION: '0.44.0',
        LATEST_ANDROID_VERSION: '0.43.0',
      };

      expect(() => validateConfig(config)).toThrow(/LATEST_ANDROID_VERSION/);
    });

    it('should accept android versions when MIN is at or below LATEST', () => {
      const config = {
        ...baseConfig,
        MIN_ANDROID_VERSION: '0.43.0',
        LATEST_ANDROID_VERSION: '0.43.0',
      };

      expect(() => validateConfig(config)).not.toThrow();
    });
  });

  describe('HTTP logging mode', () => {
    it('lets either runtime signal enforce production-like safeguards', () => {
      expect(isProductionLike('development', 'production')).toBe(true);
      expect(isProductionLike('development', 'preview')).toBe(true);
      expect(isProductionLike('development', 'development')).toBe(false);
    });

    it('allows detailed logs only when development or preview opts in', () => {
      expect(
        resolveHttpLoggingDecision({
          NODE_ENV: 'development',
          DEBUG_HTTP_FULL: 'true',
        }),
      ).toEqual({
        mode: 'detailed',
        productionLocked: false,
      });
      expect(
        resolveHttpLoggingDecision({
          NODE_ENV: 'preview',
          DEBUG_HTTP_FULL: 'true',
        }),
      ).toEqual({
        mode: 'detailed',
        productionLocked: false,
      });
    });

    it('forces standard logs when either production signal is present', () => {
      for (const config of [
        {
          NODE_ENV: 'production',
          RAILWAY_ENVIRONMENT_NAME: 'preview',
          DEBUG_HTTP_FULL: 'true',
        },
        {
          NODE_ENV: 'preview',
          RAILWAY_ENVIRONMENT_NAME: 'production',
          DEBUG_HTTP_FULL: 'true',
        },
      ]) {
        expect(resolveHttpLoggingDecision(config)).toEqual({
          mode: 'standard',
          productionLocked: true,
        });
      }
    });

    it('keeps standard logs by default and in tests', () => {
      expect(
        resolveHttpLoggingDecision({
          NODE_ENV: 'preview',
          DEBUG_HTTP_FULL: 'false',
        }).mode,
      ).toBe('standard');
      expect(
        resolveHttpLoggingDecision({
          NODE_ENV: 'test',
          DEBUG_HTTP_FULL: 'true',
        }).mode,
      ).toBe('standard');
    });
  });
});
