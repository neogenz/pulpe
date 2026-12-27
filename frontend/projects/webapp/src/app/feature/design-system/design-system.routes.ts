import { type Routes } from '@angular/router';
import { PAGE_TITLES } from '@core/routing';

export default [
  {
    path: '',
    title: PAGE_TITLES.DESIGN_SYSTEM,
    loadComponent: () => import('./design-system-page'),
  },
] satisfies Routes;
