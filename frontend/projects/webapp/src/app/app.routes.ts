import { isDevMode } from '@angular/core';
import { type Routes } from '@angular/router';
import { FEATURE_FLAGS } from 'pulpe-shared';
import { featureFlagGuard } from '@core/analytics';
import { publicGuard, hasBudgetGuard } from '@core/auth';
import { authGuard } from '@core/auth/auth-guard';
import { encryptionSetupGuard } from '@core/encryption';
import { maintenanceGuard } from '@core/maintenance';
import { PAGE_TITLES, ROUTES } from '@core/routing';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('@layout/auth-layout'),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: ROUTES.WELCOME,
      },
      {
        path: ROUTES.WELCOME,
        title: PAGE_TITLES.WELCOME,
        canActivate: [maintenanceGuard, publicGuard],
        loadComponent: () => import('./feature/welcome/welcome-page'),
      },
      {
        path: ROUTES.LOGIN,
        title: PAGE_TITLES.LOGIN,
        canActivate: [maintenanceGuard, publicGuard],
        loadComponent: () => import('./feature/auth/login/login'),
      },
      {
        path: ROUTES.SIGNUP,
        title: PAGE_TITLES.SIGNUP,
        canActivate: [maintenanceGuard, publicGuard],
        loadComponent: () => import('./feature/auth/signup/signup'),
      },
      {
        path: ROUTES.FORGOT_PASSWORD,
        title: PAGE_TITLES.FORGOT_PASSWORD,
        canActivate: [maintenanceGuard, publicGuard],
        loadComponent: () =>
          import('./feature/auth/forgot-password/forgot-password'),
      },
      {
        path: ROUTES.RESET_PASSWORD,
        title: PAGE_TITLES.RESET_PASSWORD,
        canActivate: [maintenanceGuard],
        loadComponent: () =>
          import('./feature/auth/reset-password/reset-password'),
      },
      {
        path: ROUTES.SETUP_VAULT_CODE,
        title: PAGE_TITLES.SETUP_VAULT_CODE,
        canActivate: [maintenanceGuard, authGuard],
        loadComponent: () =>
          import('./feature/auth/setup-vault-code/setup-vault-code'),
      },
      {
        path: ROUTES.ENTER_VAULT_CODE,
        title: PAGE_TITLES.ENTER_VAULT_CODE,
        canActivate: [maintenanceGuard, authGuard],
        loadComponent: () =>
          import('./feature/auth/enter-vault-code/enter-vault-code'),
      },
      {
        path: ROUTES.RECOVER_VAULT_CODE,
        title: PAGE_TITLES.RECOVER_VAULT_CODE,
        canActivate: [maintenanceGuard, authGuard],
        loadComponent: () =>
          import('./feature/auth/recover-vault-code/recover-vault-code'),
      },
      {
        // OAuth consent for AI agents: signed-in user, no budget required.
        path: ROUTES.MCP_CONSENT,
        title: PAGE_TITLES.MCP_CONSENT,
        canActivate: [maintenanceGuard, authGuard],
        loadComponent: () => import('./feature/auth/mcp-consent/mcp-consent'),
      },
    ],
  },
  {
    path: ROUTES.MAINTENANCE,
    title: PAGE_TITLES.MAINTENANCE,
    loadComponent: () => import('./feature/maintenance/maintenance-page'),
  },
  {
    path: ROUTES.LEGAL,
    title: PAGE_TITLES.LEGAL,
    canActivate: [maintenanceGuard],
    loadChildren: () => import('./feature/legal/legal.routes'),
  },
  {
    path: '',
    title: PAGE_TITLES.DASHBOARD,
    canActivate: [maintenanceGuard, authGuard, encryptionSetupGuard],
    loadComponent: () => import('@layout/main-layout'),
    children: [
      {
        path: '',
        redirectTo: ROUTES.DASHBOARD,
        pathMatch: 'full',
      },
      {
        path: ROUTES.COMPLETE_PROFILE,
        title: PAGE_TITLES.COMPLETE_PROFILE,
        data: {
          breadcrumb: 'pageTitle.completeProfile',
          icon: 'person_add',
          focusMode: true,
        },
        loadComponent: () =>
          import('./feature/complete-profile/complete-profile-page'),
      },
      {
        path: ROUTES.DASHBOARD,
        title: PAGE_TITLES.DASHBOARD,
        canActivate: [hasBudgetGuard],
        data: { breadcrumb: 'navigation.dashboard', icon: 'space_dashboard' },
        loadChildren: () =>
          import('./feature/current-month/current-month.routes'),
      },
      {
        path: ROUTES.BUDGET,
        title: PAGE_TITLES.BUDGET,
        canActivate: [hasBudgetGuard],
        data: { breadcrumb: 'navigation.budgets', icon: 'calendar_month' },
        loadChildren: () => import('./feature/budget/budget.routes'),
      },
      {
        path: ROUTES.BUDGET_TEMPLATES,
        title: PAGE_TITLES.BUDGET_TEMPLATES,
        canActivate: [hasBudgetGuard],
        data: { breadcrumb: 'navigation.templates', icon: 'view_quilt' },
        loadChildren: () =>
          import('./feature/budget-templates/budget-templates.routes'),
      },
      {
        path: ROUTES.SAVINGS_GOALS,
        title: PAGE_TITLES.SAVINGS_GOALS,
        canActivate: [hasBudgetGuard],
        data: { breadcrumb: 'navigation.savingsGoals', icon: 'savings' },
        loadChildren: () =>
          import('./feature/savings-goals/savings-goals.routes'),
      },
      {
        path: ROUTES.NET_WORTH,
        title: PAGE_TITLES.NET_WORTH,
        canMatch: [featureFlagGuard(FEATURE_FLAGS.NET_WORTH)],
        canActivate: [hasBudgetGuard],
        data: {
          breadcrumb: 'navigation.netWorth',
          icon: 'account_balance_wallet',
        },
        loadChildren: () => import('./feature/net-worth/net-worth.routes'),
      },
      {
        path: ROUTES.SETTINGS,
        title: PAGE_TITLES.SETTINGS,
        data: { breadcrumb: 'navigation.settings', icon: 'settings' },
        loadChildren: () => import('./feature/settings/settings.routes'),
      },
      ...(isDevMode()
        ? [
            {
              path: ROUTES.DESIGN_SYSTEM,
              title: PAGE_TITLES.DESIGN_SYSTEM,
              data: { breadcrumb: 'navigation.designSystem', icon: 'palette' },
              loadChildren: () =>
                import('./feature/design-system/design-system.routes'),
            },
          ]
        : []),
    ],
  },
  {
    path: '**',
    redirectTo: ROUTES.WELCOME,
  },
];
