import { renderHook } from "@testing-library/react-native";

import type {
  SavingsGoalDeletionImpact,
  SavingsGoalDeletionMode,
} from "pulpe-shared";

import {
  useAvailableAfterDeletion,
  useAvailableAfterRemoving,
  useAvailableAfterSaving,
} from "./goal-impact";

interface Line {
  kind: "income" | "expense" | "saving";
  amount: number;
}

let mockPeriods: { id: string; month: number; year: number }[] | undefined;
let mockLedger: Line[] | undefined;
let mockMovements: object[] = [];
let mockSeparated: object[] = [];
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
            transactions: mockMovements,
            separatedAccounts: mockSeparated,
          },
  }),
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => ({ data: mockTemplates }),
  useTemplateSummaries: () => mockSummaries,
}));

beforeEach(() => {
  mockMovements = [];
  mockSeparated = [];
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

  mockSummaries = new Map([["model", { available: 1000 }]]);
  mockTemplates = [{ id: "model", isDefault: false }];
  expect(await impact(false, 50)).toBeNull();

  mockTemplates = undefined;
  expect(await impact(false, 50)).toBeNull();
});

describe("taking a goal's forecasts out", () => {
  const removed = (budgetLineId: string, month = 11) => ({
    budgetLineId,
    month,
    year: 2026,
    amount: 500,
  });
  const movement = (amount: number, budgetLineId: string) => ({
    id: `movement-${budgetLineId}`,
    budgetLineId,
    name: "Virement",
    kind: "saving",
    amount,
    checkedAt: null,
  });
  async function afterRemoving(...lines: ReturnType<typeof removed>[]) {
    const { result } = await renderHook(() =>
      useAvailableAfterRemoving(lines[0], lines),
    );
    return result.current;
  }

  beforeEach(() => {
    mockLedger = [
      { kind: "income", amount: 1500 },
      { kind: "saving", amount: 500 },
    ];
  });

  it("gives back what was planned and not moved yet", async () => {
    expect(await afterRemoving(removed("line-1"))).toMatchObject({
      before: 1000,
      after: 1500,
      tone: "ok",
    });
  });

  it("gives back nothing of what already moved: those movements still count", async () => {
    mockMovements = [movement(500, "line-1")];
    expect(await afterRemoving(removed("line-1"))).toMatchObject({
      before: 1000,
      after: 1000,
      delta: 0,
    });

    mockMovements = [movement(200, "line-1")];
    expect(await afterRemoving(removed("line-1"))).toMatchObject({
      after: 1300,
    });
  });

  it("changes nothing in the budget for a forecast on a separate account", async () => {
    mockLedger = [{ kind: "income", amount: 1500 }];
    mockSeparated = [
      {
        accountId: "chantier",
        accountName: "Chantier",
        budgetLines: [
          {
            id: "apart",
            name: "apart",
            kind: "saving",
            amount: 500,
            accountId: "chantier",
            checkedAt: null,
          },
        ],
        // Attached, it says no account of its own: it follows its forecast's.
        transactions: [movement(300, "apart")],
      },
    ];

    expect(await afterRemoving(removed("apart"))).toMatchObject({
      before: 1500,
      after: 1500,
    });
  });

  it("announces nothing while the month is loading, nor without a forecast", async () => {
    mockLedger = undefined;
    expect(await afterRemoving(removed("line-1"))).toBeNull();
    expect(await afterRemoving()).toBeNull();
  });
});

describe("deleting a goal", () => {
  const deletion = {
    budgets: [
      { month: 11, year: 2026, lines: [{ lineId: "line-1" }] },
      { month: 12, year: 2026, lines: [{ lineId: "line-other" }] },
    ],
  } as SavingsGoalDeletionImpact;

  async function afterDeletion(mode: SavingsGoalDeletionMode) {
    const { result } = await renderHook(() =>
      useAvailableAfterDeletion({ month: 11, year: 2026 }, deletion, mode),
    );
    return result.current;
  }

  beforeEach(() => {
    mockLedger = [
      { kind: "income", amount: 1500 },
      { kind: "saving", amount: 500 },
    ];
    mockMovements = [
      {
        id: "movement",
        budgetLineId: "line-1",
        name: "Virement",
        kind: "saving",
        amount: 200,
        checkedAt: null,
      },
    ];
  });

  it.each([
    ["goal_only", 1000],
    // The 200 already moved still count, without a forecast.
    ["goal_and_forecasts", 1300],
    ["goal_forecasts_and_transactions", 1500],
  ] as const)("with %s leaves the month at %s", async (mode, after) => {
    expect(await afterDeletion(mode)).toMatchObject({ before: 1000, after });
  });

  it("announces nothing while the month is loading", async () => {
    mockLedger = undefined;
    expect(await afterDeletion("goal_only")).toBeNull();
  });
});
