import * as z from 'zod';

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function isDomainOrSubdomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isAllowedSupabaseUrl(value: string): boolean {
  const url = parseHttpUrl(value);
  if (!url) return false;

  return (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(url.hostname) ||
    isDomainOrSubdomain(url.hostname, 'supabase.co') ||
    isDomainOrSubdomain(url.hostname, 'supabase.in')
  );
}

function isAllowedBackendUrl(value: string): boolean {
  const url = parseHttpUrl(value);
  return (
    url !== null &&
    (url.pathname === '/api' || url.pathname.startsWith('/api/'))
  );
}

function isAllowedPostHogHost(value: string): boolean {
  if (value.startsWith('/')) {
    try {
      const proxyUrl = new URL(value, 'https://relative.invalid');
      return proxyUrl.origin === 'https://relative.invalid';
    } catch {
      return false;
    }
  }

  const url = parseHttpUrl(value);
  return (
    url !== null &&
    (url.hostname === 'localhost' ||
      isDomainOrSubdomain(url.hostname, 'posthog.com') ||
      isDomainOrSubdomain(url.hostname, 'posthog.dev'))
  );
}

function isAllowedSupabaseKey(value: string): boolean {
  // A publishable key, or the older JWT anon key (header.payload.signature)
  return value.startsWith('sb_publishable_') || value.split('.').length === 3;
}

const flag = z
  .enum(['true', 'false'], { error: 'Must be "true" or "false"' })
  .transform((value) => value === 'true');

/**
 * The PUBLIC_* variables of a build. scripts/generate-config.ts refuses to
 * write config.json when one is missing or wrong, so the app trusts that file.
 */
export const EnvSchema = z.object({
  PUBLIC_ENVIRONMENT: z.enum(
    ['development', 'production', 'preview', 'local', 'test'],
    {
      error:
        "Environment must be 'development', 'production', 'preview', 'local', or 'test'",
    },
  ),
  PUBLIC_SUPABASE_URL: z.url().refine(isAllowedSupabaseUrl, {
    error:
      'URL must be a valid Supabase URL or localhost/LAN IP for development',
  }),
  PUBLIC_SUPABASE_ANON_KEY: z.string().refine(isAllowedSupabaseKey, {
    error:
      'Supabase anon key must be a valid JWT token or sb_publishable_* key',
  }),
  PUBLIC_BACKEND_API_URL: z.url().refine(isAllowedBackendUrl, {
    error: 'Backend API URL should contain an API path',
  }),
  PUBLIC_POSTHOG_API_KEY: z.string().regex(/^phc_[A-Za-z0-9_-]{36,}$/, {
    error:
      'PostHog API key must be valid format (phc_xxxxx with at least 40 characters)',
  }),
  PUBLIC_POSTHOG_HOST: z.string().refine(isAllowedPostHogHost, {
    error:
      'PostHog host must be a PostHog URL or a relative proxy path (e.g., /ph)',
  }),
  PUBLIC_POSTHOG_ENABLED: flag,
  PUBLIC_POSTHOG_CAPTURE_PAGEVIEWS: flag,
  PUBLIC_POSTHOG_CAPTURE_PAGELEAVES: flag,
  PUBLIC_POSTHOG_SESSION_RECORDING_ENABLED: flag,
  PUBLIC_POSTHOG_MASK_INPUTS: flag,
  PUBLIC_POSTHOG_SAMPLE_RATE: z
    .string()
    .transform((value) => parseFloat(value))
    .refine((rate) => rate >= 0 && rate <= 1, {
      error: 'Must be a number between 0.0 and 1.0',
    }),
  PUBLIC_POSTHOG_DEBUG: flag,
  // Cloudflare test keys start with 0x to 3x, production keys are longer.
  PUBLIC_TURNSTILE_SITE_KEY: z.string().regex(/^[0-3]x|^.{20,}$/s, {
    error: 'Turnstile site key must be valid (test key or production key)',
  }),
});

export type ApplicationConfig = ReturnType<typeof envToConfig>;

/** What config.json holds, and what the app reads. */
export function envToConfig(env: z.infer<typeof EnvSchema>) {
  return {
    supabase: {
      url: env.PUBLIC_SUPABASE_URL,
      anonKey: env.PUBLIC_SUPABASE_ANON_KEY,
    },
    backend: {
      apiUrl: env.PUBLIC_BACKEND_API_URL,
    },
    postHog: {
      apiKey: env.PUBLIC_POSTHOG_API_KEY,
      host: env.PUBLIC_POSTHOG_HOST,
      enabled: env.PUBLIC_POSTHOG_ENABLED,
      capturePageviews: env.PUBLIC_POSTHOG_CAPTURE_PAGEVIEWS,
      capturePageleaves: env.PUBLIC_POSTHOG_CAPTURE_PAGELEAVES,
      sessionRecording: {
        enabled: env.PUBLIC_POSTHOG_SESSION_RECORDING_ENABLED,
        maskInputs: env.PUBLIC_POSTHOG_MASK_INPUTS,
        sampleRate: env.PUBLIC_POSTHOG_SAMPLE_RATE,
      },
      debug: env.PUBLIC_POSTHOG_DEBUG,
    },
    turnstile: {
      siteKey: env.PUBLIC_TURNSTILE_SITE_KEY,
    },
    environment: env.PUBLIC_ENVIRONMENT,
  };
}
