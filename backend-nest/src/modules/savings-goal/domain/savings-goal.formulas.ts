import type { SavingsGoalProgressInput } from 'pulpe-shared';
import type { SavingsGoalLedger } from './savings-goal.entity';

/** What the progress and timeline calculators of `pulpe-shared` ask of a goal. */
export function toProgressInput(
  ledger: SavingsGoalLedger,
  payDayOfMonth: number | null | undefined,
): SavingsGoalProgressInput {
  const { goal } = ledger;
  return {
    targetAmount: goal.targetAmount,
    status: goal.status,
    createdAt: goal.createdAt,
    startDate: goal.startDate,
    targetDate: goal.targetDate,
    payDayOfMonth,
    initialAmount: goal.initialAmount ?? 0,
    lines: ledger.lines,
    transactions: ledger.transactions,
    withdrawals: ledger.withdrawals,
    plannedWithdrawals: [
      ...ledger.plannedWithdrawals,
      ...ledger.planWithdrawals,
    ],
  };
}
