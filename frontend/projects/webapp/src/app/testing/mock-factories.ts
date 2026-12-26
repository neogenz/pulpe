import type {
  BudgetLine,
  Transaction,
  Budget,
  BudgetTemplate,
  TemplateLine,
  SavingsGoal,
  SavingsGoalDeletionImpact,
  SavingsGoalPlanMonth,
  SavingsGoalProgress,
  SeparatedAccountMovements,
} from 'pulpe-shared';

// ============================================================================
// Default Mock Objects
// ============================================================================

const defaultBudgetLine: BudgetLine = {
  id: 'budget-line-1',
  budgetId: 'budget-1',
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  name: 'Test Budget Line',
  amount: 1000,
  kind: 'expense',
  recurrence: 'fixed',
  isManuallyAdjusted: false,
  checkedAt: null,
  tagIds: [],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

const defaultTransaction: Transaction = {
  id: 'transaction-1',
  budgetId: 'budget-1',
  budgetLineId: null,
  name: 'Test Transaction',
  amount: 100,
  kind: 'expense',
  transactionDate: '2024-01-01',
  tagIds: [],
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
  checkedAt: null,
};

const defaultBudget: Budget = {
  id: 'budget-1',
  month: 1,
  year: 2024,
  description: 'Test Budget',
  userId: 'user-1',
  templateId: 'template-1',
  endingBalance: 0,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

const defaultBudgetTemplate: BudgetTemplate = {
  id: 'template-1',
  name: 'Test Template',
  description: 'A test template',
  userId: 'user-1',
  isDefault: false,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

const defaultTemplateLine: TemplateLine = {
  id: 'template-line-1',
  templateId: 'template-1',
  savingsGoalId: null,
  assetId: null,
  name: 'Test Template Line',
  amount: 1000,
  kind: 'expense',
  recurrence: 'fixed',
  description: 'Test template line description',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-01T00:00:00Z',
};

// ============================================================================
// Mock Factory Functions
// ============================================================================

/**
 * Creates a mock BudgetLine with type-safe overrides
 * @param overrides Partial BudgetLine properties to override defaults
 * @returns Complete BudgetLine object
 */
export function createMockBudgetLine(
  overrides?: Partial<BudgetLine>,
): BudgetLine {
  return { ...defaultBudgetLine, ...overrides };
}

/**
 * Creates a mock Transaction with type-safe overrides
 * @param overrides Partial Transaction properties to override defaults
 * @returns Complete Transaction object
 */
export function createMockTransaction(
  overrides?: Partial<Transaction>,
): Transaction {
  return { ...defaultTransaction, ...overrides };
}

/**
 * Creates a mock Budget with type-safe overrides
 * @param overrides Partial Budget properties to override defaults
 * @returns Complete Budget object
 */
export function createMockBudget(overrides?: Partial<Budget>): Budget {
  return { ...defaultBudget, ...overrides };
}

/**
 * Creates a mock BudgetTemplate with type-safe overrides
 * @param overrides Partial BudgetTemplate properties to override defaults
 * @returns Complete BudgetTemplate object
 */
export function createMockBudgetTemplate(
  overrides?: Partial<BudgetTemplate>,
): BudgetTemplate {
  return { ...defaultBudgetTemplate, ...overrides };
}

/**
 * Creates a mock TemplateLine with type-safe overrides
 * @param overrides Partial TemplateLine properties to override defaults
 * @returns Complete TemplateLine object
 */
export function createMockTemplateLine(
  overrides?: Partial<TemplateLine>,
): TemplateLine {
  return { ...defaultTemplateLine, ...overrides };
}

/** On track: 900 set aside out of 3000, a third of the way. */
export function createMockSavingsGoalProgress(
  overrides?: Partial<SavingsGoalProgress>,
): SavingsGoalProgress {
  return {
    goalId: 'goal-1',
    status: 'ACTIVE',
    startDate: null,
    targetAmount: 3000,
    targetDate: '2027-08-01',
    plannedCumulative: 1200,
    plannedProjection: 1200,
    confirmed: 900,
    initialAmount: 0,
    achievementPercent: 30,
    monthsElapsed: 3,
    monthsRemaining: 12,
    isOverdue: false,
    pace: 400,
    confirmedPace: 300,
    required: 175,
    projected: 4500,
    paceStatus: 'on_track',
    suggestCompletion: false,
    linkedLineCount: 2,
    cumulativeGap: 300,
    estimatedCompletion: { month: 6, year: 2027 },
    months: [],
    originalTargetAmount: null,
    originalCurrency: null,
    targetCurrency: null,
    exchangeRate: null,
    ...overrides,
  };
}

export function createMockSavingsGoal(
  overrides?: Partial<SavingsGoal>,
): SavingsGoal {
  return {
    id: 'goal-1',
    userId: 'user-1',
    name: 'Vacances été 2027',
    startDate: null,
    targetAmount: 3000,
    targetDate: '2027-08-01',
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** A month to come that one forecast of the goal fills. */
export function createMockPlanMonth({
  plannedAmount = 450,
  ...overrides
}: Partial<SavingsGoalPlanMonth> = {}): SavingsGoalPlanMonth {
  return {
    month: 3,
    year: 2026,
    state: 'future',
    isLocked: false,
    plannedAmount,
    confirmedAmount: 0,
    plannedCumulative: plannedAmount,
    confirmedCumulative: 0,
    lines: [
      {
        budgetLineId: '11111111-1111-4111-8111-111111111111',
        amount: plannedAmount,
        checkedAt: null,
        isManuallyAdjusted: false,
      },
    ],
    ...overrides,
  };
}

/** What deleting a goal without any link would touch: nothing. */
export function createMockDeletionImpact(
  goalId = 'goal-1',
): SavingsGoalDeletionImpact {
  return {
    goalId,
    summary: {
      templateLineCount: 0,
      templateLineTotal: 0,
      budgetCount: 0,
      budgetLineCount: 0,
      budgetLineTotal: 0,
      transactionCount: 0,
      transactionTotal: 0,
      withdrawalCount: 0,
      withdrawalTotal: 0,
    },
    templateLines: [],
    budgets: [],
    withdrawals: [],
    revision: { templateLines: [], budgetLines: [], transactions: [] },
  };
}

// ============================================================================
// Specialized Factory Functions
// ============================================================================

/**
 * Creates a mock rollover BudgetLine with isRollover property
 * This creates a special rollover line that cannot be edited
 * @param overrides Additional properties to override
 * @returns BudgetLine configured as a rollover line with isRollover flag
 */
export function createMockRolloverBudgetLine(
  overrides?: Partial<BudgetLine & { isRollover: boolean }>,
): BudgetLine & { isRollover: true } {
  const line = createMockBudgetLine({
    name: 'rollover_12_2024',
    kind: 'income',
    recurrence: 'one_off',
    ...overrides,
  });

  return {
    ...line,
    isRollover: true as const,
  };
}

/** One month as `BudgetApi.getBudgetWithDetails$` returns it. */
export function createMockBudgetDetails(overrides?: {
  budget?: Partial<Budget>;
  budgetLines?: BudgetLine[];
  transactions?: Transaction[];
  separatedAccounts?: SeparatedAccountMovements[];
}) {
  const budget = createMockBudget(overrides?.budget);
  const budgetLines = overrides?.budgetLines || [
    createMockBudgetLine({
      id: 'line-1',
      budgetId: budget.id,
      name: 'Salary',
      amount: 5000,
      kind: 'income',
    }),
    createMockBudgetLine({
      id: 'line-2',
      budgetId: budget.id,
      name: 'Rent',
      amount: 1500,
      kind: 'expense',
    }),
  ];
  const transactions = overrides?.transactions || [
    createMockTransaction({
      id: 'tx-1',
      budgetId: budget.id,
      name: 'Groceries',
      amount: 50,
      kind: 'expense',
      transactionDate: '2024-01-05',
    }),
  ];

  return {
    ...budget,
    budgetLines,
    transactions,
    separatedAccounts: overrides?.separatedAccounts ?? [],
  };
}
