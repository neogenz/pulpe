import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { fetchTemplateLines } from "./template-api";
import { useTemplateSummaries } from "./template-queries";

jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({ budgetKeys: {} }));
jest.mock("@/features/savings-goals/goals-queries", () => ({ goalKeys: {} }));
jest.mock("./template-api", () => ({ fetchTemplateLines: jest.fn() }));

function line(amount: number) {
  return { kind: "expense", amount };
}

it("counts the lines of the separated accounts too, as the detail does", async () => {
  jest.mocked(fetchTemplateLines).mockResolvedValue({
    lines: [line(100), line(50)],
    separatedAccounts: [{ lines: [line(10), line(20)] }],
  } as never);
  const client = new QueryClient({
    // The default five minutes would hold jest open that long.
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  const { result } = await renderHook(() => useTemplateSummaries(["a"]), {
    wrapper,
  });

  await waitFor(() => expect(result.current.get("a")?.lineCount).toBe(4));
});
