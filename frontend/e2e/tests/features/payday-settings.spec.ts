import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import { mockUserSettings } from '../../utils/api';

async function choosePayDay(page: Page, day: number): Promise<void> {
  await page.getByTestId('pay-day-select').click();
  await page.getByRole('option', { name: `Le ${day}` }).click();
}

test.describe('Pay Day Settings', () => {
  test('explains the chosen pay day, then saves it', async ({
    authenticatedPage: page,
    settingsPage,
  }) => {
    let saved: unknown;
    await page.route('**/api/v1/users/settings', (route) => {
      if (route.request().method() === 'PUT') {
        saved = route.request().postDataJSON();
      }
      return route.fallback();
    });

    await settingsPage.goto();
    const hint = page.getByTestId('pay-day-hint');
    await expect(hint).toContainText('calendrier standard');

    await choosePayDay(page, 27);
    await expect(hint).toContainText('commence le 27');
    await page.getByTestId('save-settings-button').click();

    await expect(page.locator('.mat-mdc-snack-bar-label').last()).toContainText(
      "C'est enregistré",
    );
    expect(saved).toMatchObject({ payDayOfMonth: 27 });
  });

  test('gives the saved pay day back on cancel', async ({
    authenticatedPage: page,
    settingsPage,
  }) => {
    await mockUserSettings(page, { payDayOfMonth: 15 });
    await settingsPage.goto();
    const select = page.getByTestId('pay-day-select');
    await expect(select).toContainText('Le 15');

    await choosePayDay(page, 27);
    await expect(select).toContainText('Le 27');
    await page.getByTestId('cancel-settings-button').click();

    await expect(select).toContainText('Le 15');
    await expect(page.getByTestId('save-settings-button')).toBeHidden();
  });
});
