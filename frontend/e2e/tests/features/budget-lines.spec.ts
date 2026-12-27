import type { Page } from '@playwright/test';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  createBudgetLineResponseMock,
  createSavingsGoalMock,
  createTransactionMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockJson } from '../../utils/api';

const BUDGET_ID = TEST_UUIDS.BUDGET_1;
const GROCERIES_ID = TEST_UUIDS.LINE_2;
const PHONE = { width: 375, height: 667 };

const salary = createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_ID, {
  name: 'Salaire',
  amount: 5000,
  kind: 'income',
});
const groceries = createBudgetLineMock(GROCERIES_ID, BUDGET_ID, {
  name: 'Courses',
  amount: 2000,
  templateLineId: TEST_UUIDS.LINE_8,
});

/** A server that remembers the month: change the returned object to change its next answer. */
async function mockMonth(
  page: Page,
  budgetLines: BudgetLine[],
  transactions: Transaction[] = [],
) {
  const month = { budgetLines, transactions };
  await mockJson(page, '**/api/v1/budgets/*/details', () =>
    createBudgetDetailsMock(BUDGET_ID, {
      budget: { rollover: 0 },
      ...month,
    }),
  );
  return month;
}

/** Saves each edit of the « Courses » forecast in the month, and returns the edits sent. */
async function acceptEdits(
  page: Page,
  month: { budgetLines: BudgetLine[] },
): Promise<unknown[]> {
  const edits: unknown[] = [];
  await page.route(`**/api/v1/budget-lines/${GROCERIES_ID}`, (route) => {
    const edit = route.request().postDataJSON();
    edits.push(edit);
    const saved = { ...groceries, ...edit };
    month.budgetLines = [salary, saved];
    return route.fulfill({ json: createBudgetLineResponseMock(saved) });
  });
  return edits;
}

test.describe('Forecasts of a month', () => {
  test('creates a forecast and counts it in the month', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const month = await mockMonth(page, [salary, groceries]);
    let created: unknown;
    await page.route('**/api/v1/budget-lines', (route) => {
      created = route.request().postDataJSON();
      const line = createBudgetLineMock(TEST_UUIDS.LINE_3, BUDGET_ID, {
        name: 'Vacances',
        amount: 300,
        kind: 'saving',
        isManuallyAdjusted: true,
      });
      month.budgetLines = [salary, groceries, line];
      return route.fulfill({
        status: 201,
        json: createBudgetLineResponseMock(line),
      });
    });
    await budgetDetailsPage.goto(BUDGET_ID);
    const hero = page.locator('pulpe-budget-financial-overview');
    await expect(hero).toContainText('3’000 CHF');

    await page.getByTestId('budget-items-add-line-button').click();
    const dialog = page.getByTestId('add-budget-line-dialog');
    // MatDialog moves the focus to the name once it is open: typing before that lands there.
    await expect(dialog.getByTestId('new-line-name')).toBeFocused();
    await dialog.getByTestId('new-line-name').fill('Vacances');
    await dialog.getByTestId('amount-input-value').fill('300');
    await dialog.getByTestId('new-line-kind').click();
    await page.getByRole('option', { name: 'Épargne' }).click();
    await page.getByTestId('add-new-line').click();

    await expect(dialog).toBeHidden();
    expect(created).toMatchObject({
      budgetId: BUDGET_ID,
      name: 'Vacances',
      amount: 300,
      kind: 'saving',
      isManuallyAdjusted: true,
    });
    await expect(
      page
        .locator('pulpe-budget-grid-section')
        .filter({ hasText: 'Épargne' })
        .getByTestId(`envelope-card-${TEST_UUIDS.LINE_3}`),
    ).toContainText('Vacances');
    await expect(hero).toContainText('2’700 CHF');
  });

  test('edits a forecast in the table, and leaves it alone on cancel', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const month = await mockMonth(page, [salary, groceries]);
    const edits = await acceptEdits(page, month);
    await budgetDetailsPage.goto(BUDGET_ID);
    await budgetDetailsPage.switchToTableView();
    const row = page.getByRole('row', { name: 'Courses' });
    await expect(row.locator('mat-icon', { hasText: 'lock' })).toHaveCount(0);
    const dialog = page.getByRole('dialog');
    const openEditor = async (): Promise<void> => {
      await page.getByTestId(`actions-menu-${GROCERIES_ID}`).click();
      await page.getByTestId(`edit-${GROCERIES_ID}`).click();
      await dialog.getByTestId('amount-input-value').fill('150');
    };

    await openEditor();
    await dialog.getByTestId('cancel-edit-line').click();

    await expect(dialog).toHaveCount(0);
    expect(edits).toHaveLength(0);
    await expect(row).toContainText('2’000');

    await openEditor();
    await dialog.getByTestId('save-edit-line').click();

    await expect(page.locator('.mat-mdc-snack-bar-label').last()).toHaveText(
      'Modification enregistrée',
    );
    expect(edits).toEqual([
      expect.objectContaining({ amount: 150, isManuallyAdjusted: true }),
    ]);
    await expect(row).toContainText('150');
    // The lock says that the template no longer changes this forecast.
    await expect(row.locator('mat-icon', { hasText: 'lock' })).toBeVisible();
  });

  test('deletes an envelope once confirmed, and frees its movements', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const movement = createTransactionMock(
      TEST_UUIDS.TRANSACTION_1,
      BUDGET_ID,
      {
        name: 'Migros',
        amount: 800,
        budgetLineId: GROCERIES_ID,
      },
    );
    const month = await mockMonth(page, [salary, groceries], [movement]);
    let deletions = 0;
    await page.route(`**/api/v1/budget-lines/${GROCERIES_ID}`, (route) => {
      expect(route.request().method()).toBe('DELETE');
      deletions++;
      month.budgetLines = [salary];
      month.transactions = [{ ...movement, budgetLineId: null }];
      return route.fulfill({ json: { success: true, message: 'Deleted' } });
    });
    await budgetDetailsPage.goto(BUDGET_ID);
    const hero = page.locator('pulpe-budget-financial-overview');
    await expect(hero).toContainText('3’000 CHF');
    await budgetDetailsPage.switchToTableView();
    const row = page.getByTestId('budget-line-Courses');
    const pressDelete = async (): Promise<void> => {
      await page.getByTestId(`actions-menu-${GROCERIES_ID}`).click();
      await page.getByRole('menuitem', { name: 'Supprimer' }).click();
    };

    await pressDelete();
    await page.getByTestId('confirmation-cancel-button').click();

    await expect(page.getByTestId('confirmation-dialog')).toHaveCount(0);
    await expect(row).toBeVisible();
    expect(deletions).toBe(0);

    await pressDelete();
    await budgetDetailsPage.confirmDelete();

    await expect(row).toHaveCount(0);
    expect(deletions).toBe(1);
    // The envelope counted 2000, its movement alone counts 800.
    await expect(hero).toContainText('4’200 CHF');
  });

  test('names the linked goal of a forecast from a single list request', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    const requests = { list: 0, byId: 0 };
    await mockMonth(page, [
      salary,
      { ...groceries, kind: 'saving', savingsGoalId: TEST_UUIDS.GOAL_1 },
    ]);
    await mockJson(page, '**/api/v1/savings-goals', () => {
      requests.list++;
      return {
        success: true,
        data: [
          createSavingsGoalMock(TEST_UUIDS.GOAL_1, { name: 'Voyage au Japon' }),
        ],
      };
    });
    await page.route('**/api/v1/savings-goals/*', (route) => {
      requests.byId++;
      return route.abort('failed');
    });
    await budgetDetailsPage.goto(BUDGET_ID);
    await budgetDetailsPage.switchToTableView();

    await expect(
      page.getByTestId(`budget-table-linked-goal-${GROCERIES_ID}`),
    ).toContainText('Voyage au Japon');
    await expect(
      page.getByTestId(`budget-table-linked-goal-${salary.id}`),
    ).toHaveCount(0);
    expect(requests).toEqual({ list: 1, byId: 0 });
  });

  test('turns the table into cards when the window becomes narrow', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await mockMonth(page, [salary, groceries]);
    await budgetDetailsPage.goto(BUDGET_ID);
    await budgetDetailsPage.switchToTableView();
    await expect(
      page.getByTestId(`actions-menu-${GROCERIES_ID}`),
    ).toBeVisible();

    await page.setViewportSize(PHONE);

    await expect(page.getByTestId(`card-menu-${GROCERIES_ID}`)).toBeVisible();
    await expect(page.getByTestId(`actions-menu-${GROCERIES_ID}`)).toHaveCount(
      0,
    );
  });

  test.describe('on a phone', () => {
    test.use({ viewport: PHONE, isMobile: true });

    test('edits a forecast from the menu of its card, which the keyboard opens too', async ({
      authenticatedPage: page,
      budgetDetailsPage,
    }) => {
      const month = await mockMonth(page, [salary, groceries]);
      const edits = await acceptEdits(page, month);
      await budgetDetailsPage.goto(BUDGET_ID);
      const menuButton = page.getByTestId(`card-menu-${GROCERIES_ID}`);
      const menu = page.getByRole('menu');

      await menuButton.click();
      await menu.getByRole('menuitem', { name: 'Modifier' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByTestId('amount-input-value').fill('150');
      await dialog.getByTestId('save-edit-line').click();

      await expect(dialog).toHaveCount(0);
      expect(edits).toEqual([expect.objectContaining({ amount: 150 })]);
      await expect(
        page.getByTestId(`envelope-card-${GROCERIES_ID}`),
      ).toContainText('150');

      await menuButton.press('Enter');
      await expect(menu).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
    });
  });
});
