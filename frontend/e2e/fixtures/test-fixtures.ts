import { test as base, type Page } from '@playwright/test';
import { VaultCodePage } from '../pages/auth/vault-code.page';
import { CurrentMonthPage } from '../pages/current-month.page';
import { BudgetTemplatesPage } from '../pages/budget-templates.page';
import { BudgetDetailsPage } from '../pages/budget-details.page';
import { SavingsGoalsPage } from '../pages/savings-goals.page';
import { MainLayoutPage } from '../pages/main-layout.page';
import { SettingsPage } from '../pages/settings.page';
import { setupMaintenanceMock } from '../utils/api';
import { setupAuthBypass, type AuthOptions } from '../utils/auth-bypass';

// Simple fixture types - only what we actually use
interface AppFixtures {
  vaultCodePage: VaultCodePage;
  currentMonthPage: CurrentMonthPage;
  budgetTemplatesPage: BudgetTemplatesPage;
  budgetDetailsPage: BudgetDetailsPage;
  savingsGoalsPage: SavingsGoalsPage;
  mainLayoutPage: MainLayoutPage;
  settingsPage: SettingsPage;
  /** Who is signed in on `authenticatedPage`: `test.use({ auth: { provider: 'google' } })`. */
  auth: AuthOptions;
  authenticatedPage: Page;
}

// Simple, direct fixture extension - KISS principle
export const test = base.extend<AppFixtures>({
  // Override base page to always mock maintenance status
  // This ensures all tests can navigate without maintenance mode blocking
  page: async ({ page }, use) => {
    await setupMaintenanceMock(page);
    await use(page);
  },

  // Page Objects - simple instantiation
  vaultCodePage: async ({ page }, use) => {
    await use(new VaultCodePage(page));
  },

  currentMonthPage: async ({ page }, use) => {
    await use(new CurrentMonthPage(page));
  },

  budgetTemplatesPage: async ({ page }, use) => {
    await use(new BudgetTemplatesPage(page));
  },

  budgetDetailsPage: async ({ page }, use) => {
    await use(new BudgetDetailsPage(page));
  },

  savingsGoalsPage: async ({ page }, use) => {
    await use(new SavingsGoalsPage(page));
  },

  mainLayoutPage: async ({ page }, use) => {
    await use(new MainLayoutPage(page));
  },

  settingsPage: async ({ page }, use) => {
    await use(new SettingsPage(page));
  },

  auth: [{}, { option: true }],

  authenticatedPage: async ({ page, auth }, use) => {
    await setupAuthBypass(page, auth);
    await use(page);
  },
});

export { expect } from '@playwright/test';
