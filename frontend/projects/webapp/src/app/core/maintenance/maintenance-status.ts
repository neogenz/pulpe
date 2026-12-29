import { inject, Service } from '@angular/core';
import * as z from 'zod';
import { PublicApi } from '../api/public-api';

const maintenanceStatusSchema = z.object({ maintenanceMode: z.boolean() });

const REUSE_MS = 10_000;

@Service()
export class MaintenanceStatus {
  readonly #api = inject(PublicApi);
  #last: { isActive: Promise<boolean>; askedAt: number } | null = null;

  /**
   * For the guard, which runs on every top-level route: opening `/` runs it
   * twice before the first screen, so an answer is reused for 10 seconds.
   */
  isActive(): Promise<boolean> {
    return this.#last && Date.now() - this.#last.askedAt < REUSE_MS
      ? this.#last.isActive
      : this.ask();
  }

  /** Asks the server now. */
  ask(): Promise<boolean> {
    const isActive = this.#api
      .get('/maintenance/status', maintenanceStatusSchema)
      .then(({ maintenanceMode }) => maintenanceMode);
    const asked = { isActive, askedAt: Date.now() };
    this.#last = asked;
    isActive.catch(() => {
      if (this.#last === asked) this.#last = null;
    });
    return isActive;
  }
}
