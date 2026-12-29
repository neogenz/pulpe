import { test, expect } from '../../fixtures/test-fixtures';

test('regenerates the recovery key once the PIN is checked', async ({
  authenticatedPage: page,
  settingsPage,
}) => {
  await settingsPage.goto();
  await page.getByTestId('generate-recovery-key-button').click();

  await page.getByTestId('verify-vault-code-input').fill('1234');
  await page.getByTestId('submit-regenerate-button').click();

  await expect(page.getByTestId('recovery-key-dialog')).toBeVisible();
  await expect(page.getByTestId('recovery-key-display')).toContainText(
    'AAAA-BBBB-CCCC-DDDD',
  );
  await page
    .getByTestId('recovery-key-confirm-input')
    .fill('aaaa-bbbb-cccc-dddd');
  await page.getByTestId('recovery-key-confirm-button').click();

  await expect(page.getByTestId('recovery-key-dialog')).not.toBeVisible();
});
