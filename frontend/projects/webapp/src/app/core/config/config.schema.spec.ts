import { describe, expect, it } from 'vitest';
import { EnvSchema, envToConfig } from './config.schema';

const validEnv = {
  PUBLIC_ENVIRONMENT: 'local',
  PUBLIC_SUPABASE_URL: 'http://localhost:54321',
  PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_test',
  PUBLIC_BACKEND_API_URL: 'http://localhost:3000/api/v1',
  PUBLIC_POSTHOG_API_KEY: `phc_${'x'.repeat(36)}`,
  PUBLIC_POSTHOG_HOST: 'https://eu.i.posthog.com',
  PUBLIC_POSTHOG_ENABLED: 'false',
  PUBLIC_POSTHOG_CAPTURE_PAGEVIEWS: 'true',
  PUBLIC_POSTHOG_CAPTURE_PAGELEAVES: 'true',
  PUBLIC_POSTHOG_SESSION_RECORDING_ENABLED: 'false',
  PUBLIC_POSTHOG_MASK_INPUTS: 'true',
  PUBLIC_POSTHOG_SAMPLE_RATE: '0.1',
  PUBLIC_POSTHOG_DEBUG: 'false',
  PUBLIC_TURNSTILE_SITE_KEY: '0x4AAAAAAB46FJOy2Xtrp9V6',
} as const;

const accepts = (patch: Partial<Record<keyof typeof validEnv, string>>) =>
  EnvSchema.safeParse({ ...validEnv, ...patch }).success;

describe('EnvSchema', () => {
  it('accepts the documented local and production formats', () => {
    expect(accepts({})).toBe(true);
    expect(
      accepts({
        PUBLIC_ENVIRONMENT: 'production',
        PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
        PUBLIC_SUPABASE_ANON_KEY: 'header.payload.signature',
        PUBLIC_BACKEND_API_URL: 'https://api.pulpe.app/api/v1',
        PUBLIC_POSTHOG_HOST: '/ph',
        PUBLIC_POSTHOG_ENABLED: 'true',
      }),
    ).toBe(true);
  });

  it('turns the variables into the types the app reads', () => {
    expect(envToConfig(EnvSchema.parse(validEnv)).postHog).toMatchObject({
      enabled: false,
      capturePageleaves: true,
      sessionRecording: { enabled: false, maskInputs: true, sampleRate: 0.1 },
    });
  });

  it.each(Object.keys(validEnv))('requires %s', (name) => {
    expect(accepts({ [name]: undefined })).toBe(false);
    expect(accepts({ [name]: '' })).toBe(false);
  });

  it.each([
    ['PUBLIC_ENVIRONMENT', 'staging'],
    // Looks like Supabase, belongs to someone else
    ['PUBLIC_SUPABASE_URL', 'https://project.supabase.co.attacker.example'],
    ['PUBLIC_SUPABASE_URL', 'https://attacker.example/?next=supabase.co'],
    ['PUBLIC_SUPABASE_ANON_KEY', 'not-a-jwt'],
    // The API path only appears in the query
    ['PUBLIC_BACKEND_API_URL', 'https://attacker.example/?next=/api/v1'],
    ['PUBLIC_POSTHOG_API_KEY', `phc_${'x'.repeat(35)}`],
    ['PUBLIC_POSTHOG_API_KEY', 'x'.repeat(40)],
    ['PUBLIC_POSTHOG_HOST', 'https://posthog.com.attacker.example'],
    ['PUBLIC_POSTHOG_HOST', '//attacker.example/ph'],
    ['PUBLIC_POSTHOG_HOST', '/\t/attacker.example/ph'],
    ['PUBLIC_POSTHOG_HOST', '/\n/attacker.example/ph'],
    ['PUBLIC_POSTHOG_ENABLED', 'yes'],
    ['PUBLIC_POSTHOG_SAMPLE_RATE', '1.5'],
    ['PUBLIC_POSTHOG_SAMPLE_RATE', 'often'],
    ['PUBLIC_TURNSTILE_SITE_KEY', 'too-short'],
  ])('refuses %s=%s', (name, value) => {
    expect(accepts({ [name]: value })).toBe(false);
  });
});
