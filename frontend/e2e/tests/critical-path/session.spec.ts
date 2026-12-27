import { test, expect } from '../../fixtures/test-fixtures';
import { mockJson } from '../../utils/api';

test.describe('Signed out', () => {
  test('opens on the welcome page', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/welcome/);
    await expect(page.getByTestId('welcome-page')).toBeVisible();
  });

  test('sends a protected page to the login form, and remembers it', async ({
    page,
  }) => {
    await page.goto('/budget-templates');

    await expect(page).toHaveURL(/\/login\?returnUrl=%2Fbudget-templates$/);
    const form = page.getByTestId('login-form');
    await expect(form.getByTestId('email-input')).toBeVisible();
    await expect(form.getByTestId('password-input')).toBeVisible();
    await expect(form.getByTestId('login-submit-button')).toBeVisible();
  });
});

test.describe('Signed in', () => {
  test('stays signed in after a reload, until the logout', async ({
    authenticatedPage: page,
    currentMonthPage,
    mainLayoutPage,
  }) => {
    await currentMonthPage.goto();
    await page.reload();
    await currentMonthPage.expectPageLoaded();
    await expect(page).toHaveURL(/\/dashboard/);

    await mainLayoutPage.performLogout();
  });

  test('goes to the profile when there is no budget yet', async ({
    authenticatedPage: page,
  }) => {
    // The app also loads the list ahead, and trusts it before it asks.
    await mockJson(page, '**/api/v1/budgets', { success: true, data: [] });
    await mockJson(page, '**/api/v1/budgets/exists', { hasBudget: false });

    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/complete-profile/);
  });

  test('goes to the profile when the budget check fails', async ({
    authenticatedPage: page,
  }) => {
    await page.route('**/api/v1/budgets**', (route) =>
      route.fulfill({ status: 500, body: 'Server Error' }),
    );

    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/complete-profile/);
  });
});
