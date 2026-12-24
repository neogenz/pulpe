import {
  type MutationFunctionContext,
  useMutation,
  useQuery,
} from "@tanstack/react-query";

import { useVaultStore } from "@/core/vault/vault-store";
import { budgetKeys } from "@/features/budgets/budget-queries";

import { createTag, deleteTag, fetchTags, renameTag } from "./tag-api";

export const tagKeys = {
  all: ["tags"] as const,
};

/**
 * The user's whole tag list, which is small and changes rarely — every picker
 * reads this one query rather than fetching per form.
 */
export function useTags() {
  const isVaultUnlocked = useVaultStore((state) => state.status === "unlocked");

  return useQuery({
    queryKey: tagKeys.all,
    queryFn: fetchTags,
    enabled: isVaultUnlocked,
  });
}

/**
 * Tags are shown on forecasts and operations, so a rename or a removal has to
 * reach the budget trees too, not just the list. A tag can sit on any month's
 * rows: every detail on screen refetches, the rest and the budget list wait
 * for their next focus.
 */
function onSuccess(
  _data: unknown,
  _input: unknown,
  _none: unknown,
  { client }: MutationFunctionContext,
) {
  void client.invalidateQueries({ queryKey: tagKeys.all });
  void client.invalidateQueries({ queryKey: budgetKeys.details() });
  void client.invalidateQueries({
    queryKey: budgetKeys.list(),
    refetchType: "none",
  });
}

export function useCreateTag() {
  return useMutation({ mutationFn: createTag, onSuccess });
}

export function useRenameTag() {
  return useMutation({ mutationFn: renameTag, onSuccess });
}

export function useDeleteTag() {
  return useMutation({ mutationFn: deleteTag, onSuccess });
}
