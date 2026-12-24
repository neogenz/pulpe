import { DestroyRef, effect, inject, Service, signal } from '@angular/core';

@Service()
export class LoadingIndicator {
  readonly #isLoading = signal(false);

  readonly isLoading = this.#isLoading.asReadonly();

  setLoading(loading: boolean): void {
    this.#isLoading.set(loading);
  }
}

/** Shows the top bar while `isLoading` holds, and clears it when the page goes. */
export function trackLoading(isLoading: () => boolean): void {
  const indicator = inject(LoadingIndicator);
  effect(() => indicator.setLoading(isLoading()));
  inject(DestroyRef).onDestroy(() => indicator.setLoading(false));
}
