import {
  type MutationFunctionContext,
  useMutation,
} from "@tanstack/react-query";

import { refreshMonth } from "@/features/budgets/refresh-after-write";

import {
  createBudgetLine,
  deleteBudgetLine,
  postponeBudgetLine,
  updateBudgetLine,
} from "./budget-line-api";

/**
 * None of these is optimistic: unlike pointing, they happen behind a form or a
 * confirmation the user is already waiting on, so there is no tap latency to
 * hide — and a rolled-back edit is far more confusing than a spinner.
 */
function onSuccess(
  _data: unknown,
  _input: unknown,
  _none: unknown,
  { client }: MutationFunctionContext,
) {
  return refreshMonth(client);
}

export function useCreateBudgetLine() {
  return useMutation({ mutationFn: createBudgetLine, onSuccess });
}

export function useUpdateBudgetLine() {
  return useMutation({ mutationFn: updateBudgetLine, onSuccess });
}

export function useDeleteBudgetLine() {
  return useMutation({ mutationFn: deleteBudgetLine, onSuccess });
}

export function usePostponeBudgetLine() {
  return useMutation({ mutationFn: postponeBudgetLine, onSuccess });
}
