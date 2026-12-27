import { type Routes } from '@angular/router';
import { PAGE_TITLES } from '@core/routing';
import { DashboardStore } from './services/dashboard-store';

export default [
  {
    path: '',
    providers: [DashboardStore],
    children: [
      {
        path: '',
        title: PAGE_TITLES.DASHBOARD_MONTH,
        loadComponent: () => import('./current-month'),
      },
    ],
  },
] satisfies Routes;
