import type { Page } from '@playwright/test';
import type { BudgetLine, Transaction } from 'pulpe-shared';
import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  createTransactionMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockJson } from '../../utils/api';
import { seedStorage } from '../../utils/auth-bypass';
import { themeColor } from '../../utils/theme-color';

// The formulas are tested in shared/src/calculators/budget-formulas.spec.ts.
// These tests prove that each screen shows their result.
const BUDGET_ID = TEST_UUIDS.BUDGET_1;
const ENVELOPE_ID = TEST_UUIDS.LINE_2;
const CHECKED_AT = '2025-01-15T12:00:00Z';

const salary = createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_ID, {
  name: 'Salaire',
  amount: 5000,
  kind: 'income',
  checkedAt: CHECKED_AT,
});

const envelope = (amount: number, overrides?: Partial<BudgetLine>) =>
  createBudgetLineMock(ENVELOPE_ID, BUDGET_ID, {
    name: 'Courses',
    amount,
    ...overrides,
  });

/** One movement per amount, taken from the envelope unless told otherwise. */
const movements = (amounts: number[], overrides?: Partial<Transaction>) =>
  amounts.map((amount, index) =>
    createTransactionMock(
      `00000000-0000-4000-a000-00000000300${index}`,
      BUDGET_ID,
      {
        name: `Achat ${index}`,
        amount,
        budgetLineId: ENVELOPE_ID,
        ...overrides,
      },
    ),
  );

const mockMonth = (
  page: Page,
  budgetLines: BudgetLine[],
  transactions: Transaction[],
) =>
  mockJson(
    page,
    '**/api/v1/budgets/*/details',
    createBudgetDetailsMock(BUDGET_ID, {
      budget: { rollover: 0 },
      budgetLines: [salary, ...budgetLines],
      transactions,
    }),
  );

test('the dashboard counts an envelope once, its excess, and the free movements', async ({
  authenticatedPage: page,
  currentMonthPage,
}) => {
  // Courses 500 holds 300, Loisirs 200 holds 350, and 50 are free: 500 + 350 + 50.
  await mockMonth(
    page,
    [
      envelope(500),
      createBudgetLineMock(TEST_UUIDS.LINE_3, BUDGET_ID, {
        name: 'Loisirs',
        amount: 200,
      }),
    ],
    [
      ...movements([300]),
      createTransactionMock(TEST_UUIDS.TRANSACTION_1, BUDGET_ID, {
        name: 'Concert',
        amount: 350,
        budgetLineId: TEST_UUIDS.LINE_3,
      }),
      createTransactionMock(TEST_UUIDS.TRANSACTION_2, BUDGET_ID, {
        name: 'Café',
        amount: 50,
      }),
    ],
  );

  await currentMonthPage.goto();

  await currentMonthPage.expectExpensesAmount('900');
  await currentMonthPage.expectRemainingAmount('4 100');
});

for (const { state, planned, spent, card, remaining } of [
  {
    state: 'partly spent',
    planned: 200,
    spent: [80],
    card: ['80 CHF', '120 CHF', '40%'],
    remaining: '4’800',
  },
  {
    state: 'spent in several times',
    planned: 500,
    spent: [100, 150, 80],
    card: ['330 CHF', '170 CHF', '66%'],
    remaining: '4’500',
  },
  {
    state: 'exactly spent',
    planned: 200,
    spent: [120, 80],
    card: ['200 CHF', '100%'],
    remaining: '4’800',
  },
  {
    // 0.1 + 0.2 is 0.30000000000000004 in a browser.
    state: 'exactly spent but for binary dust',
    planned: 0.3,
    spent: [0.1 + 0.2],
    card: ['100%'],
    remaining: '4’999.70',
  },
  {
    state: 'overspent by five cents',
    planned: 58.5,
    spent: [58.55],
    card: ['58.55 CHF', 'Dépassé de 0.05 CHF'],
    remaining: '4’941.45',
  },
]) {
  test(`the budget page shows an envelope ${state}`, async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await mockMonth(page, [envelope(planned)], movements(spent));
    await budgetDetailsPage.goto(BUDGET_ID);

    const envelopeCard = page.getByTestId(`envelope-card-${ENVELOPE_ID}`);
    for (const text of card) await expect(envelopeCard).toContainText(text);
    await expect(
      envelopeCard.locator('pulpe-segmented-budget-progress'),
    ).toBeVisible();
    if (!card.some((text) => text.startsWith('Dépassé')))
      await expect(envelopeCard).not.toContainText(/dépassé/i);

    const hero = page.locator('pulpe-budget-financial-overview');
    await expect(hero).toContainText("Ce qu'il te reste ce mois");
    await expect(hero).toContainText(`${remaining} CHF`);
  });
}

test.describe('Checking summary', () => {
  test.beforeEach(async ({ authenticatedPage: page }) => {
    await seedStorage(page, 'pulpe-budget-show-only-unchecked', false);
  });

  for (const { name, checkedAt, summary, balance } of [
    {
      name: 'counts a checked envelope at its full amount',
      checkedAt: CHECKED_AT,
      summary: 'Tout est pointé',
      balance: '4’500 CHF',
    },
    {
      name: 'counts only the checked movements of an unchecked envelope',
      checkedAt: null,
      summary: 'pointés',
      balance: '4’550 CHF',
    },
  ]) {
    test(name, async ({ authenticatedPage: page, budgetDetailsPage }) => {
      await mockMonth(
        page,
        [envelope(500, { checkedAt })],
        movements([100, 150, 200], { checkedAt: CHECKED_AT }),
      );
      await budgetDetailsPage.goto(BUDGET_ID);

      const checkingSummary = page.getByTestId('budget-items-checking-summary');
      await expect(checkingSummary).toContainText(summary);
      await expect(checkingSummary).toContainText(balance);
    });
  }
});

test('the panel of an envelope lists its movements', async ({
  authenticatedPage: page,
  budgetDetailsPage,
}) => {
  const [groceries, bakery] = movements([100, 50]);
  await mockMonth(page, [envelope(500)], [groceries, bakery]);
  await budgetDetailsPage.goto(BUDGET_ID);

  await page.getByTestId(`envelope-card-${ENVELOPE_ID}`).click();

  const row = page.getByTestId(`detail-transaction-${groceries.id}`);
  await expect(row).toContainText('Achat 0');
  await expect(row).toContainText('100 CHF');
  await expect(
    page.getByTestId(`detail-transaction-${bakery.id}`),
  ).toBeVisible();

  const error = await themeColor(page, '--mat-sys-error');
  await expect(page.getByTestId(`delete-tx-${groceries.id}`)).toHaveCSS(
    'color',
    error,
  );
  // In the light theme text-financial-critical paints the same red as the
  // error color, so the hover tint, which only warn-theme sets, proves it.
  await expect
    .poll(() =>
      page
        .getByTestId(`delete-${ENVELOPE_ID}`)
        .locator('.mat-mdc-button-persistent-ripple')
        .evaluate(
          (layer) => getComputedStyle(layer, '::before').backgroundColor,
        ),
    )
    .toBe(error);
});

test.describe('On a phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, isMobile: true });

  test('an envelope with movements still takes a new one, and a free movement has its own card', async ({
    authenticatedPage: page,
    budgetDetailsPage,
  }) => {
    await mockMonth(
      page,
      [envelope(500)],
      [
        ...movements([100]),
        createTransactionMock(TEST_UUIDS.TRANSACTION_1, BUDGET_ID, {
          name: 'Café',
        }),
      ],
    );
    await budgetDetailsPage.goto(BUDGET_ID);

    await expect(
      page.getByTestId(`add-transaction-${ENVELOPE_ID}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`transaction-card-${TEST_UUIDS.TRANSACTION_1}`),
    ).toContainText('Café');
  });
});
