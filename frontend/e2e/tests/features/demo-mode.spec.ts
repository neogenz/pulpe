import { test, expect } from '../../fixtures/test-fixtures';
import { setupAuthBypass } from '../../utils/auth-bypass';

test.describe('Demo Mode', () => {
  test.describe.configure({ mode: 'parallel' });

  /**
   * Issue #308: Demo mode should bypass vault code setup
   *
   * Verifies that demo users are not redirected to vault code screens
   * (setup-vault-code or enter-vault-code) even without vaultCodeConfigured.
   */
  test('should bypass vault code setup screen (issue #308)', async ({
    page,
  }) => {
    // Setup auth bypass WITHOUT vaultCodeConfigured (simulates a new user)
    await setupAuthBypass(page, {
      vaultCodeConfigured: false,
      isDemo: true,
    });

    // Navigate to dashboard
    await page.goto('/dashboard', {
      waitUntil: 'domcontentloaded',
      timeout: 15000,
    });

    // Should NOT be redirected to vault code pages
    await expect(page).not.toHaveURL(/\/setup-vault-code/);
    await expect(page).not.toHaveURL(/\/enter-vault-code/);

    // Should land on dashboard
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('should hide security section in settings for demo mode', async ({
    page,
  }) => {
    await setupAuthBypass(page, {
      vaultCodeConfigured: false,
      isDemo: true,
    });

    await page.goto('/settings', {
      waitUntil: 'domcontentloaded',
      timeout: 15000,
    });

    await expect(page.getByTestId('settings-page')).toBeVisible();
    await expect(page.getByTestId('change-password-button')).toHaveCount(0);
    await expect(page.getByTestId('generate-recovery-key-button')).toHaveCount(
      0,
    );
  });
});
