import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  createTransactionMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockJson } from '../../utils/api';

const BUDGET_ID = TEST_UUIDS.BUDGET_1;

test('finds a movement inside its envelope on the budget page', async ({
  authenticatedPage: page,
  budgetDetailsPage,
}) => {
  await mockJson(
    page,
    '**/api/v1/budgets/*/details',
    createBudgetDetailsMock(BUDGET_ID, {
      budgetLines: [
        createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_ID, { name: 'Courses' }),
        createBudgetLineMock(TEST_UUIDS.LINE_2, BUDGET_ID, {
          name: 'Transport',
        }),
      ],
      transactions: [
        createTransactionMock(TEST_UUIDS.TRANSACTION_1, BUDGET_ID, {
          name: 'Supermarché',
          budgetLineId: TEST_UUIDS.LINE_1,
        }),
      ],
    }),
  );
  await budgetDetailsPage.goto(BUDGET_ID);
  const groceries = page.getByTestId(`envelope-card-${TEST_UUIDS.LINE_1}`);
  const transport = page.getByTestId(`envelope-card-${TEST_UUIDS.LINE_2}`);
  await expect(transport).toBeVisible();

  await page
    .getByRole('textbox', { name: 'Rechercher par nom...' })
    .fill('supermarche');

  await expect(groceries.getByText('Contient')).toBeVisible();
  await expect(transport).toHaveCount(0);

  await page.getByLabel('Effacer la recherche').click();

  await expect(transport).toBeVisible();
});

test('searches every budget by tag and year, and opens the result', async ({
  authenticatedPage: page,
}) => {
  const tagId = '4df3df43-2b73-467a-a7ac-322f3ab8ed49';
  let latestSearch = new URLSearchParams();
  await mockJson(page, '**/api/v1/tags', {
    success: true,
    data: [
      {
        id: tagId,
        userId: TEST_UUIDS.USER_1,
        name: 'Courses',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  });
  await page.route('**/api/v1/transactions/search*', (route) => {
    latestSearch = new URL(route.request().url()).searchParams;
    return route.fulfill({
      json: {
        success: true,
        data: [
          {
            id: TEST_UUIDS.TRANSACTION_1,
            itemType: 'transaction',
            name: 'Loyer janvier',
            amount: 1800,
            kind: 'expense',
            recurrence: 'fixed',
            transactionDate: '2025-01-15T12:00:00Z',
            budgetId: BUDGET_ID,
            budgetName: 'Budget Janvier',
            year: 2025,
            month: 1,
            monthLabel: 'Janvier',
          },
        ],
      },
    });
  });

  await page.goto('/budget');
  const tagsLoaded = page.waitForResponse('**/api/v1/tags');
  await page.getByTestId('search-transactions-btn').click();
  await tagsLoaded;
  await page.getByTestId('tag-filter').click();
  await page.getByRole('option', { name: 'Courses' }).click();
  const backdrop = page.locator('.cdk-overlay-transparent-backdrop');
  await backdrop.click({ position: { x: 1, y: 1 } });
  await expect(backdrop).toHaveCount(0);

  await page
    .getByRole('combobox', { name: 'Filtrer par année' })
    .press('Enter');
  const yearOption = page.getByRole('option').first();
  const year = (await yearOption.textContent())?.trim();
  await yearOption.click();

  await expect
    .poll(() => ({
      tagIds: latestSearch.getAll('tagIds'),
      years: latestSearch.getAll('years'),
    }))
    .toEqual({ tagIds: [tagId], years: [year] });

  await page.keyboard.press('Escape');
  await expect(backdrop).toHaveCount(0);
  const results = page.getByTestId('search-results-table');
  await expect(results.getByText('2025 / Janvier')).toBeVisible();
  await results.getByText('Loyer janvier').click();

  await expect(page).toHaveURL(new RegExp(`/budget/${BUDGET_ID}`));
});
