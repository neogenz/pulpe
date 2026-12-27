import { DOCUMENT } from '@angular/common';
import { inject, InjectionToken } from '@angular/core';

import { PAGE_RELOAD } from '../page-reload';
import { ROUTES } from '../routing/routes-constants';

/**
 * How every signed-in page is left at sign-out: a full page load, so nothing
 * the account had in memory reaches the next one.
 */
export const OPEN_LOGIN_PAGE = new InjectionToken<
  (queryParams?: Record<string, string>) => void
>('OPEN_LOGIN_PAGE', {
  providedIn: 'root',
  factory: () => {
    const window = inject(DOCUMENT).defaultView!;
    const reload = inject(PAGE_RELOAD);

    return (queryParams) => {
      // The Back button can bring this very page back from the browser's cache,
      // amounts included.
      window.addEventListener('pageshow', (event) => {
        if (event.persisted) reload();
      });
      const query = queryParams ? `?${new URLSearchParams(queryParams)}` : '';
      window.location.href = `/${ROUTES.LOGIN}${query}`;
    };
  },
});
