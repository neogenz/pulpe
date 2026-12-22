import { inject, Service } from '@angular/core';
import {
  suggestionCreateSchema,
  type SuggestionCategory,
  type SuggestionCreate,
} from 'pulpe-shared';
import { firstValueFrom } from 'rxjs';

import { ApiClient } from '@core/api/api-client';
import { CURRENT_APP_VERSION } from '@core/app-version/current-app-version';

@Service()
export class SuggestionApi {
  readonly #api = inject(ApiClient);
  readonly #appVersion = inject(CURRENT_APP_VERSION);

  send(suggestion: {
    category?: SuggestionCategory;
    message: string;
    screen: string;
  }): Promise<void> {
    return firstValueFrom(
      this.#api.postVoid$<SuggestionCreate>(
        '/suggestions',
        { ...suggestion, platform: 'web', appVersion: this.#appVersion },
        suggestionCreateSchema,
      ),
    );
  }
}
