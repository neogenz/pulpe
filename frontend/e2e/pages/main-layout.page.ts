import { Page, expect } from '@playwright/test';

export class MainLayoutPage {
  constructor(private page: Page) {}

  async openUserMenu() {
    await this.page.getByTestId('user-menu-trigger').click();
  }

  async performLogout() {
    await this.openUserMenu();
    await this.page.getByTestId('logout-button').click();
    await expect(this.page).toHaveURL(/\/(login|welcome)/);
  }
}
