/**
 * What the mocked API answers when a test does not override the route,
 * checked against the shared contracts.
 */

import type { Request } from '@playwright/test';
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

const RECOVERY_KEY = { recoveryKey: 'AAAA-BBBB-CCCC-DDDD' };
const EMPTY_LIST = { success: true, data: [] };
const VERSIONS = { minVersion: '0.0.1', latestVersion: '0.0.1' };

type Answer = object | null | ((request: Request) => object);

/** The first row that matches answers, so a precise URL comes before the one it contains. `null` is a 204. */
export const DEFAULT_API: readonly [
  method: 'GET' | 'PUT' | 'ANY',
  url: RegExp,
  answer: Answer,
][] = [
  ['ANY', /maintenance\/status/, { maintenanceMode: false, message: null }],
  ['ANY', /budgets\/exists/, { hasBudget: true }],
  ['ANY', /transactions\/exists/, { hasTransaction: false }],
  [
    'ANY',
    /budgets.*\/details/,
    createBudgetDetailsMock(TEST_CONFIG.BUDGETS.CURRENT_MONTH.id, {
      budget: TEST_CONFIG.BUDGETS.CURRENT_MONTH,
    }),
  ],
  [
    'ANY',
    /budgets/,
    {
      success: true,
      data: [TEST_CONFIG.BUDGETS.CURRENT_MONTH],
    } satisfies BudgetListResponse,
  ],
  ['GET', /users\/settings/, { success: true, data: { payDayOfMonth: null } }],
  [
    'PUT',
    /users\/settings/,
    (request) => ({ success: true, data: request.postDataJSON() }),
  ],
  [
    'ANY',
    /encryption\/salt/,
    { salt: '0'.repeat(32), kdfIterations: 1, hasRecoveryKey: true },
  ],
  ['ANY', /encryption\/(setup|regenerate)-recovery/, RECOVERY_KEY],
  ['ANY', /encryption\/validate-key/, null],
  [
    'ANY',
    /encryption\/change-pin/,
    {
      keyCheck: 'e2e-mock-key-check',
      recoveryKey: 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGHH-IIJJ',
    },
  ],
  [
    'ANY',
    /app\/version/,
    {
      success: true,
      data: { android: VERSIONS, ios: VERSIONS, web: VERSIONS },
    },
  ],
  ['GET', /\/tags(\?.*)?$/, EMPTY_LIST],
  ['GET', /\/savings-goals\/[^/]+\/withdrawals(\?.*)?$/, EMPTY_LIST],
  ['GET', /\/savings-goals(\?.*)?$/, EMPTY_LIST],
  [
    'ANY',
    /budget-templates\/[^/]+\/lines/,
    {
      success: true,
      data: [
        templateLine(TEST_UUIDS.LINE_1, 'Salaire', 5000, 'income'),
        templateLine(TEST_UUIDS.LINE_2, 'Loyer', 1800, 'expense'),
        templateLine(TEST_UUIDS.LINE_3, 'Courses', 600, 'expense'),
        templateLine(TEST_UUIDS.LINE_4, 'Transport', 200, 'expense'),
        templateLine(TEST_UUIDS.LINE_5, 'Épargne', 500, 'saving'),
      ],
    } satisfies TemplateLineListResponse,
  ],
  [
    'ANY',
    /budget-templates\/[^/]+$/,
    {
      success: true,
      data: TEST_CONFIG.TEMPLATES.DEFAULT,
    } satisfies BudgetTemplateResponse,
  ],
  [
    'ANY',
    /budget-templates/,
    {
      success: true,
      data: [TEST_CONFIG.TEMPLATES.DEFAULT],
    } satisfies BudgetTemplateListResponse,
  ],
];
