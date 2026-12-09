import { type Transaction as TransactionApi } from 'pulpe-shared';
import { mapCurrencyMetadataToApi } from './currency-metadata.mapper';

export interface TransactionApiSource {
  id: string;
  createdAt: string;
  updatedAt: string;
  budgetId: string;
  budgetLineId: string | null;
  /** Optionnel comme `tagIds` : les projections RPC ne le relisent pas toutes. */
  accountId?: string | null;
  /** Compte d'en face d'un mouvement libre (PUL-396). */
  assetId?: string | null;
  amount: number;
  name: string;
  kind: TransactionApi['kind'];
  transactionDate: string;
  /** Optionnel: les projections RPC (budget/budget-line) ne joignent pas les tags. */
  tagIds?: string[];
  checkedAt: string | null;
  originalAmount: number | null;
  originalCurrency: string | null;
  targetCurrency: string | null;
  exchangeRate: number | null;
  /**
   * Origine d'épargne (PUL-329). Optionnels comme `tagIds` : les projections
   * RPC (budget, budget-line) ne sélectionnent pas ces colonnes, et un revenu
   * ordinaire n'en a de toute façon aucune.
   */
  sourceSavingsGoalId?: string | null;
  sourceSavingsGoalName?: string | null;
}

export function mapTransactionToApi(
  entity: TransactionApiSource,
): TransactionApi {
  return {
    id: entity.id,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
    budgetId: entity.budgetId,
    budgetLineId: entity.budgetLineId,
    accountId: entity.accountId ?? null,
    assetId: entity.assetId ?? null,
    amount: entity.amount,
    name: entity.name,
    kind: entity.kind,
    transactionDate: entity.transactionDate,
    tagIds: entity.tagIds,
    checkedAt: entity.checkedAt,
    sourceSavingsGoalId: entity.sourceSavingsGoalId ?? null,
    sourceSavingsGoalName: entity.sourceSavingsGoalName ?? null,
    ...mapCurrencyMetadataToApi({
      original_amount: entity.originalAmount,
      original_currency: entity.originalCurrency,
      target_currency: entity.targetCurrency,
      exchange_rate: entity.exchangeRate,
    }),
  };
}

export function mapTransactionsToApi(
  entities: readonly TransactionApiSource[],
): TransactionApi[] {
  return entities.map((entity) => mapTransactionToApi(entity));
}
