import { Service, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { DEFAULT_LOCALE, type ApiErrorCode } from 'pulpe-shared';
import { isApiError } from './api-error';

/** Keys of the texts one screen wants for a code or a status; `other` covers the rest. */
type ScreenTexts = Readonly<
  Partial<Record<ApiErrorCode | number | 'other', string>>
>;

@Service()
export class ApiErrorLocalizer {
  readonly #transloco = inject(TranslocoService);

  /**
   * Takes whatever a catch block holds. The catalogs keep the text of a code
   * under the code itself: `apiError.ERR_BUDGET_NOT_FOUND`.
   */
  localizeApiError(error: unknown, screenTexts: ScreenTexts = {}): string {
    const { code, status } = isApiError(error) ? error : {};
    const screenKey =
      screenTexts[code as ApiErrorCode] ??
      screenTexts[status as number] ??
      screenTexts.other;
    if (screenKey) return this.#transloco.translate(screenKey);
    if (status === 429)
      return this.#transloco.translate('apiError.rateLimited');

    const key = `apiError.${code}`;
    const hasText = key in this.#transloco.getTranslation(DEFAULT_LOCALE);
    return this.#transloco.translate(hasText ? key : 'apiError.generic');
  }
}
