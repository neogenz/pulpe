import { DestroyRef, inject, signal } from '@angular/core';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';

/**
 * Sends a request while its box stays open. A refusal is shown in the box and
 * keeps what was typed; `accepted` runs only once the server said yes.
 */
export function injectInPlaceSubmit<TRequest>(
  send: (request: TRequest) => Promise<void>,
  accepted: (request: TRequest) => void,
) {
  const errorLocalizer = inject(ApiErrorLocalizer);
  const destroyRef = inject(DestroyRef);
  const isSending = signal(false);
  const refusal = signal<string | null>(null);

  return {
    isSending: isSending.asReadonly(),
    refusal: refusal.asReadonly(),
    async submit(request: TRequest): Promise<void> {
      // A second submit arriving before the disabled button re-renders is dropped,
      // and so is one whose box was closed while its exchange rate was loading.
      if (isSending() || destroyRef.destroyed) return;
      isSending.set(true);
      refusal.set(null);
      try {
        await send(request);
        accepted(request);
      } catch (error) {
        refusal.set(errorLocalizer.localizeApiError(error));
      } finally {
        isSending.set(false);
      }
    },
  };
}
