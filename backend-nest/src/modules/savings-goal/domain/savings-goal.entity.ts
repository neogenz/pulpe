import type { AuthenticatedUser } from '@common/decorators/user.decorator';
import type {
  BudgetLine,
  BudgetPeriod,
  LinkedPlannedWithdrawal,
  LinkedSavingLine,
  LinkedSavingTransaction,
  SavingsGoal,
  SavingsGoalCreate,
  SavingsGoalPlanApply,
  SavingsGoalProgressResult,
  SavingsGoalReconciliation,
  SavingsGoalUpdate,
  SavingsGoalWithdrawal,
  SavingsPlanTimelineMonth,
} from 'pulpe-shared';
import type { Tables, TablesInsert } from '../../../types/database.types';

export type { SavingsGoal, SavingsGoalContribution } from 'pulpe-shared';

export type SavingsGoalRow = Tables<'savings_goal'>;
export type SavingsGoalInsert = TablesInsert<'savings_goal'>;

export type SavingsGoalCreateInput = Omit<
  SavingsGoalCreate,
  'monthlyContribution'
>;

/** `undefined` means "do not touch", `null` means "clear". */
export type SavingsGoalUpdatePatch = Omit<SavingsGoalUpdate, 'reconciliation'>;

/**
 * Everything the balance and the plan of a goal are computed from, decrypted and
 * read in one statement: `balanceRevision` certifies the rows next to it.
 */
export interface SavingsGoalLedger {
  goal: SavingsGoal;
  balanceRevision: number;
  /** The linked prévisions Épargne, each with the period of its budget. */
  lines: LinkedSavingLine[];
  /** The movements allocated to these lines. */
  transactions: LinkedSavingTransaction[];
  /** Money already taken out, placed on the period of its budget. */
  withdrawals: (SavingsGoalWithdrawal & BudgetPeriod)[];
  /** Prévisions Revenu that announce a withdrawal. */
  plannedWithdrawals: (LinkedPlannedWithdrawal & {
    budgetId: string;
    name: string;
    origin?: 'plan_linked';
  })[];
  /** Withdrawals that only exist in the plan, without a budget line. */
  planWithdrawals: LinkedPlannedWithdrawal[];
}

/**
 * Use-case result for progress — the goal, the computed formulas, and the
 * monthly timeline (ancrage → cible). `computed` carries formulas 1-11
 * (including `cumulativeGap` / `estimatedCompletion`); `months` is the
 * `buildSavingsGoalTimeline` output that feeds the trajectory chart and the
 * month-by-month plan (docs/SAVINGS.md §10.2). The mapper assembles the
 * API DTO at the controller boundary.
 */
export interface SavingsGoalProgressComputation {
  goal: SavingsGoal;
  computed: SavingsGoalProgressResult;
  months: SavingsPlanTimelineMonth[];
}

/** One line-scoped month adjustment of an applied plan (PUL-12, §4.3). */
export type SavingsGoalPlanMonthAdjustment =
  SavingsGoalPlanApply['monthAdjustments'][number];

/** Retrait direct signé : négatif = upsert, zéro = suppression. */
export type SavingsGoalPlanWithdrawalAdjustment = NonNullable<
  SavingsGoalPlanApply['planWithdrawalAdjustments']
>[number];

/**
 * Result of applying a plan (PUL-12). `updatedLines` are the decrypted budget
 * lines the RPC rewrote; `touchedBudgetIds` drives the post-commit recalc.
 */
export interface SavingsGoalPlanApplyResult {
  updatedLines: BudgetLine[];
  touchedBudgetIds: string[];
}

/**
 * Result of applying a generation-stop decision (PUL-285 CA5). `affectedLineIds`
 * are the frozen or removed budget lines; `touchedBudgetIds` drives the
 * post-commit recalc.
 */
export interface SavingsGoalGenerationStopResult {
  affectedLineIds: string[];
  touchedBudgetIds: string[];
}

export interface SavingsGoalTargetDateReconciliationCommand {
  patch: SavingsGoalUpdatePatch;
  reconciliation: {
    mode: SavingsGoalReconciliation['mode'];
    budgetLineIds: string[];
  };
  expectedTargetDate: string;
  /** The first month whose lines the new date releases. */
  minPeriodIndex: number;
}

export interface SavingsGoalTargetDateReconciliationResult {
  goal: SavingsGoal;
  touchedBudgetIds: string[];
}

/** Résultat DB de la suppression ; les budgets sont recalculés post-commit. */
export interface SavingsGoalDeletionResult {
  touchedBudgetIds: string[];
}

/**
 * Une mutation de retrait, décrite par son effet sur le stock plutôt que par
 * son verbe. Création : `debit` = montant, pas de `creditBack`. Édition :
 * `creditBack` = ancien montant, `debit` = nouveau (le disponible est donc
 * `confirmé + ancien`).
 *
 * `write` reçoit la révision de solde lue pendant la validation et la porte
 * jusqu'à la RPC, seule à pouvoir refuser une écriture devenue périmée : les
 * colonnes de montant sont chiffrées, PostgreSQL ne peut pas recalculer le
 * solde lui-même pour se défendre.
 */
export interface SavingsGoalWithdrawalWrite<T> {
  goalId: string;
  debit: number;
  creditBack?: number;
  /** Le solde est payDay-aware : le cycle de l'utilisateur situe chaque mouvement. */
  user: AuthenticatedUser;
  write: (expectedRevision: number) => Promise<T>;
}
