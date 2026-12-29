import { type INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AppModule } from '@/app.module';
import { UserThrottlerGuard } from '@common/guards/user-throttler.guard';
import type { SupabaseEnv } from './local-supabase';

/**
 * The whole API on the local Supabase, without rate limits. The keys come from
 * the running stack, because Bun loads an .env.local that can point elsewhere.
 */
export async function startLocalApp(
  env: SupabaseEnv,
): Promise<INestApplication> {
  const config: Record<string, string> = {
    SUPABASE_URL: env.apiUrl,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    ENCRYPTION_MASTER_KEY: '11'.repeat(32),
    TURNSTILE_SECRET_KEY: 'test-turnstile-key',
    // No App Store identifier: the iOS version gate then calls no external host.
    IOS_STORE_URL: 'https://apps.apple.com/app/pulpe',
    NODE_ENV: 'test',
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideGuard(UserThrottlerGuard)
    .useValue({ canActivate: () => true })
    .overrideProvider(ConfigService)
    .useValue({
      get: (key: string, defaultValue?: unknown) =>
        config[key] ?? process.env[key] ?? defaultValue,
      getOrThrow: (key: string) => {
        const value = config[key] ?? process.env[key];
        if (value === undefined) throw new Error(`Missing config: ${key}`);
        return value;
      },
    })
    .compile();
  const app = moduleRef.createNestApplication();
  app.enableVersioning({ type: VersioningType.URI });
  app.setGlobalPrefix('api');
  return app.init();
}
