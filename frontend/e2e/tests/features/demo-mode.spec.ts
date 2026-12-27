import { test, expect } from '../../fixtures/test-fixtures';

test.describe('Demo Mode', () => {
  test.describe.configure({ mode: 'parallel' });

  test.use({ auth: { isDemo: true } });

  test('opens the dashboard without asking for a PIN (issue #308)', async ({
    authenticatedPage: page,
  }) => {
    await page.goto('/dashboard');

    await expect(page.getByTestId('dashboard-page')).toBeVisible();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('hides the security section in the settings', async ({
    authenticatedPage: page,
    settingsPage,
  }) => {
    await settingsPage.goto();

    await expect(page.getByTestId('change-password-button')).toHaveCount(0);
    await expect(page.getByTestId('generate-recovery-key-button')).toHaveCount(
      0,
    );
  });
});
