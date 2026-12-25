import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import * as api from "./template-api";
import {
  useBulkTemplateLines,
  useCreateTemplate,
  useCreateTemplateLine,
  useDeleteTemplate,
  useDeleteTemplateLine,
  useTemplate,
  useTemplates,
  useTemplateSummaries,
  useTemplateUsage,
  useUpdateTemplate,
  useUpdateTemplateLine,
} from "./template-queries";

let mockVaultStatus = "unlocked";

jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: mockVaultStatus }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: { all: ["budgets"] },
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  goalKeys: { all: ["goals"] },
}));
jest.mock("./template-api", () => ({
  fetchTemplates: jest.fn(),
  fetchTemplate: jest.fn(),
  fetchTemplateLines: jest.fn(),
  fetchTemplateUsage: jest.fn(),
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
  deleteTemplate: jest.fn(),
  createTemplateLine: jest.fn(),
  updateTemplateLine: jest.fn(),
  deleteTemplateLine: jest.fn(),
  bulkTemplateLines: jest.fn(),
}));

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  for (const call of Object.values(api))
    if (jest.isMockFunction(call)) call.mockReset();
  mockVaultStatus = "unlocked";
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
});

afterEach(() => client.clear());

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

const useEveryRead = () => ({
  list: useTemplates(),
  one: useTemplate("a"),
  usage: useTemplateUsage("a"),
  summaries: useTemplateSummaries(["a"]),
});

it("reads nothing while the amounts are still locked", async () => {
  mockVaultStatus = "locked";

  await renderHook(useEveryRead, { wrapper });

  expect(api.fetchTemplates).not.toHaveBeenCalled();
  expect(api.fetchTemplate).not.toHaveBeenCalled();
  expect(api.fetchTemplateUsage).not.toHaveBeenCalled();
  expect(api.fetchTemplateLines).not.toHaveBeenCalled();
});

it("sums each model and gives no figure for the one whose lines fail", async () => {
  jest.mocked(api.fetchTemplateLines).mockImplementation(async (id) => {
    if (id === "broken") throw new Error("offline");
    return {
      lines: [
        { kind: "income", amount: 1000 },
        { kind: "expense", amount: 400 },
      ],
      separatedAccounts: [{ lines: [{ kind: "expense", amount: 90 }] }],
    } as never;
  });

  const { result } = await renderHook(
    () => useTemplateSummaries(["ok", "broken"]),
    { wrapper },
  );

  await waitFor(() =>
    expect(result.current.get("ok")).toEqual({
      available: 600,
      lineCount: 3,
    }),
  );
  expect(result.current.has("broken")).toBe(false);
});

const writes = [
  ["creating a model", useCreateTemplate, api.createTemplate],
  ["renaming a model", useUpdateTemplate, api.updateTemplate],
  ["deleting a model", useDeleteTemplate, api.deleteTemplate],
  ["adding a forecast", useCreateTemplateLine, api.createTemplateLine],
  ["editing a forecast", useUpdateTemplateLine, api.updateTemplateLine],
  ["removing a forecast", useDeleteTemplateLine, api.deleteTemplateLine],
  ["applying to budgets", useBulkTemplateLines, api.bulkTemplateLines],
] as const;

const staleKeys = () =>
  ["templates", "budgets", "goals"].filter(
    (key) => client.getQueryState([key])?.isInvalidated,
  );

function seed() {
  for (const key of ["templates", "budgets", "goals"])
    client.setQueryData([key], []);
}

it.each(writes)(
  "refreshes models, budgets and goals after %s",
  async (_label, useWrite, send) => {
    seed();
    // The seven hooks differ only by input type, which this test does not care about.
    const useAnyWrite = useWrite as unknown as typeof useDeleteTemplate;
    const { result } = await renderHook(() => useAnyWrite(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync("input");
    });

    expect(jest.mocked(send).mock.calls[0][0]).toBe("input");
    expect(staleKeys()).toEqual(["templates", "budgets", "goals"]);
  },
);

it("keeps what is on screen when a write fails", async () => {
  seed();
  jest.mocked(api.deleteTemplate).mockRejectedValue(new Error("offline"));
  const { result } = await renderHook(() => useDeleteTemplate(), { wrapper });

  await act(async () => {
    await result.current.mutateAsync("a").catch(() => undefined);
  });

  expect(staleKeys()).toEqual([]);
});
