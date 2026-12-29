import type { BudgetTemplateCreateResponse } from 'pulpe-shared';
import { test, expect } from '../../fixtures/test-fixtures';
import { TEST_CONFIG } from '../../config/test-config';

const TEMPLATE = TEST_CONFIG.TEMPLATES.DEFAULT;

test.describe('Budget Template Management', () => {
  test('creates a template and opens it', async ({
    authenticatedPage: page,
    budgetTemplatesPage,
  }) => {
    let created: unknown;
    await page.route('**/api/v1/budget-templates', (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      created = route.request().postDataJSON();
      return route.fulfill({
        json: {
          success: true,
          data: { template: TEMPLATE, lines: [] },
        } satisfies BudgetTemplateCreateResponse,
      });
    });

    await budgetTemplatesPage.goto();
    await page.getByTestId('create-template-button').click();
    await page.getByTestId('template-name-input').fill('Mois de vacances');
    await page.getByTestId('template-submit-button').click();

    await expect(page).toHaveURL(`/budget-templates/details/${TEMPLATE.id}`);
    expect(created).toEqual({
      name: 'Mois de vacances',
      isDefault: false,
      lines: [],
    });
  });

  test('opens a template of the list', async ({
    authenticatedPage: page,
    budgetTemplatesPage,
  }) => {
    await budgetTemplatesPage.goto();
    await page.getByTestId(`template-${TEMPLATE.name}`).click();

    await expect(page).toHaveURL(`/budget-templates/details/${TEMPLATE.id}`);
    await expect(page.getByTestId('page-title')).toHaveText(TEMPLATE.name);
  });
});
