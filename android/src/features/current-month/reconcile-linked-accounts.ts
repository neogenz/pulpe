import {
  accountChoices,
  type Asset,
  type AssetCategory,
  type EarlierSeparatedMonth,
  FEATURE_FLAGS,
  type SupportedCurrency,
} from "pulpe-shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import { useFeatureFlag } from "@/core/observability/feature-flags";
import { fetchEarlierSeparatedMovements } from "@/features/budgets/budget-api";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { useNetWorth } from "@/features/net-worth/net-worth-queries";

export interface LinkedAccounts {
  /** The budget side's active items in this currency, mine or owed, followed or not. Never a separated one. */
  assets: Asset[];
  /** Their Types, in the order of Mon patrimoine. */
  categories: AssetCategory[];
}

/**
 * My accounts and what I owe, for the comparison being opened — `ReconcileLinkedAccountsGate` on iOS. `undefined`
 * while they load; `null` with the flag off or a failed read: every row is a
 * free one and finishing writes nothing to « Mon patrimoine ».
 */
export function useReconcileLinkedAccounts(
  isOpen: boolean,
  currency: SupportedCurrency,
): LinkedAccounts | null | undefined {
  const isEnabled = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const netWorth = useNetWorth(isEnabled && isOpen);

  if (!isEnabled) return null;
  if (netWorth.isFetching) return undefined;
  if (netWorth.data === undefined) return null;
  const { own, owe } = accountChoices(netWorth.data.assets, {
    list: "reconcile",
    currency,
  });
  return { categories: netWorth.data.categories, assets: [...own, ...owe] };
}

/**
 * The separated accounts « Choisir » offers, with their current value: read
 * again at each opening, after each pointing and after each choice, and kept while it reads.
 */
export function useReconcileSeparatedAccounts(
  isOpen: boolean,
  currency: SupportedCurrency,
) {
  const isEnabled = useFeatureFlag(FEATURE_FLAGS.NET_WORTH);
  const netWorth = useNetWorth(isEnabled && isOpen);
  const { refetch } = netWorth;
  useEffect(() => {
    if (isEnabled && isOpen) void refetch({ cancelRefetch: false });
  }, [isEnabled, isOpen, refetch]);

  const accounts = netWorth.data
    ? accountChoices(netWorth.data.assets, { list: "reconcile", currency })
        .separated
    : [];
  return {
    accounts: isEnabled ? accounts : [],
    // The opening read failed: the cached values may be older than the budget's pointings.
    readFailed: isEnabled && netWorth.isError && !netWorth.isFetching,
    // `refetch` ignores `enabled`: with the flag off nothing is read.
    // True once the values are the server's; false when the read failed and the old ones stay.
    reread: async () => !isEnabled || !(await refetch()).isError,
  };
}

/**
 * The separated accounts' movements still to point in the months before this
 * one, read at each opening. A first read that fails is no list: the comparison
 * goes on without earlier rows; a later one keeps the last months read.
 */
export function useEarlierSeparatedMovements(
  budgetId: string,
  isEnabled: boolean,
) {
  const queryClient = useQueryClient();
  const { data, refetch } = useQuery({
    queryKey: budgetKeys.earlierSeparated(budgetId),
    queryFn: () => fetchEarlierSeparatedMovements(budgetId),
    enabled: isEnabled,
    staleTime: 0,
  });
  // A failed re-read keeps the last months read: react-query keeps `data` on error.
  const months: EarlierSeparatedMonth[] = data ?? [];
  return {
    months,
    reread: () => refetch(),
    // Pointings change this list without invalidating it: a closed comparison must not show it again.
    clear: () =>
      queryClient.removeQueries({
        queryKey: budgetKeys.earlierSeparated(budgetId),
      }),
  };
}
