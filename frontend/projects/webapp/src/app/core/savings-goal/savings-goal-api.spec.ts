import { TestBed } from '@angular/core/testing';
import { provideApiForTest, testRoutes } from '@app/testing/api-testing';
import {
  createMockDeletionImpact,
  createMockSavingsGoal,
  createMockSavingsGoalProgress,
} from '@app/testing/mock-factories';
import type { SavingsGoalDeletionCommand } from 'pulpe-shared';
import { beforeEach, describe } from 'vitest';
import { SavingsGoalApi } from './savings-goal-api';

const GOAL_ID = '68c73361-c59b-4ce4-9e6a-0843505a08d5';
const LINE_ID = '3a15195c-2be2-4b64-a4a3-e064f34cb44b';
const BUDGET_ID = 'c2c15b83-9975-4534-a6be-30a19f2f1389';
const TRANSACTION_ID = '4f8f011f-3312-4676-9b18-3b237db2d40c';

const impact = createMockDeletionImpact(GOAL_ID);
const deletion: SavingsGoalDeletionCommand = {
  mode: 'goal_and_forecasts',
  revision: impact.revision,
};
const freePot = { startDate: null, targetAmount: null, targetDate: null };
const contribution = {
  lineId: LINE_ID,
  name: 'Épargne mensuelle',
  amount: 500,
  checkedAt: '2026-07-02T18:00:00.000Z',
  budgetMonth: 7,
  budgetYear: 2026,
  transactions: [
    {
      id: TRANSACTION_ID,
      budgetId: BUDGET_ID,
      budgetLineId: LINE_ID,
      name: 'macbook1',
      amount: 150,
      kind: 'saving',
      transactionDate: '2026-07-02T10:00:00.000Z',
      checkedAt: '2026-07-02T10:00:00.000Z',
      createdAt: '2026-07-02T10:00:00.000Z',
      updatedAt: '2026-07-02T10:00:00.000Z',
    },
  ],
};

describe('SavingsGoalApi', () => {
  let api: SavingsGoalApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideApiForTest()] });
    api = TestBed.inject(SavingsGoalApi);
  });

  testRoutes([
    {
      call: () => api.getProgress$(GOAL_ID),
      sends: `GET /savings-goals/${GOAL_ID}/progress`,
      answer: {
        success: true,
        data: createMockSavingsGoalProgress({ goalId: GOAL_ID }),
      },
    },
    {
      // An overdue goal has no required amount and no pace.
      call: () => api.getProgress$(GOAL_ID),
      sends: `GET /savings-goals/${GOAL_ID}/progress`,
      answer: {
        success: true,
        data: createMockSavingsGoalProgress({
          goalId: GOAL_ID,
          isOverdue: true,
          monthsRemaining: -2,
          required: null,
          paceStatus: null,
          projected: 900,
        }),
      },
    },
    {
      // A null clears the field: it must not become 0 or go missing.
      call: () => api.update$(GOAL_ID, freePot),
      sends: `PATCH /savings-goals/${GOAL_ID}`,
      body: freePot,
      answer: {
        success: true,
        data: createMockSavingsGoal({
          id: GOAL_ID,
          userId: '00000000-0000-4000-8000-000000000001',
          ...freePot,
        }),
      },
    },
    {
      call: () => api.getFutureLines$(GOAL_ID, '2027-07-24'),
      sends: `GET /savings-goals/${GOAL_ID}/future-lines?targetDate=2027-07-24`,
      answer: { success: true, data: [] },
    },
    {
      call: () => api.getContributions$(GOAL_ID),
      sends: `GET /savings-goals/${GOAL_ID}/contributions`,
      answer: { success: true, data: [contribution] },
    },
    {
      call: () => api.getDeletionImpact$(GOAL_ID),
      sends: `GET /savings-goals/${GOAL_ID}/deletion-impact`,
      answer: { success: true, data: impact },
    },
    {
      call: () => api.applyDeletion$(GOAL_ID, deletion),
      sends: `POST /savings-goals/${GOAL_ID}/deletion`,
      body: deletion,
      answer: { success: true, message: 'deleted' },
    },
    {
      call: () => api.getWithdrawalOptions$(),
      sends: 'GET /savings-goals/withdrawal-options',
      answer: {
        success: true,
        data: [
          {
            goalId: GOAL_ID,
            name: 'Maison',
            status: 'ACTIVE',
            availableAmount: 10000,
            currency: 'CHF',
          },
        ],
      },
    },
    {
      call: () => api.getWithdrawals$(GOAL_ID),
      sends: `GET /savings-goals/${GOAL_ID}/withdrawals`,
      answer: {
        success: true,
        data: [
          {
            transactionId: TRANSACTION_ID,
            budgetId: BUDGET_ID,
            name: 'Apport cuisine',
            transactionDate: '2026-08-01T10:00:00.000Z',
            amount: 4500,
          },
        ],
        planned: [],
        planOnly: [],
      },
    },
  ]);
});
