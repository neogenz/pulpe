import { test, expect } from '../../fixtures/test-fixtures';
import { mockJson, mockSupabaseUpdateUser } from '../../utils/api';

test('changes the password without a new recovery key', async ({
  authenticatedPage: page,
  settingsPage,
}) => {
  await mockJson(page, '**/auth/v1/token**', {
    access_token: 'e2e-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    refresh_token: 'e2e-refresh-token',
    user: { id: 'e2e-user-id', email: 'e2e-user@test.local' },
  });
  await mockSupabaseUpdateUser(page);

  await settingsPage.goto();
  await page.getByTestId('change-password-button').click();
  const dialog = page.getByRole('dialog', { name: 'Modifier le mot de passe' });
  const currentPassword = dialog.getByTestId('current-password-input');
  const newPassword = dialog.getByTestId('new-password-input');

  // The dialog moves the focus once it is open, which can swallow a first fill.
  await expect(async () => {
    await currentPassword.fill('current-password');
    await newPassword.fill('new-password-123');
    await expect(currentPassword).toHaveValue('current-password');
    await expect(newPassword).toHaveValue('new-password-123');
  }).toPass();
  await expect(dialog.getByTestId('submit-password-button')).toBeEnabled();
  await newPassword.press('Enter');

  await expect(page.locator('simple-snack-bar')).toContainText(
    'Mot de passe modifié',
  );
  await expect(page.getByTestId('recovery-key-dialog')).toHaveCount(0);
});
