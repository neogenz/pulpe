import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { fetchEarlierSeparatedMovements } from "@/features/budgets/budget-api";

import { useEarlierSeparatedMovements } from "./reconcile-linked-accounts";

jest.mock("@/features/budgets/budget-api", () => ({
  fetchEarlierSeparatedMovements: jest.fn(),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: { earlierSeparated: (id: string) => ["earlier", id] },
}));
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  useNetWorth: jest.fn(),
}));
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => true,
}));

const fetchEarlier = jest.mocked(fetchEarlierSeparatedMovements);
const OCTOBER = {
  budgetId: "00000000-0000-4000-8000-0000000000b0",
  month: 10,
  year: 2026,
  separatedAccounts: [],
};

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity } },
});

function render(isEnabled: boolean) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useEarlierSeparatedMovements("budget-1", isEnabled), {
    wrapper,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  client.clear();
});

describe("useEarlierSeparatedMovements", () => {
  it("reads the months before the budget once enabled", async () => {
    fetchEarlier.mockResolvedValue([OCTOBER]);
    const { result } = await render(true);

    await waitFor(() => expect(result.current.months).toEqual([OCTOBER]));
    expect(fetchEarlier).toHaveBeenCalledWith("budget-1");
  });

  it("reads nothing while disabled", async () => {
    const { result } = await render(false);

    expect(result.current.months).toEqual([]);
    expect(fetchEarlier).not.toHaveBeenCalled();
  });

  it("keeps the list it had when a later read fails", async () => {
    fetchEarlier.mockResolvedValueOnce([OCTOBER]);
    const { result } = await render(true);
    await waitFor(() => expect(result.current.months).toEqual([OCTOBER]));

    fetchEarlier.mockRejectedValue(new Error("offline"));
    await act(() => result.current.reread());

    await waitFor(() => expect(fetchEarlier).toHaveBeenCalledTimes(2));
    expect(result.current.months).toEqual([OCTOBER]);
  });

  it("is an empty list when the read fails, so nothing is blocked", async () => {
    fetchEarlier.mockRejectedValue(new Error("offline"));
    const { result } = await render(true);

    await waitFor(() => expect(fetchEarlier).toHaveBeenCalled());
    await waitFor(() => expect(result.current.months).toEqual([]));
  });

  it("forgets the months read once cleared", async () => {
    fetchEarlier.mockResolvedValue([OCTOBER]);
    const { result } = await render(true);
    await waitFor(() => expect(result.current.months).toEqual([OCTOBER]));

    await act(async () => result.current.clear());
    expect(client.getQueryData(["earlier", "budget-1"])).toBeUndefined();
  });
});
