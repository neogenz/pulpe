import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { SavingsGoal, SavingsGoalProgress } from "pulpe-shared";

import { fetchSavingsGoalProgress } from "./goals-api";
import { useSavingsGoalsProgress } from "./goals-queries";

jest.mock("@/core/vault/vault-store", () => ({ useVaultStore: () => true }));
jest.mock("@/features/budgets/budget-api", () => ({}));
jest.mock("./goals-api", () => ({ fetchSavingsGoalProgress: jest.fn() }));

const goals = [{ id: "a" } as SavingsGoal];
const read = jest.mocked(fetchSavingsGoalProgress);

it("reports a first reading that failed, and keeps known amounts when a later one does", async () => {
  read.mockRejectedValue(new Error("offline"));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const { result } = await renderHook(() => useSavingsGoalsProgress(goals), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

  await waitFor(() => expect(result.current.hasFailed).toBe(true));

  const progress = { confirmed: 300 } as SavingsGoalProgress;
  read.mockResolvedValue(progress);
  await act(async () => client.refetchQueries());
  await waitFor(() =>
    expect(result.current).toEqual({
      byGoalId: { a: progress },
      hasFailed: false,
    }),
  );

  read.mockRejectedValue(new Error("offline"));
  // The query tells its readers on the next tick.
  await act(async () => {
    await client.refetchQueries();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(client.getQueryCache().getAll()[0].state.status).toBe("error");
  expect(result.current).toEqual({
    byGoalId: { a: progress },
    hasFailed: false,
  });
  client.clear();
});
