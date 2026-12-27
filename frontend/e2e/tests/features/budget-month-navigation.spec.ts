import type { BudgetDetailsResponse } from 'pulpe-shared';
import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockJson } from '../../utils/api';

const BUDGET_IDS = {
  JANUARY: TEST_UUIDS.BUDGET_1,
  FEBRUARY: TEST_UUIDS.BUDGET_2,
  MARCH: TEST_UUIDS.BUDGET_3,
} as const;

function createBudgetListMock() {
  return {
    success: true,
    data: [
      {
        id: BUDGET_IDS.JANUARY,
        month: 1,
        year: 2026,
        userId: TEST_UUIDS.USER_1,
        description: 'Janvier budget',
        templateId: TEST_UUIDS.TEMPLATE_1,
        endingBalance: 0,
        rollover: 0,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: BUDGET_IDS.FEBRUARY,
        month: 2,
        year: 2026,
        userId: TEST_UUIDS.USER_1,
        description: 'Fevrier budget',
        templateId: TEST_UUIDS.TEMPLATE_1,
        endingBalance: 0,
        rollover: 0,
        createdAt: '2026-02-01T00:00:00Z',
        updatedAt: '2026-02-01T00:00:00Z',
      },
      {
        id: BUDGET_IDS.MARCH,
        month: 3,
        year: 2026,
        userId: TEST_UUIDS.USER_1,
        description: 'Mars budget',
        templateId: TEST_UUIDS.TEMPLATE_1,
        endingBalance: 8500,
        rollover: 3800,
        createdAt: '2026-03-01T00:00:00Z',
        updatedAt: '2026-03-01T00:00:00Z',
      },
    ],
  };
}

const januaryDetails = createBudgetDetailsMock(BUDGET_IDS.JANUARY, {
  budget: { month: 1, year: 2026, description: 'Janvier budget' },
  budgetLines: [
    createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_IDS.JANUARY, {
      name: 'Salaire Janvier',
      amount: 5000,
      kind: 'income',
    }),
    createBudgetLineMock(TEST_UUIDS.LINE_2, BUDGET_IDS.JANUARY, {
      name: 'Loyer Janvier',
      amount: 1200,
      kind: 'expense',
    }),
  ],
});

const februaryDetails = createBudgetDetailsMock(BUDGET_IDS.FEBRUARY, {
  budget: { month: 2, year: 2026, description: 'Fevrier budget' },
  budgetLines: [
    createBudgetLineMock(TEST_UUIDS.LINE_3, BUDGET_IDS.FEBRUARY, {
      name: 'Salaire Fevrier',
      amount: 5500,
      kind: 'income',
    }),
    createBudgetLineMock(TEST_UUIDS.LINE_4, BUDGET_IDS.FEBRUARY, {
      name: 'Loyer Fevrier',
      amount: 1200,
      kind: 'expense',
    }),
  ],
});

const marchDetails = createBudgetDetailsMock(BUDGET_IDS.MARCH, {
  budget: {
    month: 3,
    year: 2026,
    description: 'Mars budget',
    rollover: 3800,
    previousBudgetId: BUDGET_IDS.FEBRUARY,
  },
  budgetLines: [
    createBudgetLineMock(TEST_UUIDS.LINE_5, BUDGET_IDS.MARCH, {
      name: 'Salaire Mars',
      amount: 6000,
      kind: 'income',
    }),
    createBudgetLineMock(TEST_UUIDS.LINE_6, BUDGET_IDS.MARCH, {
      name: 'Loyer Mars',
      amount: 1300,
      kind: 'expense',
    }),
  ],
});

const detailsByBudgetId: Record<string, BudgetDetailsResponse> = {
  [BUDGET_IDS.JANUARY]: januaryDetails,
  [BUDGET_IDS.FEBRUARY]: februaryDetails,
  [BUDGET_IDS.MARCH]: marchDetails,
};

test.describe('Moving between months', () => {
  test.beforeEach(async ({ authenticatedPage: page }) => {
    await mockJson(page, '**/api/v1/budgets', createBudgetListMock());
    await page.route('**/api/v1/budgets/*/details', (route) => {
      const budgetId = route.request().url().split('/').at(-2) ?? '';
      return route.fulfill({ json: detailsByBudgetId[budgetId] });
    });
  });

  test('shows the forecasts of the month on screen, and only those', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const heading = page.locator('h1');
    const salaryOfFebruary = page.getByTestId(
      `envelope-card-${TEST_UUIDS.LINE_3}`,
    );
    const salaryOfMarch = page.getByTestId(
      `envelope-card-${TEST_UUIDS.LINE_5}`,
    );
    const next = page.getByTestId('next-month-button-desktop');
    const previous = page.getByTestId('previous-month-button-desktop');

    await budgetDetailsPage.goto(BUDGET_IDS.FEBRUARY);
    await expect(heading).toContainText('février 2026');
    await expect(salaryOfFebruary).toBeVisible();

    await next.click();
    await expect(heading).toContainText('mars 2026');
    await expect(salaryOfMarch).toBeVisible();
    await expect(salaryOfFebruary).toHaveCount(0);
    await expect(next).toBeDisabled();
    await expect(previous).toBeEnabled();

    // February comes back from the cache.
    await previous.click();
    await expect(heading).toContainText('février 2026');
    await expect(salaryOfFebruary).toBeVisible();
    await expect(salaryOfMarch).toHaveCount(0);

    await previous.click();
    await expect(heading).toContainText('janvier 2026');
    await expect(previous).toBeDisabled();
    await expect(next).toBeEnabled();
  });

  test('discloses the rollover of the month that has one', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const rollover = page.getByTestId('financial-overview-rollover');
    await budgetDetailsPage.goto(BUDGET_IDS.FEBRUARY);
    await expect(rollover).toHaveCount(0);

    await page.getByTestId('next-month-button-desktop').click();

    await expect(rollover).toContainText(/Report/i);
    await expect(rollover).toContainText('+3’800 CHF');
    // Screen readers get the ISO code, per the project currency rule.
    await expect(rollover).toHaveAttribute(
      'aria-label',
      /^Report positif du mois précédent inclus : .+ CHF$/,
    );
    // 6000 - 1300 + 3800 left, while the income stays at 6000.
    const hero = page.locator('pulpe-budget-financial-overview');
    await expect(hero).toContainText('8’500 CHF');
    await expect(hero.getByTestId('income-pill')).toContainText('6’000 CHF');

    await page.getByTestId('previous-month-button-desktop').click();
    await expect(rollover).toHaveCount(0);
  });
});
