import { test, expect } from '../../fixtures/test-fixtures';
import { TEST_CONFIG } from '../../config/test-config';
import { TEST_UUIDS } from '../../helpers/api-mocks';
import { mockJson } from '../../utils/api';

test.describe.configure({ mode: 'parallel' });

test.describe('Template Details View', () => {
  test('shows the template, its lines and its totals', async ({
    authenticatedPage: page,
  }) => {
    await page.goto(
      `/budget-templates/details/${TEST_CONFIG.TEMPLATES.DEFAULT.id}`,
    );

    await expect(page.getByTestId('page-title')).toHaveText(
      'E2E Test Template',
    );
    await expect(
      page.getByRole('heading', { name: 'Prévisions du modèle' }),
    ).toBeVisible();
    await expect(
      page.getByTestId(`template-line-menu-${TEST_UUIDS.LINE_1}`),
    ).toBeVisible();
    await expect(
      page.getByLabel('Retour à la liste des modèles'),
    ).toBeVisible();

    const summary = page.locator(
      '[aria-labelledby="financial-summary-heading"]',
    );
    // 1800 + 600 + 200 of expenses, and 5000 - 2600 - 500 left.
    await expect(summary.getByTestId('income-pill')).toContainText(
      /Revenus.*5.000/s,
    );
    await expect(summary.getByTestId('expense-pill')).toContainText(
      /Dépenses.*2.600/s,
    );
    await expect(summary.getByTestId('savings-pill')).toContainText(
      /Épargne.*500/s,
    );
    await expect(summary.getByTestId('template-hero-amount')).toContainText(
      /1.900/,
    );
  });

  test('shows the linked savings goal from a single cached list request', async ({
    authenticatedPage: page,
  }) => {
    const goalId = '00000000-0000-4000-a000-000000000601';
    let goalListRequests = 0;
    let goalByIdRequests = 0;

    await page.route('**/api/v1/savings-goals', (route) => {
      goalListRequests += 1;
      return route.fulfill({
        json: {
          success: true,
          data: [
            {
              id: goalId,
              userId: TEST_CONFIG.USER.ID,
              name: 'Voyage au Japon',
              startDate: null,
              targetAmount: 5000,
              targetDate: null,
              status: 'ACTIVE',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        },
      });
    });
    await page.route('**/api/v1/savings-goals/*', (route) => {
      goalByIdRequests += 1;
      return route.abort('failed');
    });
    await mockJson(
      page,
      `**/api/v1/budget-templates/${TEST_CONFIG.TEMPLATES.DEFAULT.id}/lines`,
      {
        success: true,
        data: [
          {
            id: TEST_UUIDS.LINE_5,
            templateId: TEST_CONFIG.TEMPLATES.DEFAULT.id,
            savingsGoalId: goalId,
            name: 'Épargne voyage',
            amount: 500,
            kind: 'saving',
            recurrence: 'fixed',
            description: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: TEST_UUIDS.LINE_4,
            templateId: TEST_CONFIG.TEMPLATES.DEFAULT.id,
            savingsGoalId: null,
            name: 'Transport',
            amount: 200,
            kind: 'expense',
            recurrence: 'fixed',
            description: '',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
    );

    await page.goto(
      `/budget-templates/details/${TEST_CONFIG.TEMPLATES.DEFAULT.id}`,
    );

    await expect(
      page.getByTestId(`template-line-linked-goal-${TEST_UUIDS.LINE_5}`),
    ).toContainText('Voyage au Japon');
    await expect(
      page.getByTestId(`template-line-linked-goal-${TEST_UUIDS.LINE_4}`),
    ).toHaveCount(0);
    expect(goalListRequests).toBe(1);
    expect(goalByIdRequests).toBe(0);
  });
});
