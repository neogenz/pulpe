import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { queryClient } from "@/core/query/query-client";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { templateKeys } from "@/features/templates/template-queries";

import { deleteAsset, updateAsset } from "./net-worth-api";
import { useDeleteAsset, useUpdateAsset } from "./net-worth-queries";

jest.mock("@/core/api/api", () => ({ api: {} }));
jest.mock("./net-worth-api", () => ({
  updateAsset: jest.fn(),
  deleteAsset: jest.fn(),
}));
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  invalidateUserSettings: jest.fn(),
}));

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const ID = "00000000-0000-4000-8000-0000000000e1";
let invalidated: unknown[];

beforeEach(() => {
  // The mutation cache's gc timers must not keep jest alive.
  jest.useFakeTimers({ advanceTimers: true });
  jest.mocked(updateAsset).mockResolvedValue({} as never);
  jest.mocked(deleteAsset).mockResolvedValue({ success: true });
  invalidated = [];
  jest.spyOn(queryClient, "invalidateQueries").mockImplementation((filters) => {
    invalidated.push(filters?.queryKey);
    return Promise.resolve();
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});
afterAll(() => queryClient.clear());

describe("the budget reads after a side change or a deletion (PUL-390)", () => {
  it("drops the budgets and the templates once the side changes", async () => {
    const { result } = await renderHook(() => useUpdateAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        assetId: ID,
        changes: { separatedFromBudget: false },
      });
    });

    expect(invalidated).toContainEqual(budgetKeys.all);
    expect(invalidated).toContainEqual(templateKeys.all);
  });

  it("leaves them alone on a rename", async () => {
    const { result } = await renderHook(() => useUpdateAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        assetId: ID,
        changes: { name: "Autre" },
      });
    });

    expect(invalidated).not.toContainEqual(budgetKeys.all);
    expect(invalidated).not.toContainEqual(templateKeys.all);
  });

  it("drops them after a deletion", async () => {
    const { result } = await renderHook(() => useDeleteAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(ID);
    });

    expect(invalidated).toContainEqual(budgetKeys.all);
    expect(invalidated).toContainEqual(templateKeys.all);
  });
});
