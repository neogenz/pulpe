import { Service, inject } from '@angular/core';
import {
  MatSnackBar,
  type MatSnackBarConfig,
  type MatSnackBarRef,
  type TextOnlySnackBar,
} from '@angular/material/snack-bar';
import { TranslocoService } from '@jsverse/transloco';
import { ApiErrorLocalizer } from '@core/api/api-error-localizer';

type ToastOptions = MatSnackBarConfig & {
  /** Text of the button, "Fermer" when left out; `null` shows no button. */
  readonly action?: string | null;
};

/** For a toast that would cover the actions at the bottom of the screen. */
export const TOP_TOAST = {
  verticalPosition: 'top',
  panelClass: 'pulpe-snackbar-top',
} satisfies ToastOptions;

@Service()
export class Toasts {
  readonly #snackBar = inject(MatSnackBar);
  readonly #transloco = inject(TranslocoService);
  readonly #errorLocalizer = inject(ApiErrorLocalizer);

  show(
    message: string,
    { action, ...config }: ToastOptions = {},
  ): MatSnackBarRef<TextOnlySnackBar> {
    const label =
      action === undefined ? this.#transloco.translate('common.close') : action;
    return this.#snackBar.open(message, label ?? undefined, config);
  }

  /**
   * In the error color. Takes a ready-made text, or what a catch block holds.
   * No `panelClass`: the error color replaces it, so `ph-no-capture` would be lost.
   */
  error(error: unknown, options?: ToastOptions & { panelClass?: never }): void {
    const message =
      typeof error === 'string'
        ? error
        : this.#errorLocalizer.localizeApiError(error);
    this.show(message, { ...options, panelClass: ['pulpe-snackbar-error'] });
  }

  /** Runs a write, shows why it was refused, and tells whether it went through. */
  async attempt(write: () => Promise<unknown>): Promise<boolean> {
    try {
      await write();
      return true;
    } catch (error) {
      this.error(error);
      return false;
    }
  }
}
