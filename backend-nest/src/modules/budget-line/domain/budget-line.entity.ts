import type {
  BudgetLine as BudgetLineApi,
  BudgetLineCreate,
  BudgetLineUpdate as BudgetLineUpdateApi,
  BudgetPeriod,
} from 'pulpe-shared';
import type { ClearableFx } from '@common/utils/currency-metadata.mapper';
import type {
  Tables,
  TablesInsert,
  TablesUpdate,
} from '../../../types/database.types';

export type BudgetLineRow = Tables<'budget_line'>;
export type BudgetLineInsert = TablesInsert<'budget_line'>;
export type BudgetLineUpdate = TablesUpdate<'budget_line'>;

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

/** The API's own create shape, plain amounts: the repository encrypts them. */
export type BudgetLineCreateInput = ClearableFx<
  Omit<BudgetLineCreate, 'isManuallyAdjusted'>
> & { isManuallyAdjusted?: boolean };

/** An absent key leaves the column alone, null clears it. */
export type BudgetLineUpdatePatch = ClearableFx<
  Omit<BudgetLineUpdateApi, 'id'>
>;
