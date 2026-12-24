import { inject, Service } from '@angular/core';
import { REQUEST_ID_HEADER } from 'pulpe-shared';
import type { ZodType } from 'zod';
import { ApplicationConfiguration } from '../config/application-configuration';
import { NGROK_SKIP_HEADER } from '../config/ngrok.constants';

/**
 * Reads the endpoints that answer without an account. Native fetch and not
 * HttpClient, whose interceptors would send the session, redirect to the
 * maintenance page and report a failed check as an error.
 */
@Service()
export class PublicApi {
  readonly #config = inject(ApplicationConfiguration);

  async get<T>(path: string, schema: ZodType<T>): Promise<T> {
    const url = `${this.#config.backendApiUrl()}${path}`;
    const response = await fetch(url, {
      headers: {
        [REQUEST_ID_HEADER]: crypto.randomUUID(),
        ...(url.includes('ngrok') ? NGROK_SKIP_HEADER : {}),
      },
    });
    if (!response.ok) {
      throw new Error(`GET ${path} failed: ${response.status}`);
    }
    return schema.parse(await response.json());
  }
}
