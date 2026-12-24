import { inject, Service } from '@angular/core';
import { Toasts } from '@core/toasts/toasts';
import { TranslocoService } from '@jsverse/transloco';

import type { SubmitWithConversionOutcome } from './submit-with-conversion';

@Service()
export class StaleRateNotifier {
  readonly #toasts = inject(Toasts);
  readonly #transloco = inject(TranslocoService);

  notify(
    outcome: Extract<SubmitWithConversionOutcome<unknown>, { status: 'ok' }>,
  ): void {
    if (!outcome.rateInfo?.fromFallback) return;
    const date = outcome.rateInfo.cachedDate ?? '';
    this.#toasts.show(
      this.#transloco.translate('common.staleFxRate', { date }),
    );
  }
}
