/**
 * @fileoverview Export public des calculateurs métier
 *
 * NOTE IMPORTANTE: Les imports utilisent l'extension .js (pas .ts) car ce package
 * est compilé en ESM natif pour Node.js. C'est une exigence stricte de Node.js
 * pour la résolution des modules ESM, même si nous écrivons en TypeScript.
 *
 * Sans ces extensions .js, l'application crash en production avec ERR_MODULE_NOT_FOUND.
 * Voir shared/README.md section "Résolution des Modules ESM" pour plus de détails.
 */

export {
  BudgetFormulas,
  isOutflowKind,
  TIGHT_BUDGET_THRESHOLD_PERCENT,
  type Consumption,
  type EmotionState,
  type TemplateTotals,
} from './budget-formulas.js';
export {
  spreadOccurrenceItems,
  spreadRealizedAmount,
  spreadTracker,
  type SpreadOccurrenceItem,
  type SpreadTracker,
} from './spread-progress.js';
export {
  calculateBalanceTrajectory,
  trendBalance,
  type BalanceTrajectory,
  type BalanceTrajectoryInput,
  type BalanceTrajectoryPoint,
} from './balance-trajectory.js';
export { splitTotalPreserving } from './spread-split.js';
export {
  availableAfterNote,
  bankBreakdown,
  comparisonScreen,
  gapClosedByChecks,
  chosenUncheckedMovements,
  isSalaryMaybeEarly,
  matchedBreakdown,
  parseAccountAmount,
  partlySpentBudgetLines,
  rankedPointingCandidates,
  reconciliationVerdict,
  summarizeAccounts,
  type AccountAmount,
  type AccountsSummary,
  type BankBreakdown,
  type ComparisonScreen,
  type MatchedBreakdown,
  type PartlySpentBudgetLine,
  type PointingSource,
  type RankedPointingCandidate,
  type ReconciliationVerdict,
  type SeparatedCandidates,
  type SeparatedDeduction,
} from './account-reconciliation.js';
export {
  PACE_TOLERANCE_PERCENT,
  MAX_ESTIMATED_HORIZON_MONTHS,
  calculatePaceStatus,
  computeSavingsGoalProgress,
  remainingPlannedWithdrawal,
  suggestedMonthlyContribution,
  type LinkedPlannedWithdrawal,
  type LinkedSavingLine,
  type LinkedSavingTransaction,
  type LinkedSavingWithdrawal,
  type SavingsGoalProgressInput,
  type SavingsGoalProgressResult,
  type SuggestedMonthlyContributionInput,
} from './savings-goal-progress.js';
export {
  buildSavingsGoalTimeline,
  simulateSavingsPlan,
  redistributeRemainingEffort,
  allocateMonthAmountToLines,
  currentPlanMovement,
  isContributivePlanMonth,
  isOpenPlanMonth,
  type SavingsPlanMonthState,
  type SavingsPlanLine,
  type SavingsPlanTimelineMonth,
  type SavingsPlanAdjustment,
  type SavingsPlanSimulatedMonth,
  type SavingsPlanSimulationResult,
  type RedistributeRemainingEffortResult,
  type AllocatableLine,
} from './savings-goal-plan.js';
export {
  getBudgetPeriodForDate,
  isInCurrentBudgetPeriod,
  compareBudgetPeriods,
  isPastBudgetPeriod,
  getBudgetPeriodDates,
  formatBudgetPeriod,
  periodIndex,
  periodFromIndex,
  parseIsoDateLocal,
  type BudgetPeriod,
  type BudgetPeriodDates,
} from './budget-period.js';
export {
  accountChoices,
  counterpartLabel,
  isAccountOffered,
  keptCounterpart,
  keptTransferTo,
  movementSide,
  nameStartsWithVowel,
  offersTransfer,
  separatedAccountIds,
  splitBySide,
  transferToHint,
  type AccountChoices,
  type AccountListRequest,
  type AccountSide,
  type CounterpartLabel,
  type ReconcileListRequest,
  type SideAccount,
  type SideMovements,
  type StoredCounterpart,
  type TransferToHint,
} from './account-sides.js';
export {
  accountSign,
  countedCents,
  lineEvents,
  linkedAssetSign,
  linkSign,
  retainedMoves,
  toCents,
  toUnits,
  transferCounts,
  transferredSince,
  transferSign,
  type AssetMovements,
  type CheckedReal,
  type FreeMovement,
  type MoveEvent,
  type MovementLine,
  type RetainedMove,
  type TransferMove,
  type ValueAccount,
} from './account-value.js';
export {
  movementEffect,
  templateLineEffect,
  transferEffect,
  type AccountEffect,
  type AvailableEffect,
  type EffectAccount,
  type EffectItem,
  type MovementEffect,
  type MovementEffectInput,
  type TransferItem,
} from './movement-effect.js';
export type * from '../types.js';
