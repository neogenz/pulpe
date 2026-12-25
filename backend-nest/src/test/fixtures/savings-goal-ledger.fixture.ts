import type {
  SavingsGoal,
  SavingsGoalLedger,
} from '@modules/savings-goal/domain/savings-goal.entity';

/** A dated goal nothing is linked to yet; each test gives what it is about. */
export const savingsGoalLedger = ({
  goal,
  ...overrides
}: Partial<Omit<SavingsGoalLedger, 'goal'>> & {
  goal?: Partial<SavingsGoal>;
} = {}): SavingsGoalLedger => ({
  goal: {
    id: 'goal-1',
    userId: 'user-1',
    name: 'Maison',
    startDate: null,
    targetAmount: 12_000,
    targetDate: '2099-12-15',
    status: 'ACTIVE',
    createdAt: '2026-01-10T08:00:00Z',
    updatedAt: '2026-01-10T08:00:00Z',
    originalTargetAmount: null,
    originalCurrency: null,
    targetCurrency: null,
    exchangeRate: null,
    initialAmount: null,
    ...goal,
  },
  balanceRevision: 7,
  lines: [],
  transactions: [],
  withdrawals: [],
  plannedWithdrawals: [],
  planWithdrawals: [],
  ...overrides,
});
