import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Service, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Logger } from '../logging/logger';
import type { ApplicationConfig } from './config.schema';

/**
 * config.json, written and validated by scripts/generate-config.ts at build
 * time. The accessors answer before it is loaded: the HTTP interceptors read
 * them on the very request that loads it.
 */
@Service()
export class ApplicationConfiguration {
  readonly #http = inject(HttpClient);
  readonly #logger = inject(Logger);

  readonly #config = signal<ApplicationConfig | null>(null);

  readonly supabaseUrl = computed(() => this.#config()?.supabase.url ?? '');
  readonly supabaseAnonKey = computed(
    () => this.#config()?.supabase.anonKey ?? '',
  );
  readonly backendApiUrl = computed(() => this.#config()?.backend.apiUrl ?? '');
  readonly turnstileSiteKey = computed(
    () => this.#config()?.turnstile.siteKey ?? '',
  );
  readonly environment = computed(
    () => this.#config()?.environment ?? 'development',
  );
  readonly isDevelopment = computed(() => this.environment() === 'development');
  readonly isProduction = computed(() => this.environment() === 'production');
  readonly isLocal = computed(() => this.environment() === 'local');

  readonly postHogConfig = computed(() => {
    const config = this.#config()?.postHog;
    return config
      ? { ...config, debug: config.debug || this.isDevelopment() }
      : null;
  });

  /** The app cannot start without its configuration: a failure is rethrown. */
  async initialize(): Promise<void> {
    const headers = new HttpHeaders({
      'Cache-Control': 'no-cache, no-store, max-age=0',
      Pragma: 'no-cache',
    });

    try {
      this.#config.set(
        await firstValueFrom(
          this.#http.get<ApplicationConfig>('/config.json', { headers }),
        ),
      );
    } catch (cause) {
      this.#logger.error('Error loading config.json', cause);
      throw new Error(
        'config.json is required. Run: pnpm run generate:config',
        { cause },
      );
    }
  }
}
