import {
  type MutationFunctionContext,
  useMutation,
  useQuery,
} from "@tanstack/react-query";

import { budgetKeys } from "@/features/budgets/budget-queries";
import { refreshAllMonths } from "@/features/budgets/refresh-after-write";
import { useVaultStore } from "@/core/vault/vault-store";

import {
  createSpread,
  fetchSpreadOccurrences,
  spreadExistingLine,
} from "./spread-api";

// Under the budget details, so pointing or editing one month of a spread
// refreshes the tracker with the month itself.
export const spreadKeys = {
  occurrences: (groupId: string) =>
    [...budgetKeys.details(), "spread-occurrences", groupId] as const,
};

/**
 * A spread writes into several months at once, so both mutations sweep every
 * month rather than the written one: the months the server had to create along
 * the way are new list entries and new periods. A goal-linked line hands its
 * goal to every part, so the goal pages are swept too.
 */
function onSuccess(
  _data: unknown,
  _input: unknown,
  _none: unknown,
  { client }: MutationFunctionContext,
) {
  void refreshAllMonths(client);
}

export function useCreateSpread() {
  return useMutation({ mutationFn: createSpread, onSuccess });
}

export function useSpreadExistingLine() {
  return useMutation({ mutationFn: spreadExistingLine, onSuccess });
}

export function useSpreadOccurrences(spreadGroupId: string | null) {
  const isVaultUnlocked = useVaultStore((state) => state.status === "unlocked");

  return useQuery({
    queryKey: spreadKeys.occurrences(spreadGroupId ?? "none"),
    queryFn: () => fetchSpreadOccurrences(spreadGroupId as string),
    enabled: spreadGroupId !== null && isVaultUnlocked,
  });
}
