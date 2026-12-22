import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { fetchTemplateLines } from "./template-api";
import { useTemplateLines } from "./template-queries";

jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({ budgetKeys: {} }));
jest.mock("@/features/savings-goals/goals-queries", () => ({ goalKeys: {} }));
jest.mock("./template-api", () => ({ fetchTemplateLines: jest.fn() }));

it("asks nothing, and never fails, for an account that has no model yet", async () => {
  const client = new QueryClient({
    // The default five minutes would hold jest open that long.
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const { result } = await renderHook(() => useTemplateLines(undefined), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  expect(fetchTemplateLines).not.toHaveBeenCalled();
  expect(result.current.isError).toBe(false);
});
