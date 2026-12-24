import { useMutation } from "@tanstack/react-query";

import { templateKeys } from "@/features/templates/template-queries";

import { generateBudgets } from "./budget-api";
import { refreshAllMonths } from "./refresh-after-write";

export function useGenerateBudgets() {
  return useMutation({
    mutationFn: generateBudgets,
    // The new lines carry their template line's goal, and the template its usage.
    onSuccess: (_budgets, _payload, _none, { client }) =>
      Promise.all([
        refreshAllMonths(client),
        client.invalidateQueries({ queryKey: templateKeys.all }),
      ]),
  });
}
