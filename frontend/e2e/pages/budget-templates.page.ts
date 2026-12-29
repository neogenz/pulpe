import { Page, expect } from '@playwright/test';

export class BudgetTemplatesPage {
  constructor(private page: Page) {}

  async goto() {
    await this.page.goto('/budget-templates');
    await this.expectPageLoaded();
  }

  async expectPageLoaded() {
    await expect(this.page.getByTestId('budget-templates-page')).toBeVisible();
  }
}
