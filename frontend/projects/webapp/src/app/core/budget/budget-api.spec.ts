import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  API_URL,
  provideApiForTest,
  testRoutes,
} from '@app/testing/api-testing';
import {
  createMockBudget,
  createMockBudgetLine,
  createMockTransaction,
} from '@app/testing/mock-factories';
import type { BudgetLineSpreadCreate } from 'pulpe-shared';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '../api/api-error';
import { BudgetApi } from './budget-api';

const BUDGET_ID = '550e8400-e29b-41d4-a716-446655440000';
const TEMPLATE_ID = '550e8400-e29b-41d4-a716-446655440001';
const LINE_ID = '550e8400-e29b-41d4-a716-446655440010';
const TRANSACTION_ID = '550e8400-e29b-41d4-a716-446655440020';
const SPREAD_ID = '99999999-9999-4999-8999-999999999999';

const newBudget = {
  month: 2,
  year: 2024,
  description: 'Budget Février',
  templateId: TEMPLATE_ID,
};
const budget = createMockBudget({
  id: BUDGET_ID,
  userId: '550e8400-e29b-41d4-a716-446655440002',
  ...newBudget,
});
const line = createMockBudgetLine({ id: LINE_ID, budgetId: BUDGET_ID });
const newLine = {
  budgetId: BUDGET_ID,
  name: 'Loyer',
  amount: 800,
  kind: 'expense' as const,
  recurrence: 'fixed' as const,
  isManuallyAdjusted: false,
};
const lineChange = { id: LINE_ID, name: 'Loyer', isManuallyAdjusted: true };
const months = [
  { year: 2024, month: 3 },
  { year: 2024, month: 4 },
];
const newSpread: BudgetLineSpreadCreate = {
  name: 'Prime assurance',
  kind: 'expense',
  mode: 'total',
  totalAmount: 200,
  months,
};
const spread = {
  success: true,
  data: {
    spreadGroupId: SPREAD_ID,
    lines: [line],
    createdBudgets: [budget],
    skippedMonths: [{ month: 4, year: 2024 }],
  },
};
const occurrence = {
  budgetLineId: LINE_ID,
  budgetId: BUDGET_ID,
  month: 3,
  year: 2024,
  name: 'Prime assurance',
  amount: 100,
  consumed: 0,
  transactionCount: 0,
  kind: 'expense',
  checkedAt: null,
};
const earlier = {
  budgetId: TEMPLATE_ID,
  month: 10,
  year: 2026,
  separatedAccounts: [],
};
const impact = {
  forecastCount: 4,
  movementCount: 2,
  links: {
    spreadForecasts: 1,
    savingsGoalForecasts: 0,
    savingsWithdrawalForecasts: 0,
    savingsWithdrawalMovements: 1,
  },
};

describe('BudgetApi', () => {
  let api: BudgetApi;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideApiForTest()] });
    api = TestBed.inject(BudgetApi);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  testRoutes([
    {
      call: () => api.createBudget$(newBudget),
      sends: 'POST /budgets',
      body: newBudget,
      answer: { success: true, data: budget },
      gives: budget,
    },
    {
      call: () => api.checkBudgetExists$(),
      sends: 'GET /budgets/exists',
      answer: { hasBudget: true },
      gives: true,
    },
    {
      call: () => api.earlierSeparatedMovements$(BUDGET_ID),
      sends: `GET /budgets/${BUDGET_ID}/earlier-separated-movements`,
      answer: { success: true, data: [earlier] },
      gives: [earlier],
    },
    {
      call: () => api.getDeletionImpact$(BUDGET_ID),
      sends: `GET /budgets/${BUDGET_ID}/deletion-impact`,
      answer: { success: true, data: impact },
      gives: impact,
    },
    {
      call: () => api.deleteBudget$(BUDGET_ID, true),
      sends: `DELETE /budgets/${BUDGET_ID}?confirmLinks=true`,
      answer: { success: true, message: 'deleted' },
    },
    {
      call: () => api.deleteBudget$(BUDGET_ID, false),
      sends: `DELETE /budgets/${BUDGET_ID}?confirmLinks=false`,
      answer: { success: true, message: 'deleted' },
    },
    {
      call: () => api.createBudgetLine$(newLine),
      sends: 'POST /budget-lines',
      body: newLine,
      answer: { success: true, data: line },
    },
    {
      call: () => api.updateBudgetLine$(LINE_ID, lineChange),
      sends: `PATCH /budget-lines/${LINE_ID}`,
      body: lineChange,
      answer: { success: true, data: line },
    },
    {
      call: () => api.deleteBudgetLine$(LINE_ID),
      sends: `DELETE /budget-lines/${LINE_ID}`,
      answer: { success: true, message: 'deleted' },
    },
    {
      call: () => api.resetBudgetLineFromTemplate$(LINE_ID),
      sends: `POST /budget-lines/${LINE_ID}/reset-from-template`,
      body: {},
      answer: { success: true, data: line },
    },
    {
      call: () => api.toggleBudgetLineCheck$(LINE_ID),
      sends: `POST /budget-lines/${LINE_ID}/toggle-check`,
      body: {},
      answer: { success: true, data: line },
    },
    {
      call: () => api.checkBudgetLineTransactions$(LINE_ID),
      sends: `POST /budget-lines/${LINE_ID}/check-transactions`,
      body: {},
      answer: {
        success: true,
        data: [
          createMockTransaction({
            id: TRANSACTION_ID,
            transactionDate: '2024-01-15T00:00:00Z',
            budgetId: BUDGET_ID,
            budgetLineId: LINE_ID,
          }),
        ],
      },
    },
    {
      call: () => api.createBudgetLineSpread$(newSpread),
      sends: 'POST /budget-lines/spread',
      body: newSpread,
      answer: spread,
    },
    {
      call: () => api.spreadExistingBudgetLine$(LINE_ID, months),
      sends: `POST /budget-lines/${LINE_ID}/spread`,
      body: { periods: months },
      answer: spread,
    },
    {
      call: () => api.spreadExistingTransaction$(TRANSACTION_ID, months),
      sends: `POST /transactions/${TRANSACTION_ID}/spread`,
      body: { periods: months },
      answer: spread,
    },
    {
      call: () => api.getSpreadOccurrences$(SPREAD_ID),
      sends: `GET /budget-lines/spread/${SPREAD_ID}`,
      answer: { success: true, data: [occurrence] },
      gives: [occurrence],
    },
  ]);

  it('createBudget$ surfaces the refusal of the server', () => {
    let error: unknown;

    api.createBudget$(newBudget).subscribe({
      error: (e) => {
        error = e;
      },
    });

    const req = httpTesting.expectOne(`${API_URL}/budgets`);
    req.flush(
      {
        success: false,
        error: 'Budget already exists',
        code: 'ERR_BUDGET_ALREADY_EXISTS',
      },
      { status: 400, statusText: 'Bad Request' },
    );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).code).toBe('ERR_BUDGET_ALREADY_EXISTS');
    expect((error as ApiError).message).toBe('Budget already exists');
  });

  it('deleteBudget$ surfaces a 409 refusal as an ApiError', () => {
    let error: unknown;

    api
      .deleteBudget$(BUDGET_ID, false)
      .subscribe({ error: (e) => (error = e) });

    httpTesting
      .expectOne(`${API_URL}/budgets/${BUDGET_ID}?confirmLinks=false`)
      .flush(
        {
          success: false,
          error: 'Links must be confirmed',
          code: 'ERR_BUDGET_DELETION_LINKS_UNCONFIRMED',
        },
        { status: 409, statusText: 'Conflict' },
      );

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
  });

  it.each([true, false])(
    'should request missing totals from the previous API (success: %s)',
    async (success) => {
      const result = firstValueFrom(api.getAllBudgets$());
      httpTesting
        .expectOne(`${API_URL}/budgets`)
        .flush({ success: true, data: [budget] });
      const url = `${API_URL}/budgets?fields=totalIncome,totalExpenses,totalSavings`;
      const totals = { totalIncome: 200, totalExpenses: 60, totalSavings: 0 };
      const request = httpTesting.expectOne(url);
      if (success) {
        request.flush({
          success,
          data: [{ id: BUDGET_ID, month: 12, ...totals }],
        });
      } else {
        request.flush({}, { status: 400, statusText: 'Bad Request' });
      }
      expect(await result).toMatchObject([
        { ...budget, ...(success ? totals : {}) },
      ]);
    },
  );

  it('getAllBudgets$ returns the months from the oldest to the newest', async () => {
    const monthOf = (month: number, year: number) => ({
      ...budget,
      totalIncome: 0,
      totalSavings: 0,
      totalExpenses: 0,
      id: `550e8400-e29b-41d4-a716-4466554400${month + 10}`,
      month,
      year,
    });

    const resultPromise = firstValueFrom(api.getAllBudgets$());

    httpTesting.expectOne(`${API_URL}/budgets`).flush({
      success: true,
      data: [monthOf(2, 2025), monthOf(1, 2025), monthOf(12, 2024)],
    });

    expect(
      (await resultPromise).map(({ month, year }) => [month, year]),
    ).toEqual([
      [12, 2024],
      [1, 2025],
      [2, 2025],
    ]);
  });

  it('getBudgetWithDetails$ puts the month and its movements in one object, checking days included', async () => {
    const checkingDays = { [LINE_ID]: 12 };

    const resultPromise = firstValueFrom(api.getBudgetWithDetails$(BUDGET_ID));

    httpTesting.expectOne(`${API_URL}/budgets/${BUDGET_ID}/details`).flush({
      success: true,
      data: {
        budget,
        budgetLines: [line],
        transactions: [],
        separatedAccounts: [],
        history: null,
        checkingDays,
      },
    });

    expect(await resultPromise).toMatchObject({
      id: BUDGET_ID,
      budgetLines: [{ id: LINE_ID }],
      transactions: [],
      separatedAccounts: [],
      checkingDays,
    });
  });
});
