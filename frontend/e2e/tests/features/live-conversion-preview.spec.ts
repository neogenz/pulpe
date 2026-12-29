import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/test-fixtures';
import { createBudgetDetailsMock, TEST_UUIDS } from '../../helpers/api-mocks';
import type { BudgetDetailsPage } from '../../pages/budget-details.page';
import { mockJson, mockUserSettings } from '../../utils/api';

const BUDGET_ID = TEST_UUIDS.BUDGET_1;

/** Opens the add dialog for a user who counts in euros, and types 100. */
async function typeAmount(
  page: Page,
  budgetDetailsPage: BudgetDetailsPage,
  { showCurrencySelector }: { showCurrencySelector: boolean },
): Promise<void> {
  await mockUserSettings(page, { currency: 'EUR', showCurrencySelector });
  await mockJson(
    page,
    '**/api/v1/budgets/*/details',
    createBudgetDetailsMock(BUDGET_ID),
  );
  await mockJson(page, '**/api/v1/currency/rate**', {
    success: true,
    data: { base: 'CHF', target: 'EUR', rate: 1.0899, date: '2026-04-22' },
  });

  await budgetDetailsPage.goto(BUDGET_ID);
  await page.getByTestId('add-first-line').click();
  const dialog = page.getByTestId('add-budget-line-dialog');
  // MatDialog moves focus to its first field ~150 ms after opening; a fill
  // racing that move types into the name instead of the amount.
  await expect(dialog.getByTestId('new-line-name')).toBeFocused();
  await dialog.getByTestId('amount-input-value').fill('100');
}

test.describe('Live conversion under a typed amount', () => {
  test('shows the converted amount and its rate', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await typeAmount(page, budgetDetailsPage, { showCurrencySelector: true });
    await page.getByTestId('currency-suffix-select').click();
    await page.getByRole('option', { name: /CHF/ }).click();

    const amount = page.getByTestId('conversion-preview-amount');
    await expect(amount).toContainText('108,99');
    await expect(amount).toContainText('€');
    await expect(amount).toContainText('1,0899');
    await expect(page.getByTestId('conversion-preview-line')).toHaveClass(
      /ph-no-capture/,
    );
  });

  test('is absent for a user who hides the currency choice', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await typeAmount(page, budgetDetailsPage, { showCurrencySelector: false });

    await expect(page.getByTestId('conversion-preview-line')).toHaveCount(0);
    await expect(page.getByTestId('currency-suffix-select')).toHaveCount(0);
  });
});
