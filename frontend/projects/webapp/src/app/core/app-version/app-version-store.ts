import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject, Service, signal } from '@angular/core';

import { PublicApi } from '@core/api/public-api';
import { Logger } from '@core/logging/logger';
import { appVersionResponseSchema } from 'pulpe-shared';

import { CURRENT_APP_VERSION } from './current-app-version';
import { isVersionBelow } from './version-compare';

/**
 * Force-update gate for the webapp (web analog of iOS `AppVersionStore`).
 *
 * Compares the running bundle version against the server-published
 * `web.minVersion` on startup and whenever the tab returns to the foreground:
 * `visibilitychange` for tab switches, `pageshow` for iOS Safari bfcache
 * restores (which fire no `visibilitychange`).
 *
 * A failed check changes nothing: a version-endpoint outage never bricks the
 * app, and going offline cannot dismiss an already-shown gate.
 */
@Service()
export class AppVersionStore {
  readonly #api = inject(PublicApi);
  readonly #logger = inject(Logger);
  readonly #document = inject(DOCUMENT);
  readonly #destroyRef = inject(DestroyRef);
  readonly #currentVersion = inject(CURRENT_APP_VERSION);

  readonly #isUpdateRequired = signal(false);
  readonly isUpdateRequired = this.#isUpdateRequired.asReadonly();

  readonly #onVisibilityChange = (): void => {
    if (this.#document.visibilityState === 'visible') {
      void this.check();
    }
  };

  readonly #onPageShow = (event: PageTransitionEvent): void => {
    if (event.persisted) {
      void this.check();
    }
  };

  initialize(): void {
    const win = this.#document.defaultView!;
    this.#document.addEventListener(
      'visibilitychange',
      this.#onVisibilityChange,
    );
    win.addEventListener('pageshow', this.#onPageShow);

    this.#destroyRef.onDestroy(() => {
      this.#document.removeEventListener(
        'visibilitychange',
        this.#onVisibilityChange,
      );
      win.removeEventListener('pageshow', this.#onPageShow);
    });

    void this.check();
  }

  async check(): Promise<void> {
    try {
      // The answer may be cached by the browser for 5 minutes.
      const response = await this.#api.get(
        '/app/version',
        appVersionResponseSchema,
      );
      const minVersion = response.data.web.minVersion;
      const isBelow = isVersionBelow(this.#currentVersion, minVersion);

      this.#isUpdateRequired.set(isBelow);

      if (isBelow) {
        this.#logger.warn('[ForceUpdate] Bundle below minimum version', {
          currentVersion: this.#currentVersion,
          minVersion,
        });
      }
    } catch (error) {
      this.#logger.warn('[ForceUpdate] Version check failed, failing open', {
        error,
      });
    }
  }
}
