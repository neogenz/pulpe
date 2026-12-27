import type { Page } from '@playwright/test';
import type { TemplateUsageResponse } from 'pulpe-shared';
import { TEST_CONFIG } from '../../config/test-config';
import { expect, test } from '../../fixtures/test-fixtures';

const TEMPLATE_ID = TEST_CONFIG.TEMPLATES.DEFAULT.id;

/** Presses « Supprimer » on a template these budgets use, and returns the deletions the app sends. */
async function pressDelete(
  page: Page,
  budgets: TemplateUsageResponse['data']['budgets'],
): Promise<string[]> {
  const deletions: string[] = [];
  await page.route(`**/api/v1/budget-templates/${TEMPLATE_ID}/usage`, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          isUsed: budgets.length > 0,
          budgetCount: budgets.length,
          budgets,
        },
      } satisfies TemplateUsageResponse,
    }),
  );
  await page.route(`**/api/v1/budget-templates/${TEMPLATE_ID}`, (route) => {
    if (route.request().method() !== 'DELETE') return route.fallback();
    deletions.push(route.request().url());
    return route.fulfill({ json: { success: true, message: 'Deleted' } });
  });

  await page.goto(`/budget-templates/details/${TEMPLATE_ID}`);
  await page.getByTestId('template-detail-actions-button').click();
  await page.getByTestId('delete-template-detail-button').click();
  return deletions;
}

test.describe('Budget Template Deletion', () => {
  test('should delete an unused template once confirmed, then show the list', async ({
    authenticatedPage: page,
  }) => {
    const deletions = await pressDelete(page, []);

    await expect(page.getByTestId('confirmation-dialog')).toBeVisible();
    expect(deletions).toHaveLength(0);
    await page.getByTestId('confirmation-confirm-button').click();

    await expect(page.getByTestId('budget-templates-page')).toBeVisible();
    expect(deletions).toHaveLength(1);
  });

  test('should name the budgets that use a template instead of deleting it', async ({
    authenticatedPage: page,
  }) => {
    const deletions = await pressDelete(page, [
      {
        id: TEST_CONFIG.BUDGETS.CURRENT_MONTH.id,
        month: 3,
        year: 2026,
        description: 'Vacances de ski',
      },
    ]);

    const usage = page.locator('pulpe-template-usage-dialog');
    await expect(usage).toContainText(/mars 2026/i);
    await expect(usage).toContainText('Vacances de ski');
    await usage.getByRole('button', { name: 'Compris' }).click();

    await expect(usage).toHaveCount(0);
    await expect(page.getByTestId('confirmation-dialog')).toHaveCount(0);
    expect(deletions).toHaveLength(0);
  });
});
