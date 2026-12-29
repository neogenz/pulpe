import { test, expect } from '../../fixtures/test-fixtures';

test.describe('Settings of a user who only signs in with Google', () => {
  test.use({ auth: { provider: 'google' } });

  test('offers no password change', async ({
    authenticatedPage: page,
    settingsPage,
  }) => {
    await settingsPage.goto();

    await expect(page.getByTestId('change-password-button')).toHaveCount(0);
    await expect(
      page.getByTestId('generate-recovery-key-button'),
    ).toBeVisible();
  });

  test('asks for the PIN, not a password, to delete the account', async ({
    authenticatedPage: page,
    settingsPage,
  }) => {
    await settingsPage.goto();

    await page.getByTestId('delete-account-button').click();
    const dialog = page.getByRole('dialog', { name: 'Supprimer ton compte' });
    await expect(
      dialog.getByRole('button', { name: 'Fermer', exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByTestId('delete-confirm-vault-code-input'),
    ).toBeVisible();
    await expect(
      dialog.getByTestId('delete-confirm-password-input'),
    ).toHaveCount(0);
  });
});
