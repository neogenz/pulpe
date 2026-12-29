import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { SEMVER_PATTERN, compareSemver } from '@common/utils/semver-compare';

const envSchema = z
  .object({
    // No default on purpose: a deployment without NODE_ENV must fail loudly at
    // boot instead of silently running in dev mode (Swagger, open CORS,
    // relaxed throttles). Every entrypoint sets it explicitly:
    // package.json scripts, Dockerfile, bunfig test preload.
    NODE_ENV: z.enum(['development', 'production', 'preview', 'test']),
    PORT: z.coerce.number().default(3000),
    SUPABASE_URL: z.url({
      protocol: /^https?$/,
      error: 'SUPABASE_URL must be a valid http(s) URL',
    }),
    SUPABASE_ANON_KEY: z
      .string()
      .min(1, { error: 'SUPABASE_ANON_KEY is required' }),
    SUPABASE_SERVICE_ROLE_KEY: z
      .string()
      .min(1, { error: 'SUPABASE_SERVICE_ROLE_KEY is required' }),
    TURNSTILE_SECRET_KEY: z
      .string()
      .min(1, { error: 'TURNSTILE_SECRET_KEY is required' }),
    ENCRYPTION_MASTER_KEY: z
      .string()
      .length(64, {
        error:
          'ENCRYPTION_MASTER_KEY must be exactly 64 hex characters (32 bytes)',
      })
      .regex(/^[0-9a-f]+$/i, {
        error: 'ENCRYPTION_MASTER_KEY must be a valid hex string',
      }),
    // MCP agent connector: the public URL bound to each opaque credential.
    MCP_RESOURCE_URL: z
      .url()
      .default('http://localhost:3000/mcp')
      .refine(
        (value) => {
          if (!URL.canParse(value)) return false;
          const url = new URL(value);
          return (
            url.pathname === '/mcp' &&
            !url.search &&
            !url.hash &&
            !url.username &&
            !url.password
          );
        },
        {
          error:
            'MCP_RESOURCE_URL must end in /mcp without credentials, query or fragment',
        },
      ),
    MCP_CONSENT_URL: z
      .url()
      .default('http://localhost:4200/mcp-consent')
      .refine(
        (value) => {
          if (!URL.canParse(value)) return false;
          const url = new URL(value);
          return !url.search && !url.hash && !url.username && !url.password;
        },
        {
          error:
            'MCP_CONSENT_URL must not contain credentials, query or fragment',
        },
      ),
    // Both absent keeps MCP disabled without disrupting ordinary Pulpe sessions.
    MCP_UPSTREAM_CLIENT_ID: z.uuid().optional(),
    MCP_UPSTREAM_CLIENT_SECRET: z.string().min(1).optional(),
    // Wraps each agent connection's vault key at rest. Distinct from the
    // master key so rotating one never exposes the other. Only MCP reads it,
    // so a local stack without MCP boots without it (required below otherwise).
    MCP_WRAPPING_KEY: z
      .string()
      .length(64, {
        error: 'MCP_WRAPPING_KEY must be exactly 64 hex characters (32 bytes)',
      })
      .regex(/^[0-9a-f]+$/i, {
        error: 'MCP_WRAPPING_KEY must be a valid hex string',
      })
      .optional(),
    CORS_ORIGIN: z.string().optional(),
    DEBUG_HTTP_FULL: z.string().optional(),
    RAILWAY_ENVIRONMENT_NAME: z.string().optional(),
    MAINTENANCE_MODE: z.string().optional(),
    IP_BLACKLIST: z.string().optional(),

    // PostHog person deletion (RGPD Art. 17). Requires a Personal API Key
    // with `person:write` scope — NOT a project key (PostHog rejects project
    // keys for person deletion).
    POSTHOG_API_KEY: z.string().optional(),
    POSTHOG_PROJECT_ID: z
      .string()
      .regex(/^\d+$/, {
        error: 'POSTHOG_PROJECT_ID must be a positive integer',
      })
      .optional(),
    POSTHOG_HOST: z
      .string()
      .regex(/^https:\/\/[^/]+$/, {
        error:
          'POSTHOG_HOST must be HTTPS with no trailing slash or path (e.g. https://eu.posthog.com)',
      })
      .optional(),

    // Public project token (`phc_...`, same as the web app) for backend error
    // tracking. Absent: errors are only logged.
    POSTHOG_PROJECT_TOKEN: z.string().optional(),
    // Opens a Linear ticket per user suggestion. Production only; absent:
    // the message is stored without a ticket.
    LINEAR_API_KEY: z.string().optional(),

    // Force-update gate (consumed by GET /api/v1/app/version)
    MIN_IOS_VERSION: z.string().regex(SEMVER_PATTERN).default('1.0.0'),
    // Fallback only: `IosVersionGateService` publishes the version the App
    // Store actually serves and never goes below this value. No `MIN <= LATEST`
    // refine on purpose — the floor is clamped at request time against the
    // downloadable version, so `MIN_IOS_VERSION` can be raised before Apple
    // finishes the rollout instead of crashing the boot.
    LATEST_IOS_VERSION: z.string().regex(SEMVER_PATTERN).default('1.0.0'),
    IOS_STORE_URL: z.url().default('https://apps.apple.com/app/id6758464920'),
    MIN_WEB_VERSION: z.string().regex(SEMVER_PATTERN).default('0.0.1'),
    // No public Play Store lookup counterpart to `IosVersionGateService`, so
    // Android keeps its published version in deployment configuration.
    MIN_ANDROID_VERSION: z.string().regex(SEMVER_PATTERN).default('0.0.1'),
    LATEST_ANDROID_VERSION: z.string().regex(SEMVER_PATTERN).default('0.0.1'),
    ANDROID_STORE_URL: z
      .url()
      .default(
        'https://play.google.com/store/apps/details?id=app.pulpe.android',
      ),
  })
  .strip()
  .superRefine((env, context) => {
    if (!!env.MCP_UPSTREAM_CLIENT_ID !== !!env.MCP_UPSTREAM_CLIENT_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['MCP_UPSTREAM_CLIENT_SECRET'],
        message:
          'MCP upstream client ID and secret must be configured together',
      });
    }
    if (
      !env.MCP_WRAPPING_KEY &&
      (!!env.MCP_UPSTREAM_CLIENT_ID ||
        isProductionLike(env.NODE_ENV, env.RAILWAY_ENVIRONMENT_NAME))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['MCP_WRAPPING_KEY'],
        message:
          'MCP_WRAPPING_KEY is required when MCP is configured or in production',
      });
    }
    for (const field of ['MCP_RESOURCE_URL', 'MCP_CONSENT_URL'] as const) {
      if (!URL.canParse(env[field])) continue;
      const url = new URL(env[field]);
      const localHttp =
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname);
      if (
        url.protocol !== 'https:' &&
        (!localHttp ||
          (!!env.MCP_UPSTREAM_CLIENT_ID &&
            isProductionLike(env.NODE_ENV, env.RAILWAY_ENVIRONMENT_NAME)))
      ) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message:
            'MCP URLs must use HTTPS, except loopback in local development',
        });
      }
    }
  })
  .refine(
    (env) =>
      compareSemver(env.MIN_ANDROID_VERSION, env.LATEST_ANDROID_VERSION) <= 0,
    {
      message: 'LATEST_ANDROID_VERSION must be >= MIN_ANDROID_VERSION',
      path: ['LATEST_ANDROID_VERSION'],
    },
  );

export type Environment = z.infer<typeof envSchema>;

// Configuration validation function for NestJS ConfigModule
export function validateConfig(config: Record<string, unknown>): Environment {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    throw new Error(
      `Environment validation failed:\n${result.error.issues
        .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
        .join('\n')}`,
    );
  }

  return result.data;
}

const PRODUCTION_LIKE_ENVIRONMENTS = ['production', 'preview'] as const;

type ProductionLike = (typeof PRODUCTION_LIKE_ENVIRONMENTS)[number];

export const isProductionLike = (
  nodeEnv?: string,
  railwayEnvironmentName?: string,
): boolean =>
  [nodeEnv, railwayEnvironmentName].some((value) =>
    PRODUCTION_LIKE_ENVIRONMENTS.includes(
      value?.trim().toLowerCase() as ProductionLike,
    ),
  );

export const isProductionLikeConfig = (config: ConfigService): boolean =>
  isProductionLike(
    config.get<string>('NODE_ENV'),
    config.get<string>('RAILWAY_ENVIRONMENT_NAME'),
  );

interface HttpLoggingEnvironment {
  readonly NODE_ENV?: string;
  readonly DEBUG_HTTP_FULL?: string;
  readonly RAILWAY_ENVIRONMENT_NAME?: string;
}

export interface HttpLoggingDecision {
  readonly mode: 'standard' | 'detailed';
  readonly productionLocked: boolean;
}

export function resolveHttpLoggingDecision(
  environment: HttpLoggingEnvironment,
): HttpLoggingDecision {
  const debugRequested =
    environment.DEBUG_HTTP_FULL?.trim().toLowerCase() === 'true';
  const productionLocked = [
    environment.NODE_ENV,
    environment.RAILWAY_ENVIRONMENT_NAME,
  ].some((value) => value?.trim().toLowerCase() === 'production');
  const supportsDetailedLogs =
    environment.NODE_ENV === 'development' ||
    environment.NODE_ENV === 'preview';

  return {
    mode:
      debugRequested && supportsDetailedLogs && !productionLocked
        ? 'detailed'
        : 'standard',
    productionLocked: debugRequested && productionLocked,
  };
}

export const httpLoggingDecisionOf = (
  config: ConfigService,
): HttpLoggingDecision =>
  resolveHttpLoggingDecision({
    NODE_ENV: config.get<string>('NODE_ENV'),
    DEBUG_HTTP_FULL: config.get<string>('DEBUG_HTTP_FULL'),
    RAILWAY_ENVIRONMENT_NAME: config.get<string>('RAILWAY_ENVIRONMENT_NAME'),
  });
