import type { SavingsGoalStatus } from 'pulpe-shared';

export const SAVINGS_GOAL_STATUS_LABEL_KEYS: Record<SavingsGoalStatus, string> =
  {
    ACTIVE: 'savingsGoals.statusActive',
    PAUSED: 'savingsGoals.statusPaused',
    COMPLETED: 'savingsGoals.statusCompleted',
  };
