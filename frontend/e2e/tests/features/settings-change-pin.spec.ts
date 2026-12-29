import { test, expect } from '../../fixtures/test-fixtures';

const RECOVERY_KEY = 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGHH-IIJJ';

test('changes the PIN and confirms the new recovery key', async ({
  authenticatedPage: page,
  settingsPage,
}) => {
  await settingsPage.goto();
  await page.getByTestId('change-pin-button').click();

  await page.getByTestId('change-pin-old-pin-input').fill('1234');
  await page.getByTestId('change-pin-submit-button').click();

  await page.getByTestId('change-pin-new-pin-input').fill('4321');
  await page.getByTestId('change-pin-confirm-pin-input').fill('4321');
  await page.getByTestId('change-pin-confirm-pin-input').press('Enter');

  await expect(page.getByTestId('recovery-key-dialog')).toBeVisible();
  await expect(page.getByTestId('recovery-key-display')).toContainText(
    RECOVERY_KEY,
  );
  await page.getByTestId('recovery-key-confirm-input').fill(RECOVERY_KEY);
  await page.getByTestId('recovery-key-confirm-button').click();

  await expect(page.locator('simple-snack-bar')).toContainText(
    'Code PIN modifié',
  );
});
