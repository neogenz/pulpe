import {
  type BudgetLine,
  type Transaction,
  type TransactionKind,
} from 'pulpe-shared';
import type { BudgetConsumptionState } from './budget-item-constants';

export interface BudgetLineConsumptionDisplay {
  consumed: number;
  transactionCount: number;
  percentage: number;
  /** Label formaté ('2 dépenses', '1 revenu', etc.) */
  transactionCountLabel: string;
  hasTransactions: boolean;
  consumptionState: BudgetConsumptionState;
}

export interface TableItem {
  data: BudgetLine | Transaction;
  metadata: {
    itemType: 'budget_line' | 'transaction';
    cumulativeBalance: number;
    /** 'Saisir une dépense', etc. */
    allocationLabel: string;
    isTemplateLinked?: boolean;
    isPropagationLocked?: boolean;
    /** Show the "report to next month" menu item (one-off forecast / free transaction) — PUL-22 */
    showPostpone?: boolean;
    /** The postpone menu item is shown but greyed out — PUL-22 */
    isPostponeDisabled?: boolean;
    /**
     * Transloco key explaining why postpone is disabled (already pointed, or next
     * calendar month's budget missing — CA5). `null` when postpone is enabled — PUL-22
     */
    postponeDisabledReason?: string | null;
    /** Label of the target month for postpone tooltips/messages (e.g. "juillet") — PUL-22 */
    postponeTargetLabel?: string;
    /** Noms des transactions allouées ayant matché la recherche (contexte visuel) */
    matchingTransactionNames?: string[];
    /** PUL-17 — true quand la ligne fait partie d'une dépense lissée (spreadGroupId non-null) */
    isSpread?: boolean;
    /**
     * PUL-17 v1.1 — true quand la ligne peut être lissée sur plusieurs mois
     * (prévision `one_off`, non-revenu, pas déjà lissée, montant > 0).
     */
    canSpread?: boolean;
    /**
     * A recurring expense or saving comes back every month on its own, so its
     * menu greys out « Lisser » and « Reporter » and says why. Recurring income
     * shows neither: both explanations speak of an expense.
     */
    isRecurringOutflow?: boolean;
    /**
     * PUL-292 — true quand cette ligne Revenu est la moitié « pris sur ton
     * épargne » d'une pioche (kind income + savingsWithdrawalGroupId). Rend le
     * badge.
     */
    isSavingsWithdrawalIncome?: boolean;
    /**
     * PUL-292 — mois d'origine (mois−1) de la ligne Épargne « Remettre sur ton
     * épargne » liée (kind saving + savingsWithdrawalGroupId), déjà formaté.
     * `null` sinon. Rend le sous-titre « pris en {mois} ».
     */
    savingsWithdrawalOriginLabel?: string | null;
    /** The account of Mon patrimoine the line moves money to or from, `null` without one. */
    counterpart?: LinkedCounterpart | null;
    /**
     * État affiché par la bascule « Pointé » : `checkedAt`, ou pour un retrait
     * annoncé, sa réalisation complète.
     */
    isPointed?: boolean;
  };
}

export interface LinkedCounterpart {
  /** « Versée sur », « Dette remboursée » or « Pris sur ». */
  labelKey: string;
  name: string;
}

export interface BudgetLineTableItem extends TableItem {
  data: BudgetLine;
  consumption: BudgetLineConsumptionDisplay;
}

export interface TransactionTableItem extends TableItem {
  data: Transaction;
}

export interface GroupHeaderTableItem {
  metadata: {
    itemType: 'group_header';
    groupKind: TransactionKind;
    groupLabel: string;
    itemCount: number;
  };
}

export type TableRowItem =
  | BudgetLineTableItem
  | TransactionTableItem
  | GroupHeaderTableItem;

export function isGroupHeaderRow(
  row: TableRowItem,
): row is GroupHeaderTableItem {
  return row.metadata.itemType === 'group_header';
}

export function isDataRow(
  row: TableRowItem,
): row is BudgetLineTableItem | TransactionTableItem {
  return !isGroupHeaderRow(row);
}
