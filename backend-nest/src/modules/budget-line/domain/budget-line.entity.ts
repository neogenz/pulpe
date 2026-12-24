import type {
  BudgetLine as BudgetLineApi,
  BudgetPeriod,
  SupportedCurrency,
} from 'pulpe-shared';
import type {
  Database,
  Tables,
  TablesInsert,
  TablesUpdate,
} from '../../../types/database.types';

export type BudgetLineRow = Tables<'budget_line'>;
export type BudgetLineInsert = TablesInsert<'budget_line'>;
export type BudgetLineUpdate = TablesUpdate<'budget_line'>;

type TransactionKind = Database['public']['Enums']['transaction_kind'];
type TransactionRecurrence =
  Database['public']['Enums']['transaction_recurrence'];

/**
 * The API shape itself, decrypted by the repository: controllers send it as is.
 * The keys the schema leaves optional for an older server are always set here.
 */
export type BudgetLine = BudgetLineApi &
  Required<
    Pick<
      BudgetLineApi,
      | 'accountId'
      | 'tagIds'
      | 'spreadGroupId'
      | 'savingsWithdrawalGroupId'
      | 'sourceSavingsGoalId'
      | 'sourceSavingsGoalName'
    >
  >;

/**
 * Ce que le contrôle d'accès rapporte de la ligne au passage. Les deux colonnes
 * ne sont pas chiffrées, donc la requête qui prouve la propriété les rapporte
 * sans coût : un appelant qui a besoin de ces deux états n'a pas à relire la
 * ligne entière derrière.
 */
export interface BudgetLineAccess {
  sourceSavingsGoalId: string | null;
  checkedAt: string | null;
}

/**
 * Decrypted spread SOURCE: a budget_line plus its budget's month/year (M0),
 * fetched in one join so the use case stays I/O-free (PUL-17 v1.1).
 */
export type SpreadSourceLine = Omit<BudgetLine, 'tagIds'> & BudgetPeriod;

/**
 * PUL-17 v1.1 (Defect 2): the source entity to delete ATOMICALLY inside the
 * `create_budget_lines_spread` RPC (same all-or-nothing transaction as the
 * fan-out insert). The discriminated `type` selects which guarded RPC delete
 * runs — the additive create flow passes no source at all.
 */
export type SpreadDeleteSource =
  | { type: 'budget_line'; id: string }
  | { type: 'transaction'; id: string };

/**
 * PUL-292: the two inputs of a savings-withdrawal pair — the income landing on
 * the viewed month M and the repayment saving landing on M+1. Named fields (not
 * an array) so the repository can never swap the sides.
 */
export interface SavingsWithdrawalPairInputs {
  income: BudgetLineCreateInput;
  saving: BudgetLineCreateInput;
}

/**
 * PUL-292: which side(s) of a savings-withdrawal pair a grouped deletion
 * removes — `pair` deletes both lines, `repayment` keeps the income of M and
 * deletes only the M+1 saving.
 */
export type SavingsWithdrawalDeleteScope = 'pair' | 'repayment';

/**
 * Repo write input for inserts. Plain numbers — repo encrypts internally.
 */
export interface BudgetLineCreateInput {
  id?: string;
  budgetId: string;
  templateLineId?: string | null;
  savingsGoalId?: string | null;
  assetId?: string | null;
  accountId?: string | null;
  /**
   * Objectif source d'un retrait planifié. Seul l'identifiant est écrit : le
   * nom instantané est posé par le trigger qui valide déjà le tenant, donc les
   * deux ne peuvent pas diverger.
   */
  sourceSavingsGoalId?: string | null;
  name: string;
  amount: number;
  originalAmount?: number | null;
  originalCurrency?: SupportedCurrency | null;
  targetCurrency?: SupportedCurrency | null;
  exchangeRate?: number | null;
  kind: TransactionKind;
  recurrence: TransactionRecurrence;
  tagIds?: string[];
  isManuallyAdjusted?: boolean;
  checkedAt?: string | null;
}

/**
 * Repo write patch for partial updates. Plain numbers — repo encrypts internally.
 *
 * Currency metadata fields use `undefined` to mean "do not touch", `null` to mean "clear".
 */
export interface BudgetLineUpdatePatch {
  name?: string;
  amount?: number;
  originalAmount?: number | null;
  originalCurrency?: SupportedCurrency | null;
  targetCurrency?: SupportedCurrency | null;
  exchangeRate?: number | null;
  kind?: TransactionKind;
  recurrence?: TransactionRecurrence;
  templateLineId?: string | null;
  savingsGoalId?: string | null;
  assetId?: string | null;
  accountId?: string | null;
  /** présent = remplace l'ensemble des tags ; absent = ne touche pas */
  tagIds?: string[];
  isManuallyAdjusted?: boolean;
  checkedAt?: string | null;
}
