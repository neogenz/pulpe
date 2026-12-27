import { test, expect } from '../../fixtures/test-fixtures';
import { mockJson, mockSupabaseUpdateUser } from '../../utils/api';
import { themeColor } from '../../utils/theme-color';

test.describe('Password Recovery', () => {
  test.describe.configure({ mode: 'parallel' });

  test('confirms that the reset email is sent', async ({ page }) => {
    await mockJson(page, '**/auth/v1/recover**', {});

    await page.goto('/forgot-password', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('email-input').fill('user@test.local');
    await page.getByTestId('forgot-password-submit-button').click();

    await expect(page.getByTestId('forgot-password-success')).toBeVisible();
  });

  test('says that the link is invalid without a session', async ({ page }) => {
    await page.goto('/reset-password', { waitUntil: 'domcontentloaded' });

    const message = page.getByTestId('invalid-link-message');
    await expect(message).toBeVisible();
    await expect(message.locator('mat-icon')).toHaveCSS(
      'color',
      await themeColor(page, '--mat-sys-error'),
    );
    await expect(
      page.getByTestId('back-to-forgot-password-button'),
    ).toBeVisible();
  });

  test('sets the new password and opens the dashboard', async ({
    authenticatedPage: page,
  }) => {
    await mockSupabaseUpdateUser(page);

    await page.goto('/reset-password', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('new-password-input').fill('new-password-123');
    await page.getByTestId('confirm-password-input').fill('new-password-123');
    await page.getByTestId('reset-password-submit-button').click();

    await expect(page).toHaveURL(/\/dashboard/);
  });
});
