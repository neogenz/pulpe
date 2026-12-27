import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { queryClient } from "@/core/query/query-client";
import { budgetKeys } from "@/features/budgets/budget-queries";
import { goalKeys } from "@/features/savings-goals/goals-queries";
import { templateKeys } from "@/features/templates/template-queries";
import {
  createTransaction,
  fetchTransaction,
} from "@/features/transactions/transaction-api";

import {
  createAsset,
  createTransfer,
  deleteAsset,
  deleteTransfer,
  fetchAssetBudgetImpact,
  updateAsset,
  updateTransfer,
} from "./net-worth-api";
import { netWorthKeys } from "./net-worth-keys";
import {
  useAssetBudgetImpact,
  useCreateAsset,
  useCreateCrossSideTransfer,
  useCreateTransfer,
  useDeleteAsset,
  useDeleteTransfer,
  useUpdateAsset,
  useUpdateTransfer,
} from "./net-worth-queries";

jest.mock("@/core/api/api", () => ({ api: {} }));
jest.mock("@/features/transactions/transaction-api", () => ({
  createTransaction: jest.fn(),
  fetchTransaction: jest.fn(),
}));
jest.mock("./net-worth-api", () => ({
  createAsset: jest.fn(),
  updateAsset: jest.fn(),
  deleteAsset: jest.fn(),
  createTransfer: jest.fn(),
  updateTransfer: jest.fn(),
  deleteTransfer: jest.fn(),
  fetchAssetBudgetImpact: jest.fn(),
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

  it("drops them on a rename, so the section title follows", async () => {
    const { result } = await renderHook(() => useUpdateAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        assetId: ID,
        changes: { name: "Autre" },
      });
    });

    expect(invalidated).toContainEqual(budgetKeys.all);
    expect(invalidated).toContainEqual(templateKeys.all);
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

describe("writing a transfer (PUL-393 CA2, CA8, CA9, CA11)", () => {
  const body = {
    fromAssetId: ID,
    toAssetId: "00000000-0000-4000-8000-0000000000e2",
    amount: 600,
  };

  beforeEach(() => {
    jest.mocked(createTransfer).mockResolvedValue({} as never);
    jest.mocked(updateTransfer).mockResolvedValue({} as never);
    jest.mocked(deleteTransfer).mockResolvedValue({ success: true });
  });

  it("creates through the API and reads the accounts and every history again", async () => {
    const { result } = await renderHook(() => useCreateTransfer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(body);
    });

    expect(jest.mocked(createTransfer).mock.calls[0][0]).toEqual(body);
    expect(invalidated).toContainEqual(netWorthKeys.all);
    expect(netWorthKeys.history(ID).slice(0, 1)).toEqual(netWorthKeys.all);
  });

  it("updates through the API and reads them again", async () => {
    const { result } = await renderHook(() => useUpdateTransfer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ id: "t1", changes: { amount: 700 } });
    });

    expect(jest.mocked(updateTransfer).mock.calls[0][0]).toEqual({
      id: "t1",
      changes: { amount: 700 },
    });
    expect(invalidated).toContainEqual(netWorthKeys.all);
  });

  it("deletes through the API and reads them again, never the budget", async () => {
    const { result } = await renderHook(() => useDeleteTransfer(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("t1");
    });

    expect(jest.mocked(deleteTransfer).mock.calls[0][0]).toBe("t1");
    expect(invalidated).toContainEqual(netWorthKeys.all);
    expect(invalidated).not.toContainEqual(budgetKeys.all);
  });

  it("PUL-396: cross-side transfer creates a transaction and actively invalidates netWorthKeys.all + budget + goals", async () => {
    jest.mocked(createTransaction).mockResolvedValue({} as never);
    const filtersSeen: unknown[] = [];
    jest
      .spyOn(queryClient, "invalidateQueries")
      .mockImplementation((filters) => {
        filtersSeen.push(filters);
        return Promise.resolve();
      });

    const payload = {
      budgetId: "budget-nov",
      name: "Virement vers 3ème pilier",
      amount: 4500,
      kind: "saving" as const,
      accountId: ID,
      assetId: "00000000-0000-4000-8000-0000000000e2",
      transactionDate: "2026-11-12T09:00:00.000Z",
      checkedAt: "2026-11-12T09:00:00.000Z",
    };

    const { result } = await renderHook(() => useCreateCrossSideTransfer(), {
      wrapper,
    });
    await act(async () => {
      await result.current.mutateAsync(payload);
    });

    expect(createTransaction).toHaveBeenCalledWith(payload);
    expect(filtersSeen).toContainEqual({ queryKey: netWorthKeys.all });
    expect(filtersSeen).toContainEqual({ queryKey: budgetKeys.all });
    expect(filtersSeen).toContainEqual({ queryKey: goalKeys.all });
  });

  // The answer was lost but the row landed: the retry with the same id reads
  // it back instead of moving the money a second time.
  it("PUL-396: a cross-side transfer whose answer was lost is read back under its client id", async () => {
    const payload = {
      id: "00000000-0000-4000-8000-0000000000e3",
      budgetId: "00000000-0000-4000-8000-0000000000e4",
      name: "Virement vers 3ème pilier",
      amount: 4500,
      kind: "saving" as const,
      accountId: ID,
      assetId: "00000000-0000-4000-8000-0000000000e2",
      transactionDate: "2026-11-12T09:00:00.000Z",
      checkedAt: "2026-11-12T09:00:00.000Z",
    };
    const written = {
      ...payload,
      budgetLineId: null,
      tagIds: [],
      createdAt: payload.transactionDate,
      updatedAt: payload.transactionDate,
    };
    jest
      .mocked(createTransaction)
      .mockRejectedValue(new Error("Network request failed"));
    jest.mocked(fetchTransaction).mockResolvedValue(written as never);

    const { result } = await renderHook(() => useCreateCrossSideTransfer(), {
      wrapper,
    });
    let saved: unknown;
    await act(async () => {
      saved = await result.current.mutateAsync(payload);
    });

    expect(fetchTransaction).toHaveBeenCalledWith(payload.id);
    expect(saved).toBe(written);
    expect(invalidated).toContainEqual(budgetKeys.all);
  });
});

it("asks what a deletion brings back into the budget", async () => {
  jest.mocked(fetchAssetBudgetImpact).mockResolvedValue({} as never);

  await renderHook(() => useAssetBudgetImpact(ID), { wrapper });

  expect(fetchAssetBudgetImpact).toHaveBeenCalledWith(ID, false);
});

describe("creating an account (PUL-393 CA11)", () => {
  const created = {
    name: "Chantier Martin",
    categoryId: ID,
    currency: "CHF" as const,
    direction: "own" as const,
    inPulpe: false,
    separatedFromBudget: true,
    value: 3000,
  };

  beforeEach(() => jest.mocked(createAsset).mockResolvedValue({} as never));

  it("reads the budget again after « Oui », for the Dépense it wrote", async () => {
    const { result } = await renderHook(() => useCreateAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        ...created,
        fundedFromAssetId: ID,
        fundedFromBudget: true,
      });
    });

    expect(invalidated).toContainEqual(netWorthKeys.all);
    expect(invalidated).toContainEqual(budgetKeys.all);
  });

  it.each([
    ["« Non »", { fundedFromAssetId: ID, fundedFromBudget: false }],
    ["no question", {}],
  ])("leaves the budget alone for %s", async (_, answer) => {
    const { result } = await renderHook(() => useCreateAsset(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ ...created, ...answer });
    });

    expect(invalidated).toContainEqual(netWorthKeys.all);
    expect(invalidated).not.toContainEqual(budgetKeys.all);
  });
});
