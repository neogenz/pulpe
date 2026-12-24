import { inject } from '@angular/core';
import { Toasts } from '@core/toasts/toasts';

/**
 * Returns a runner for the page's writes: a refused write shows in a snackbar
 * instead of failing silently, and the runner resolves with whether it went
 * through.
 */
export function injectWriteAttempt(): (
  write: () => Promise<void>,
) => Promise<boolean> {
  const toasts = inject(Toasts);
  return async (write) => {
    try {
      await write();
      return true;
    } catch (error) {
      toasts.error(error);
      return false;
    }
  };
}
