import { TEST_UUIDS } from '../helpers/api-mocks';

const now = new Date().toISOString();
const currentMonth = new Date().getMonth() + 1;
const currentYear = new Date().getFullYear();

export const TEST_CONFIG = {
  // Mocked user: no real account behind it
  USER: {
    ID: TEST_UUIDS.USER_1,
    EMAIL: 'e2e-test@pulpe.local',
  },

  // Auth tokens (static for test consistency)
  TOKENS: {
    ACCESS: 'mock-access-token-e2e-static',
    REFRESH: 'mock-refresh-token-e2e-static',
  },

  // Test data - follows budgetSchema from shared/schemas.ts
  BUDGETS: {
    CURRENT_MONTH: {
      id: TEST_UUIDS.BUDGET_1,
      userId: TEST_UUIDS.USER_1,
      templateId: TEST_UUIDS.TEMPLATE_1,
      month: currentMonth,
      year: currentYear,
      description: 'E2E Test Budget',
      endingBalance: 0,
      rollover: 0,
      remaining: 2000,
      totalIncome: 5000,
      totalExpenses: 3000,
      totalSavings: 0,
      createdAt: now,
      updatedAt: now,
    },
  },

  TEMPLATES: {
    DEFAULT: {
      id: TEST_UUIDS.TEMPLATE_1,
      name: 'E2E Test Template',
      description: 'Default test template for E2E testing',
      userId: TEST_UUIDS.USER_1,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
  },
} as const;
