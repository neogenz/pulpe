import {
  type BudgetLine,
  type Transaction,
  type TransactionKind,
} from 'pulpe-shared';
import type { BudgetConsumptionState } from './budget-item-constants';

/**
 * Métadonnées d'affichage pré-calculées pour éviter les appels de fonctions dans le template
 */
export interface TableItemDisplayMetadata {
  /** Icône Material pour le type (income/expense/saving) */
  kindIcon: string;
  /** Label pour l'action d'allocation ('Saisir une dépense', etc.) */
  allocationLabel: string;
  /** Nom formaté pour l'affichage */
  displayName: string;
}

/**
 * Données de consommation pré-calculées pour une budget line
 */
export interface BudgetLineConsumptionDisplay {
  consumed: number;
  transactionCount: number;
  /** Pourcentage de consommation pré-calculé */
  percentage: number;
  /** Label formaté ('2 dépenses', '1 revenu', etc.) */
  transactionCountLabel: string;
  hasTransactions: boolean;
  /** État de consommation pré-calculé (no-transactions / healthy / near-limit / over-budget) */
  consumptionState: BudgetConsumptionState;
}

/**
 * Simple table item using composition
 */
export interface TableItem {
  data: BudgetLine | Transaction;
  metadata: {
    itemType: 'budget_line' | 'transaction';
    cumulativeBalance: number;
    isTemplateLinked?: boolean;
    isPropagationLocked?: boolean;
    canResetFromTemplate?: boolean;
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
    /** PUL-17 — clé du groupe de lissage, pour ouvrir la vue des occurrences cross-mois */
    spreadGroupId?: string | null;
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
  } & TableItemDisplayMetadata;
}

export interface LinkedCounterpart {
  /** « Versée sur », « Dette remboursée » or « Pris sur ». */
  labelKey: string;
  name: string;
}

/**
 * ViewModel enrichi pour les budget lines avec données de consommation
 */
export interface BudgetLineTableItem extends TableItem {
  data: BudgetLine;
  consumption?: BudgetLineConsumptionDisplay;
}

/**
 * ViewModel pour les transactions (sans données de consommation)
 */
export interface TransactionTableItem extends TableItem {
  data: Transaction;
}

/**
 * Header de groupe pour la séparation visuelle par type
 */
export interface GroupHeaderTableItem {
  metadata: {
    itemType: 'group_header';
    groupKind: TransactionKind;
    groupLabel: string;
    groupIcon: string;
    itemCount: number;
  };
}

/**
 * Union type pour toutes les lignes de la table
 */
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
