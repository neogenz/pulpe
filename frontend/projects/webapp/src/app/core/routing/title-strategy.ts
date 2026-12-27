import { Service, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';

@Service()
export class PulpeTitleStrategy extends TitleStrategy {
  readonly #title = inject(Title);
  readonly #transloco = inject(TranslocoService);

  readonly #APP_NAME = 'Pulpe';
  readonly #SEPARATOR = ' • ';

  updateTitle(routerState: RouterStateSnapshot): void {
    const titleKey = this.buildTitle(routerState);

    if (titleKey) {
      this.setTitle(this.#transloco.translate(titleKey));
    } else {
      this.#title.setTitle(this.#APP_NAME);
    }
  }

  /**
   * Allows components to programmatically set titles while maintaining consistent format.
   * Used for dynamic titles that cannot be set via routing (e.g., from API data).
   */
  setTitle(title: string): void {
    this.#title.setTitle(`${title}${this.#SEPARATOR}${this.#APP_NAME}`);
  }
}
