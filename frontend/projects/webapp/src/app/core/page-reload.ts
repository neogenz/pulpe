import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

/**
 * Reloads the current page. Indirected through DI so tests can stub the
 * effect without touching `window.location`.
 *
 * Keep the factory minimal — anything more elaborate (cooldown, telemetry)
 * belongs in the caller, not in the token, so each consumer keeps its own
 * policy.
 */
export const PAGE_RELOAD = new InjectionToken<() => void>('PAGE_RELOAD', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.defaultView?.location.reload();
  },
});
