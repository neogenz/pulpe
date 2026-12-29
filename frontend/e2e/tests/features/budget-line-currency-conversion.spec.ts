import { test, expect } from '../../fixtures/test-fixtures';
import {
  createBudgetDetailsMock,
  createBudgetLineMock,
  createTransactionMock,
  TEST_UUIDS,
} from '../../helpers/api-mocks';
import { mockJson, mockUserSettings } from '../../utils/api';

const BUDGET_ID = TEST_UUIDS.BUDGET_1;

test('shows the original amount under a converted forecast and a converted free movement', async ({
  authenticatedPage: page,
  budgetDetailsPage,
}) => {
  await mockUserSettings(page, { currency: 'EUR', showCurrencySelector: true });
  await mockJson(
    page,
    '**/api/v1/budgets/*/details',
    createBudgetDetailsMock(BUDGET_ID, {
      budgetLines: [
        createBudgetLineMock(TEST_UUIDS.LINE_1, BUDGET_ID, {
          name: 'Loyer',
          amount: 109,
          originalAmount: 100,
          originalCurrency: 'CHF',
          targetCurrency: 'EUR',
          exchangeRate: 1.0899,
        }),
      ],
      transactions: [
        createTransactionMock(TEST_UUIDS.TRANSACTION_1, BUDGET_ID, {
          name: 'Achat Amazon',
          amount: 45,
          originalAmount: 42,
          originalCurrency: 'CHF',
          targetCurrency: 'EUR',
          exchangeRate: 1.0714,
        }),
      ],
    }),
  );

  await budgetDetailsPage.goto(BUDGET_ID);

  for (const [card, original] of [
    [`envelope-card-${TEST_UUIDS.LINE_1}`, /100.*CHF|CHF.*100/],
    [`transaction-card-${TEST_UUIDS.TRANSACTION_1}`, /42.*CHF|CHF.*42/],
  ] as const) {
    const caption = page.getByTestId(card).getByTestId('original-amount-line');
    await expect(caption).toContainText(original);
    await expect(caption).toHaveClass(/ph-no-capture/);
  }
});
