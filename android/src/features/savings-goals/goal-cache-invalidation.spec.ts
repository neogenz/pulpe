import { queryClient } from "@/core/query/query-client";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { refreshMonth } from "@/features/budgets/refresh-after-write";

import { goalKeys } from "./goals-queries";
import { netWorthKeys } from "@/features/net-worth/net-worth-keys";

jest.mock("@/core/vault/vault-store", () => ({ useVaultStore: () => false }));
jest.mock("@/features/budgets/budget-api", () => ({}));
jest.mock("./goals-api", () => ({}));

describe("goal cache invalidation", () => {
  it("refreshes the budgets and the goals after every budget-line write", async () => {
    const invalidate = jest
      .spyOn(queryClient, "invalidateQueries")
      .mockResolvedValue(undefined);

    await refreshMonth(queryClient);

    expect(invalidate.mock.calls.map(([options]) => options?.queryKey)).toEqual(
      [budgetKeys.details(), budgetKeys.list(), netWorthKeys.all, goalKeys.all],
    );

    invalidate.mockRestore();
  });
});
