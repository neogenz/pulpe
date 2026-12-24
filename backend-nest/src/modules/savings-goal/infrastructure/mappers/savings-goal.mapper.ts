import type {
  LinkedSavingLine,
  SavingsGoalFutureLine,
  SavingsGoalProgress,
} from 'pulpe-shared';
import type { SavingsGoalProgressComputation } from '../../domain/savings-goal.entity';

export function toProgressApi({
  goal,
  computed,
  months,
}: SavingsGoalProgressComputation): SavingsGoalProgress {
  return {
    goalId: goal.id,
    status: goal.status,
    startDate: goal.startDate,
    targetAmount: goal.targetAmount,
    targetDate: goal.targetDate,
    ...computed,
    months,
    originalTargetAmount: goal.originalTargetAmount ?? null,
    originalCurrency: goal.originalCurrency ?? null,
    targetCurrency: goal.targetCurrency ?? null,
    exchangeRate: goal.exchangeRate ?? null,
  };
}

/** The lines a generation stop would freeze or remove (PUL-285 CA5). */
export function toFutureLinesApi(
  lines: LinkedSavingLine[],
): SavingsGoalFutureLine[] {
  return lines.map((line) => ({
    budgetLineId: line.id,
    amount: line.amount,
    month: line.month,
    year: line.year,
  }));
}
