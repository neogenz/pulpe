import {
  accountChoices,
  type Asset,
  type AssetCategory,
  FEATURE_FLAGS,
  type SupportedCurrency,
} from "pulpe-shared";
import { useEffect } from "react";

import { useFeatureFlag } from "@/core/observability/feature-flags";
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
    // `refetch` ignores `enabled`: with the flag off nothing is read.
    // True once the values are the server's; false when the read failed and the old ones stay.
    reread: async () => !isEnabled || !(await refetch()).isError,
  };
}
