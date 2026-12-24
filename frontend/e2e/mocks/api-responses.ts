/**
 * Default API responses for E2E tests, checked against the shared contracts.
 */

import type {
  BudgetListResponse,
  BudgetTemplateListResponse,
  BudgetTemplateResponse,
  TemplateLineListResponse,
} from 'pulpe-shared';
import { TEST_CONFIG } from '../config/test-config';
import { createBudgetDetailsMock, TEST_UUIDS } from '../helpers/api-mocks';

const templateLine = (
  id: string,
  name: string,
  amount: number,
  kind: 'income' | 'expense' | 'saving',
): TemplateLineListResponse['data'][number] => ({
  id,
  templateId: TEST_CONFIG.TEMPLATES.DEFAULT.id,
  savingsGoalId: null,
  assetId: null,
  name,
  amount,
  kind,
  recurrence: 'fixed',
  description: '',
  createdAt: TEST_CONFIG.TEMPLATES.DEFAULT.createdAt,
  updatedAt: TEST_CONFIG.TEMPLATES.DEFAULT.updatedAt,
});

export const createMockSuccessResponse = () => ({ success: true, data: {} });

export const MOCK_API_RESPONSES = {
  auth: {
    user: { id: TEST_CONFIG.USER.ID, email: TEST_CONFIG.USER.EMAIL },
    session: {
      access_token: TEST_CONFIG.TOKENS.ACCESS,
      user: { id: TEST_CONFIG.USER.ID, email: TEST_CONFIG.USER.EMAIL },
    },
  },
  budgets: {
    success: true,
    data: [TEST_CONFIG.BUDGETS.CURRENT_MONTH],
  } satisfies BudgetListResponse,
  budgetDetails: createBudgetDetailsMock(TEST_CONFIG.BUDGETS.CURRENT_MONTH.id, {
    budget: TEST_CONFIG.BUDGETS.CURRENT_MONTH,
  }),
  templates: {
    success: true,
    data: [TEST_CONFIG.TEMPLATES.DEFAULT],
  } satisfies BudgetTemplateListResponse,
  templateDetail: {
    success: true,
    data: TEST_CONFIG.TEMPLATES.DEFAULT,
  } satisfies BudgetTemplateResponse,
  templateLines: {
    success: true,
    data: [
      templateLine(TEST_UUIDS.LINE_1, 'Salaire', 5000, 'income'),
      templateLine(TEST_UUIDS.LINE_2, 'Loyer', 1800, 'expense'),
      templateLine(TEST_UUIDS.LINE_3, 'Courses', 600, 'expense'),
      templateLine(TEST_UUIDS.LINE_4, 'Transport', 200, 'expense'),
      templateLine(TEST_UUIDS.LINE_5, 'Épargne', 500, 'saving'),
    ],
  } satisfies TemplateLineListResponse,
  success: createMockSuccessResponse(),
} as const;
