import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { queryClient } from "@/core/query/query-client";
import { invalidateUserSettings } from "@/core/user-settings/user-settings-queries";
import { useVaultStore } from "@/core/vault/vault-store";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { goalKeys } from "@/features/savings-goals/goals-queries";
import { templateKeys } from "@/features/templates/template-queries";
import { createOnce } from "@/features/transactions/transaction-mutations";
import type { TransactionCreate } from "pulpe-shared";

import { followAccounts } from "./follow-accounts";
import {
  createAsset,
  createAssetCategory,
  createTransfer,
  deleteAsset,
  deleteTransfer,
  fetchAssetBudgetImpact,
  fetchNetWorth,
  recordAssetSnapshots,
  renameAssetCategory,
  updateAsset,
  updateTransfer,
} from "./net-worth-api";
import { assetHistoryQueryOptions } from "./asset-history-query";
import { netWorthKeys } from "./net-worth-keys";

export { netWorthKeys };

/**
 * Silent when nothing went stale: a budget write only marks this read stale.
 * A read already under way is joined, not restarted: a screen opening fetches
 * and asks again on focus in the same breath.
 */
export function refetchStaleNetWorth(): Promise<void> {
  return queryClient.refetchQueries(
    {
      queryKey: netWorthKeys.all,
      stale: true,
      type: "active",
    },
    { cancelRefetch: false },
  );
}

/** Values are decrypted server-side: no read before the vault is open. */
export function useNetWorth(isWanted = true) {
  const isUnlocked = useVaultStore((state) => state.status === "unlocked");

  return useQuery({
    queryKey: netWorthKeys.all,
    queryFn: fetchNetWorth,
    enabled: isUnlocked && isWanted,
  });
}

/**
 * An element and its history, page by page. The element comes with every page;
 * the first one is the freshest, since a refetch reloads the pages in order.
 */
export function useAssetHistory(assetId: string) {
  const isUnlocked = useVaultStore((state) => state.status === "unlocked");

  return useInfiniteQuery({
    ...assetHistoryQueryOptions(assetId),
    enabled: isUnlocked,
  });
}

/**
 * What a side change or a deletion moves, read fresh each time: a stale read
 * could announce figures the budget no longer has.
 */
export function useAssetBudgetImpact(
  assetId: string | null,
  separatedFromBudget: boolean,
) {
  return useQuery({
    queryKey: netWorthKeys.budgetImpact(assetId ?? "", separatedFromBudget),
    queryFn: () => fetchAssetBudgetImpact(assetId ?? "", separatedFromBudget),
    enabled: assetId !== null,
    staleTime: 0,
    gcTime: 0,
  });
}

/** One read carries totals, Types and assets, so every write refreshes it whole. */
function useNetWorthMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: netWorthKeys.all }),
  });
}

/** « Oui » to « compte-t-il déjà dans ton budget ? » writes a Dépense in the month: the budget is read again. */
export function useCreateAsset() {
  return useNetWorthMutation(
    async (payload: Parameters<typeof createAsset>[0]) => {
      const record = await createAsset(payload);
      if (payload.fundedFromBudget === true) await invalidateBudgetReads();
      return record;
    },
  );
}

/**
 * The server moves the account's movements to the other side and recomputes
 * every month they touch: the months and the templates read it again.
 */
function invalidateBudgetReads() {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: budgetKeys.all }),
    queryClient.invalidateQueries({ queryKey: templateKeys.all }),
  ]);
}

/** Separating an account clears the default account on the server: read the settings again. */
export function useUpdateAsset() {
  return useNetWorthMutation(
    async (input: Parameters<typeof updateAsset>[0]) => {
      const record = await updateAsset(input);
      // A rename also changes the title of the account's section in the months.
      if (
        input.changes.separatedFromBudget !== undefined ||
        input.changes.name !== undefined
      ) {
        await invalidateBudgetReads();
      }
      if (input.changes.separatedFromBudget === true) {
        await invalidateUserSettings();
      }
      // While it was archived its history answered 404, and TanStack keeps that error until the next read lands.
      if (input.changes.archived === false) {
        queryClient.removeQueries({
          queryKey: netWorthKeys.history(input.assetId),
          predicate: (query) => query.state.status === "error",
        });
      }
      return record;
    },
  );
}

/** A deleted account's movements lose it, so the months move whichever side it was on. */
export function useDeleteAsset() {
  return useNetWorthMutation(async (assetId: string) => {
    const result = await deleteAsset(assetId);
    await invalidateBudgetReads();
    return result;
  });
}

export function useRecordAssetSnapshots() {
  return useNetWorthMutation(recordAssetSnapshots);
}

/** A transfer moves no budget figure: only the accounts and their histories are read again. */
export function useCreateTransfer() {
  return useNetWorthMutation(createTransfer);
}

/**
 * A cross-side transfer (`Budget ↔ Séparé`) writes a checked free movement:
 * actively invalidates `netWorthKeys.all` (via `useNetWorthMutation`, no
 * `refetchType: "none"`) AND the budget/goal reads (PUL-396). The payload
 * carries a client id, so a retry after a lost answer reads the row back
 * instead of moving the money twice; the reads are refreshed on a failure too,
 * since it may have landed.
 */
export function useCreateCrossSideTransfer() {
  return useNetWorthMutation(async (payload: TransactionCreate) => {
    try {
      return await createOnce(payload);
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: budgetKeys.details() }),
        queryClient.invalidateQueries({ queryKey: budgetKeys.list() }),
        queryClient.invalidateQueries({ queryKey: goalKeys.all }),
      ]);
    }
  });
}

export function useUpdateTransfer() {
  return useNetWorthMutation(updateTransfer);
}

export function useDeleteTransfer() {
  return useNetWorthMutation(deleteTransfer);
}

export function useCreateAssetCategory() {
  return useNetWorthMutation(createAssetCategory);
}

export function useRenameAssetCategory() {
  return useNetWorthMutation(renameAssetCategory);
}

export function useFollowAccounts() {
  return useNetWorthMutation(followAccounts);
}
