import { test, expect } from '../../fixtures/test-fixtures';
import { TEST_CONFIG } from '../../config/test-config';
import { mockJson } from '../../utils/api';

test.describe('Complete Profile Flow', () => {
  test('sends a user who has a budget to the dashboard', async ({
    authenticatedPage: page,
  }) => {
    await page.goto('/complete-profile');

    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('shows the form to a user without a budget', async ({
    authenticatedPage: page,
  }) => {
    await mockJson(page, '**/api/v1/budgets/exists', { hasBudget: false });

    await page.goto('/complete-profile');

    await expect(page.getByTestId('first-name-input')).toBeVisible();
    await expect(page.getByTestId('monthly-income-input')).toBeVisible();
    await expect(page).toHaveURL(/\/complete-profile/);
  });

  test('creates the first budget and opens the dashboard', async ({
    authenticatedPage: page,
  }) => {
    let hasBudget = false;
    const createdBudget = TEST_CONFIG.BUDGETS.CURRENT_MONTH;
    await mockJson(page, '**/api/v1/budgets/exists', () => ({ hasBudget }));
    // The app also loads the list ahead, and trusts it before it asks.
    await mockJson(page, '**/api/v1/budgets', () => ({
      success: true,
      data: hasBudget ? [createdBudget] : [],
    }));
    await mockJson(page, '**/api/v1/budget-templates/from-onboarding', {
      success: true,
      data: { template: TEST_CONFIG.TEMPLATES.DEFAULT, lines: [] },
    });
    await mockJson(page, '**/api/v1/budgets/generate', () => {
      hasBudget = true;
      return {
        success: true,
        data: { budgets: [createdBudget], skippedMonths: [] },
      };
    });

    await page.goto('/complete-profile');
    await page.getByTestId('first-name-input').fill('Marie');
    await page.getByTestId('monthly-income-input').fill('4500');
    await page.getByTestId('next-step-button').click();
    // The second step is optional.
    await page.getByTestId('submit-button').click();

    await expect(page).toHaveURL(/\/dashboard/);
    expect(hasBudget).toBe(true);
  });
});
