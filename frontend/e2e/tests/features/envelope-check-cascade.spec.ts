import type { Page } from '@playwright/test';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetLineMock,
  createBudgetLineResponseMock,
  createTransactionMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockMonth } from '../../utils/api';
import { seedStorage } from '../../utils/auth-bypass';

const BUDGET_ID = TEST_UUIDS.BUDGET_1;
const GROCERIES_ID = TEST_UUIDS.LINE_2;
const CHECKED_AT = '2025-01-15T12:00:00Z';
const CASCADE_QUESTION = 'Pointer aussi les mouvements ?';

const salary = createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_ID, {
  name: 'Salaire',
  amount: 5000,
  kind: 'income',
});
const groceries = createBudgetLineMock(GROCERIES_ID, BUDGET_ID, {
  name: 'Courses',
  amount: 500,
});
const supermarket = createTransactionMock(TEST_UUIDS.TRANSACTION_1, BUDGET_ID, {
  name: 'Supermarché',
  amount: 100,
  budgetLineId: GROCERIES_ID,
});

/** Flips the check of the « Courses » envelope, or checks its movements, and keeps it in the month. */
async function acceptChecks(
  page: Page,
  month: { budgetLines: BudgetLine[]; transactions: Transaction[] },
): Promise<void> {
  const endpoint = `**/api/v1/budget-lines/${GROCERIES_ID}`;
  await page.route(`${endpoint}/toggle-check`, (route) => {
    const line = month.budgetLines.find(({ id }) => id === GROCERIES_ID)!;
    const saved = { ...line, checkedAt: line.checkedAt ? null : CHECKED_AT };
    month.budgetLines = month.budgetLines.map((each) =>
      each === line ? saved : each,
    );
    return route.fulfill({
      status: 201,
      json: createBudgetLineResponseMock(saved),
    });
  });
  await page.route(`${endpoint}/check-transactions`, (route) => {
    const isInEnvelope = (each: Transaction) =>
      each.budgetLineId === GROCERIES_ID;
    month.transactions = month.transactions.map((each) =>
      isInEnvelope(each) ? { ...each, checkedAt: CHECKED_AT } : each,
    );
    return route.fulfill({
      json: { success: true, data: month.transactions.filter(isInEnvelope) },
    });
  });
}

const waitForPost = (
  page: Page,
  action: 'toggle-check' | 'check-transactions',
) =>
  page.waitForRequest(
    (request) =>
      request.method() === 'POST' &&
      request.url().includes(`/budget-lines/${GROCERIES_ID}/${action}`),
  );

const groceriesCheck = (page: Page) =>
  page.getByTestId(`toggle-check-${GROCERIES_ID}`);

/** Flips the check, then waits for the server: the screen changes before it answers. */
async function flipCheckAndWaitForAnswer(page: Page): Promise<void> {
  const sent = waitForPost(page, 'toggle-check');
  await groceriesCheck(page).click();
  await (await sent).response();
}

/** By default the page hides what is already checked. */
const showCheckedItems = (page: Page) =>
  seedStorage(page, 'pulpe-budget-show-only-unchecked', false);

test.describe('Envelope Check/Uncheck Cascade', () => {
  test('should check envelope without transactions directly (no cascade dialog)', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await acceptChecks(page, await mockMonth(page, [salary, groceries]));
    await budgetDetailsPage.goto(BUDGET_ID);

    const toggled = waitForPost(page, 'toggle-check');
    await groceriesCheck(page).click();

    await toggled;
    await expect(page.getByText(CASCADE_QUESTION)).not.toBeVisible();
  });

  test('should uncheck a checked envelope via toggle switch', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await showCheckedItems(page);
    await acceptChecks(
      page,
      await mockMonth(page, [salary, { ...groceries, checkedAt: CHECKED_AT }]),
    );
    await budgetDetailsPage.goto(BUDGET_ID);
    const checkSwitch = groceriesCheck(page).getByRole('switch');
    await expect(checkSwitch).toBeChecked();

    await flipCheckAndWaitForAnswer(page);

    await expect(checkSwitch).not.toBeChecked();
  });

  test('should update pointés count when checking an envelope', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await showCheckedItems(page);
    await acceptChecks(
      page,
      await mockMonth(
        page,
        [
          { ...salary, checkedAt: CHECKED_AT },
          groceries,
          createBudgetLineMock(TEST_UUIDS.LINE_3, BUDGET_ID, {
            name: 'Loisirs',
            amount: 200,
          }),
        ],
        [
          { ...supermarket, checkedAt: CHECKED_AT },
          createTransactionMock(TEST_UUIDS.TRANSACTION_2, BUDGET_ID, {
            name: 'Café',
            amount: 20,
          }),
        ],
      ),
    );
    await budgetDetailsPage.goto(BUDGET_ID);
    const summary = page.getByTestId('budget-items-checking-summary');
    await expect(summary).toContainText('2 sur 5 pointés');

    await flipCheckAndWaitForAnswer(page);

    await expect(summary).toContainText('3 sur 5 pointés');
  });

  test('should show cascade confirmation when checking envelope with unchecked transactions', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const bakery = createTransactionMock(TEST_UUIDS.TRANSACTION_2, BUDGET_ID, {
      name: 'Boulangerie',
      amount: 30,
      budgetLineId: GROCERIES_ID,
    });
    await acceptChecks(
      page,
      await mockMonth(page, [salary, groceries], [supermarket, bakery]),
    );
    await budgetDetailsPage.goto(BUDGET_ID);

    const cascaded = waitForPost(page, 'check-transactions');
    await groceriesCheck(page).click();
    await expect(page.getByText(CASCADE_QUESTION)).toBeVisible();
    await page.getByTestId('confirmation-confirm-button').click();

    await cascaded;
  });

  test('should check only envelope when declining cascade confirmation', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await acceptChecks(
      page,
      await mockMonth(page, [salary, groceries], [supermarket]),
    );
    let cascadeCalled = false;
    await page.route('**/check-transactions', (route) => {
      cascadeCalled = true;
      return route.fallback();
    });
    await budgetDetailsPage.goto(BUDGET_ID);

    const toggled = waitForPost(page, 'toggle-check');
    await groceriesCheck(page).click();
    await expect(page.getByText(CASCADE_QUESTION)).toBeVisible();
    await page.getByTestId('confirmation-cancel-button').click();

    await toggled;
    // The message comes last, after the movements when they are checked too.
    await expect(page.locator('simple-snack-bar')).toContainText('Pointé');
    expect(cascadeCalled).toBe(false);
  });
});
