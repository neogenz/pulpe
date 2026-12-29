import { useMutation } from "@tanstack/react-query";

import {
  refreshAllMonths,
  refreshMonth,
} from "@/features/budgets/refresh-after-write";

import {
  createSavingsWithdrawal,
  deleteSavingsWithdrawal,
} from "./withdrawal-api";

/**
 * The month the request had to create is the one case that sweeps every budget
 * query: a new budget is a new list entry and a new period, not only figures
 * that moved.
 */
export function useCreateSavingsWithdrawal() {
  return useMutation({
    mutationFn: createSavingsWithdrawal,
    onSuccess: ({ createdBudget }, _input, _none, { client }) => {
      const refresh = createdBudget === null ? refreshMonth : refreshAllMonths;
      void refresh(client);
    },
  });
}

/**
 * Sweep kept: the group id names the pair, not the two months holding it, and
 * the half being kept or dropped is never the one on screen.
 */
export function useDeleteSavingsWithdrawal() {
  return useMutation({
    mutationFn: deleteSavingsWithdrawal,
    onSuccess: (_data, _input, _none, { client }) => {
      void refreshAllMonths(client);
    },
  });
}
