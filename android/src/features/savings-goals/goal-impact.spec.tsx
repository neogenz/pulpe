import { renderHook } from "@testing-library/react-native";

import { useAvailableAfterSaving } from "./goal-impact";

interface Line {
  kind: "income" | "expense";
  amount: number;
}

let mockPeriods: { id: string; month: number; year: number }[] | undefined;
let mockLedger: Line[] | undefined;
let mockTemplates: { id: string; isDefault: boolean }[] | undefined;
let mockSummaries = new Map<string, { available: number }>();

jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetPeriods: () => ({ data: mockPeriods }),
  useBudgetDetails: (id: string | null) => ({
    data:
      id !== "budget-nov" || mockLedger === undefined
        ? undefined
        : {
            budget: { id, month: 11, year: 2026, rollover: 0 },
            budgetLines: mockLedger.map((line, index) => ({
              id: `line-${index}`,
              name: "line",
              recurrence: "fixed",
              checkedAt: null,
              ...line,
            })),
            transactions: [],
            separatedAccounts: [],
          },
  }),
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => ({ data: mockTemplates }),
  useTemplateSummaries: () => mockSummaries,
}));

beforeEach(() => {
  mockPeriods = [{ id: "budget-nov", month: 11, year: 2026 }];
  mockLedger = [
    { kind: "income", amount: 5000 },
    { kind: "expense", amount: 4800 },
  ];
  mockTemplates = [{ id: "model", isDefault: true }];
  mockSummaries = new Map([["model", { available: 1000 }]]);
});

async function impact(hasBudget: boolean, increase: number) {
  const { result } = await renderHook(() =>
    useAvailableAfterSaving({ month: 11, year: 2026, hasBudget }, increase),
  );
  return result.current;
}

it("takes the extra saving out of what the month's budget leaves", async () => {
  expect(await impact(true, 50)).toEqual({
    before: 200,
    after: 150,
    delta: -50,
    tone: "over",
  });
});

it("gives money back to the month when the saving goes down", async () => {
  expect(await impact(true, -50)).toMatchObject({ after: 250, tone: "ok" });
});

it("starts a month with no budget from the default model", async () => {
  expect(await impact(false, 100)).toMatchObject({
    before: 1000,
    after: 900,
  });
});

it("reports no movement when the saving is unchanged", async () => {
  expect(await impact(false, 0)).toMatchObject({ delta: 0, tone: "neutral" });
});

it("announces no figure while the month's budget is loading", async () => {
  mockPeriods = undefined;
  expect(await impact(true, 50)).toBeNull();

  mockPeriods = [{ id: "budget-nov", month: 11, year: 2026 }];
  mockLedger = undefined;
  expect(await impact(true, 50)).toBeNull();
});

it("announces no figure without a default model or before its lines arrive", async () => {
  mockSummaries = new Map();
  expect(await impact(false, 50)).toBeNull();

  mockTemplates = [{ id: "model", isDefault: false }];
  expect(await impact(false, 50)).toBeNull();

  mockTemplates = undefined;
  expect(await impact(false, 50)).toBeNull();
});
