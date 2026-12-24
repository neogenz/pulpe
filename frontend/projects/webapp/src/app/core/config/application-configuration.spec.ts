import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '../logging/logger';
import { ApplicationConfiguration } from './application-configuration';
import type { ApplicationConfig } from './config.schema';

const CONFIG: ApplicationConfig = {
  supabase: { url: 'http://localhost:54321', anonKey: 'mock.anon.key' },
  backend: { apiUrl: 'http://localhost:3000/api/v1' },
  postHog: {
    apiKey: `phc_${'a'.repeat(40)}`,
    host: '/ph',
    enabled: true,
    capturePageviews: true,
    capturePageleaves: true,
    sessionRecording: { enabled: true, maskInputs: true, sampleRate: 0.1 },
    debug: false,
  },
  turnstile: { siteKey: '0x4AAAAAAB46FJOy2Xtrp9V6' },
  environment: 'local',
};

describe('ApplicationConfiguration', () => {
  let service: ApplicationConfiguration;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Logger, useValue: { error: vi.fn() } },
      ],
    });
    service = TestBed.inject(ApplicationConfiguration);
    http = TestBed.inject(HttpTestingController);
  });

  async function load(config: ApplicationConfig): Promise<void> {
    const loaded = service.initialize();
    http.expectOne('/config.json').flush(config);
    await loaded;
  }

  function expectNothingLoaded(): void {
    expect(service.supabaseUrl()).toBe('');
    expect(service.supabaseAnonKey()).toBe('');
    expect(service.backendApiUrl()).toBe('');
    expect(service.turnstileSiteKey()).toBe('');
    expect(service.environment()).toBe('development');
    expect(service.postHogConfig()).toBeNull();
  }

  it('should answer empty values until config.json is loaded', () => {
    expectNothingLoaded();
  });

  it('should expose config.json once loaded', async () => {
    await load(CONFIG);

    expect(service.supabaseUrl()).toBe(CONFIG.supabase.url);
    expect(service.supabaseAnonKey()).toBe(CONFIG.supabase.anonKey);
    expect(service.backendApiUrl()).toBe(CONFIG.backend.apiUrl);
    expect(service.turnstileSiteKey()).toBe(CONFIG.turnstile.siteKey);
    expect(service.postHogConfig()).toEqual(CONFIG.postHog);
  });

  it('should ask for a fresh config.json', () => {
    void service.initialize();

    const { headers } = http.expectOne('/config.json').request;
    expect(headers.get('Cache-Control')).toBe('no-cache, no-store, max-age=0');
    expect(headers.get('Pragma')).toBe('no-cache');
  });

  it.each([
    ['development', true, false, false],
    ['production', false, true, false],
    ['local', false, false, true],
    ['preview', false, false, false],
  ] as const)(
    'should tell which environment %s is',
    async (environment, isDevelopment, isProduction, isLocal) => {
      await load({ ...CONFIG, environment });

      expect(service.isDevelopment()).toBe(isDevelopment);
      expect(service.isProduction()).toBe(isProduction);
      expect(service.isLocal()).toBe(isLocal);
      expect(service.postHogConfig()?.debug).toBe(isDevelopment);
    },
  );

  it('should stop the app when config.json cannot be loaded', async () => {
    const loaded = service.initialize();
    http.expectOne('/config.json').error(new ProgressEvent('Network error'));

    await expect(loaded).rejects.toThrow('config.json is required');
    expectNothingLoaded();
  });
});
