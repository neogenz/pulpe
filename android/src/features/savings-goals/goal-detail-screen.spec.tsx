import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import type {
  SavingsGoal,
  SavingsGoalPlanMonth,
  SavingsGoalProgress,
  SavingsGoalWithdrawal,
} from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import GoalDetailScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/goal/[id]";
import { api } from "@/core/api/api";
import { queryClient } from "@/core/query/query-client";

const GOAL_ID = "22222222-2222-4222-8222-222222222222";

let mockCurrentBudgetId: string | null = "budget-now";

jest.mock("@react-native-community/datetimepicker", () => () => null);
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: "22222222-2222-4222-8222-222222222222" }),
}));
jest.mock("@/core/api/api", () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    postVoid: jest.fn(),
  },
}));
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: object) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { currency: "CHF", payDayOfMonth: null },
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: { all: ["budgets"] },
  useBudgetList: () => ({ data: [{ id: "budget-11", month: 11, year: 2026 }] }),
}));
jest.mock("@/features/current-month/current-month-queries", () => ({
  currentBudgetPeriod: () => ({ month: 11, year: 2026 }),
  useCurrentMonth: () => ({
    budgetId: mockCurrentBudgetId,
    details:
      mockCurrentBudgetId === null
        ? null
        : { budget: { month: 11, year: 2026 } },
    payDayOfMonth: null,
  }),
}));
jest.mock("./goal-impact", () => ({
  useAvailableAfterSaving: () => null,
  useAvailableAfterRemoving: () => null,
}));
jest.mock("@/core/ui/sheet", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    FormModal: ({
      isVisible,
      title,
      children,
      footer,
    }: {
      isVisible: boolean;
      title: string;
      children: React.ReactNode;
      footer: React.ReactNode;
    }) =>
      isVisible ? (
        <View>
          <Text>{`sheet:${title}`}</Text>
          {children}
          {footer}
        </View>
      ) : null,
  };
});
jest.mock("./components/goal-projection-chart", () => ({
  GoalProjectionChart: () => null,
}));
jest.mock("./components/simulator/plan-chart", () => ({
  PlanChart: () => null,
}));
// These have their own specs; here they only say they opened.
jest.mock("./components/goal-deletion-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    GoalDeletionSheet: ({
      isVisible,
      onDeleted,
    }: {
      isVisible: boolean;
      onDeleted: () => void;
    }) =>
      isVisible ? <Text onPress={onDeleted}>deletion:confirm</Text> : null,
  };
});
jest.mock("@/features/transactions/components/transaction-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    TransactionSheet: ({
      isVisible,
      withdrawFromGoalId,
    }: {
      isVisible: boolean;
      withdrawFromGoalId: string;
    }) => (isVisible ? <Text>{`withdraw:${withdrawFromGoalId}`}</Text> : null),
  };
});

const goal: SavingsGoal = {
  id: GOAL_ID,
  userId: "9f8e7d6c-5b4a-4392-8172-6d5e4f3a2b1c",
  name: "Voyage Japon",
  startDate: null,
  targetAmount: 6000,
  targetDate: "2027-06-30",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const line = (amount: number, checkedAt: string | null) => ({
  budgetLineId: "33333333-3333-4333-8333-333333333333",
  amount,
  checkedAt,
  isManuallyAdjusted: false,
});

function planMonth(
  month: number,
  year: number,
  overrides: Partial<SavingsGoalPlanMonth> = {},
): SavingsGoalPlanMonth {
  return {
    month,
    year,
    state: "future",
    isLocked: false,
    isContributionEligible: true,
    hasBudget: true,
    isProvisionable: false,
    plannedAmount: 500,
    confirmedAmount: 0,
    plannedCumulative: 0,
    confirmedCumulative: 0,
    projectedCumulative: 0,
    lines: [line(500, null)],
    ...overrides,
  };
}

const past = planMonth(10, 2026, {
  state: "past",
  isLocked: true,
  confirmedAmount: 500,
  confirmedCumulative: 500,
  lines: [line(500, "2026-10-05T10:00:00.000Z")],
});
const current = planMonth(11, 2026, { state: "current" });
const future = planMonth(12, 2026);

function progressOf(
  overrides: Partial<SavingsGoalProgress> = {},
): SavingsGoalProgress {
  return {
    goalId: GOAL_ID,
    status: "ACTIVE",
    startDate: null,
    targetAmount: 6000,
    targetDate: "2027-06-30",
    plannedCumulative: 1000,
    plannedProjection: 6000,
    confirmed: 500,
    achievementPercent: 8,
    monthsElapsed: 2,
    monthsRemaining: 8,
    isOverdue: false,
    pace: 500,
    confirmedPace: 500,
    required: 687.5,
    projected: 1500,
    paceStatus: "behind",
    suggestCompletion: false,
    linkedLineCount: 3,
    cumulativeGap: 0,
    estimatedCompletion: null,
    initialAmount: 0,
    months: [past, current, future],
    originalTargetAmount: null,
    originalCurrency: null,
    targetCurrency: null,
    exchangeRate: null,
    ...overrides,
  };
}

const futureLines = [
  { budgetLineId: "line-12", month: 12, year: 2026, amount: 500 },
];

let server: {
  goal: SavingsGoal | Error;
  progress: SavingsGoalProgress;
  lines: typeof futureLines | Error;
  withdrawals: SavingsGoalWithdrawal[];
};

function serveStatus(status: SavingsGoal["status"]) {
  server.goal = { ...goal, status };
  server.progress = { ...server.progress, status };
}

async function open() {
  await render(
    <QueryClientProvider client={queryClient}>
      <PaperProvider>
        <GoalDetailScreen />
      </PaperProvider>
    </QueryClientProvider>,
  );
}

async function openLoaded() {
  await open();
  await screen.findByText("Voyage Japon");
}

const press = async (text: string | RegExp) =>
  fireEvent.press(await screen.findByText(text));

async function fromMenu(item: string) {
  await fireEvent.press(screen.getByLabelText("common.moreOptions"));
  await press(item);
}

const patched = () => jest.mocked(api.patch).mock.calls.map(([, body]) => body);
const posted = () => jest.mocked(api.post).mock.calls.map(([, body]) => body);

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-11-24T12:00:00.000Z"),
    advanceTimers: true,
  });
  queryClient.clear();
  jest.clearAllMocks();
  mockCurrentBudgetId = "budget-now";
  server = {
    goal,
    progress: progressOf(),
    lines: futureLines,
    withdrawals: [],
  };
  jest.mocked(api.get).mockImplementation(async (path) => {
    if (path.endsWith("/progress")) return { data: server.progress };
    if (path.endsWith("/withdrawals")) {
      return { data: server.withdrawals, planned: [], planOnly: [] };
    }
    const value = path.endsWith("/future-lines") ? server.lines : server.goal;
    if (value instanceof Error) throw value;
    return { data: value };
  });
  jest.mocked(api.patch).mockImplementation(async (_path, changes) => ({
    data: { ...goal, ...(changes as Partial<SavingsGoal>) },
  }));
  jest.mocked(api.post).mockResolvedValue({ data: { affectedCount: 1 } });
});

afterEach(() => jest.useRealTimers());

describe("what the goal shows", () => {
  it("offers to retry when the goal cannot be loaded", async () => {
    server.goal = new Error("offline");
    await open();
    await screen.findByText(
      "goals.detail.loadErrorTitle",
      {},
      { timeout: 10_000 },
    );

    server.goal = goal;
    await press("common.retry");

    expect(await screen.findByText("Voyage Japon")).toBeTruthy();
  });

  it("shows what this month asks and opens its budget", async () => {
    await openLoaded();

    await press("goals.detail.month.notChecked");

    expect(router.push).toHaveBeenCalledWith("/budget/budget-11");
  });

  it("says the target is reached when more than the target is put aside", async () => {
    server.progress = progressOf({
      confirmed: 6500,
      achievementPercent: 100,
      required: 0,
    });
    await openLoaded();

    expect(screen.getByText(/^goals\.hero\.reached/)).toBeTruthy();
    expect(screen.queryByText(/^goals\.hero\.(left|short)/)).toBeNull();
  });

  it("says when an overdue goal would finish and opens its form to postpone it", async () => {
    server.progress = progressOf({
      isOverdue: true,
      estimatedCompletion: { month: 9, year: 2027 },
    });
    await openLoaded();
    expect(screen.getByText(/^goals\.hero\.short/)).toBeTruthy();
    expect(screen.getByText(/finishMonth.*septembre/)).toBeTruthy();

    await press("goals.states.postpone");
    await press("goals.form.save");

    expect(api.patch).toHaveBeenCalled();
    expect(screen.queryByText("sheet:goals.form.editTitle")).toBeNull();
  });

  it("opens the history, which sums up a goal with no closed month in one row", async () => {
    server.progress = progressOf({
      confirmed: 300,
      initialAmount: 300,
      months: [current, future],
    });
    await openLoaded();

    await press("goals.detail.history");

    expect(router.push).toHaveBeenCalledWith(`/goal/${GOAL_ID}/history`);
  });

  it("holds back plan changes until the upcoming forecasts load", async () => {
    server.lines = new Error("offline");
    await openLoaded();
    await screen.findByText(
      "goals.detail.futureLinesError",
      {},
      { timeout: 10_000 },
    );
    expect(screen.queryByTestId("goal-adjust-plan")).toBeNull();

    server.lines = futureLines;
    await press("common.retry");

    await fireEvent.press(await screen.findByTestId("goal-adjust-plan"));
    expect(screen.getByText("sheet:goals.simulator.title")).toBeTruthy();
  });
});

describe("a goal off its ordinary path", () => {
  const withdrawal: SavingsGoalWithdrawal = {
    transactionId: "44444444-4444-4444-8444-444444444444",
    budgetId: "budget-07",
    name: "Réparation voiture",
    transactionDate: "2026-07-14T10:00:00.000Z",
    amount: 1200,
  };

  it("shows one card, the reached one, when the deadline has passed too", async () => {
    server.progress = progressOf({ isOverdue: true, suggestCompletion: true });
    await openLoaded();

    expect(await screen.findByText("goals.states.reachedTitle")).toBeTruthy();
    expect(screen.queryByText("goals.states.overdueTitle")).toBeNull();
  });

  it("totals its history beside the title only on its ordinary path", async () => {
    server.progress = progressOf({
      months: [{ ...past, confirmedCumulative: 1234 }, current, future],
    });
    await openLoaded();
    expect(screen.getAllByText("1’234")).toHaveLength(2);

    server.progress = { ...server.progress, isOverdue: true };
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByText("goals.states.overdueTitle")).toBeTruthy();

    expect(screen.getAllByText("1’234")).toHaveLength(1);
  });

  it.each(["COMPLETED", "ACTIVE"] as const)(
    "lists what was taken out of a reached goal (%s) and offers to take more",
    async (status) => {
      serveStatus(status);
      server.progress = {
        ...server.progress,
        suggestCompletion: status === "ACTIVE",
      };
      server.withdrawals = [withdrawal];
      await openLoaded();

      expect(await screen.findByText("−1’200")).toBeTruthy();
      expect(
        screen.getByText(/^goals\.withdrawals\.realizedOn.*14 juil/),
      ).toBeTruthy();
      expect(screen.getByText("goals.withdrawals.hint")).toBeTruthy();
      await press("goals.detail.menu.withdraw");
      expect(screen.getByText(`withdraw:${GOAL_ID}`)).toBeTruthy();
    },
  );

  it("offers no withdrawal from the section without a budget this month", async () => {
    mockCurrentBudgetId = null;
    serveStatus("COMPLETED");
    await openLoaded();

    expect(screen.getByText("goals.withdrawals.title")).toBeTruthy();
    expect(screen.queryByText("goals.detail.menu.withdraw")).toBeNull();
  });

  it("keeps the withdrawals of a goal in progress or paused in its history", async () => {
    server.withdrawals = [withdrawal];
    await openLoaded();
    expect(screen.queryByText("goals.withdrawals.title")).toBeNull();

    serveStatus("PAUSED");
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByText("goals.states.resume")).toBeTruthy();
    expect(screen.queryByText("goals.withdrawals.title")).toBeNull();
  });
});

describe("the menu", () => {
  it("records a withdrawal from this goal", async () => {
    await openLoaded();

    await fromMenu("goals.detail.menu.withdraw");

    expect(screen.getByText(`withdraw:${GOAL_ID}`)).toBeTruthy();
  });

  it("offers no withdrawal without a budget for the current month", async () => {
    mockCurrentBudgetId = null;
    await openLoaded();

    await fireEvent.press(screen.getByLabelText("common.moreOptions"));

    expect(await screen.findByText("goals.detail.delete")).toBeTruthy();
    expect(screen.queryByText("goals.detail.menu.withdraw")).toBeNull();
  });

  it("leaves the goal only once its deletion is confirmed", async () => {
    await openLoaded();

    await fromMenu("goals.detail.delete");
    expect(router.back).not.toHaveBeenCalled();
    await press("deletion:confirm");

    expect(router.back).toHaveBeenCalled();
  });
});

describe("pausing, resuming, completing and reopening", () => {
  it("pauses, says so and asks about the upcoming forecasts", async () => {
    await openLoaded();

    await fromMenu("goals.detail.menu.pause");

    expect(patched()).toEqual([{ status: "PAUSED" }]);
    expect(await screen.findByText("goals.detail.statusPaused")).toBeTruthy();
    expect(screen.getByText("goals.stop.freeze")).toBeTruthy();
    expect(posted()).toEqual([]);
  });

  it("never calls a paused goal finished while it is being read again", async () => {
    await openLoaded();
    jest.mocked(api.get).mockReturnValue(new Promise(() => undefined));

    await fromMenu("goals.detail.menu.pause");

    expect(
      await screen.findByText("sheet:goals.stop.pausedTitle"),
    ).toBeTruthy();
    expect(screen.queryByText("sheet:goals.stop.completedTitle")).toBeNull();
  });

  it("asks nothing more when there is no upcoming forecast", async () => {
    server.lines = [];
    await openLoaded();

    await fromMenu("goals.detail.menu.pause");

    expect(await screen.findByText("goals.detail.statusPaused")).toBeTruthy();
    expect(screen.queryByText("goals.stop.freeze")).toBeNull();
  });

  it("says the status did not change when pausing fails", async () => {
    jest.mocked(api.patch).mockRejectedValue(new Error("offline"));
    await openLoaded();

    await fromMenu("goals.detail.menu.pause");
    await screen.findByText("goals.detail.statusError");
    expect(screen.queryByText("goals.detail.statusPaused")).toBeNull();
    expect(screen.queryByText("goals.stop.freeze")).toBeNull();

    await press("common.close");
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(screen.queryByText("goals.detail.statusError")).toBeNull();
  });

  it("resumes a paused goal from its card and says so", async () => {
    serveStatus("PAUSED");
    await openLoaded();
    expect(screen.getByText(/^goals\.states\.pausedBody.*500/)).toBeTruthy();
    expect(screen.queryByText("goals.detail.thisMonth")).toBeNull();

    await press("goals.states.resume");

    expect(patched()).toEqual([{ status: "ACTIVE" }]);
    expect(await screen.findByText("goals.detail.statusReopened")).toBeTruthy();
  });

  it("says the status did not change when resuming fails", async () => {
    serveStatus("PAUSED");
    jest.mocked(api.patch).mockRejectedValue(new Error("offline"));
    await openLoaded();

    await fromMenu("goals.detail.menu.resume");

    expect(await screen.findByText("goals.detail.statusError")).toBeTruthy();
  });

  it("completes a funded goal only on request, then asks about forecasts", async () => {
    server.progress = progressOf({ suggestCompletion: true, confirmed: 6000 });
    await openLoaded();
    expect(patched()).toEqual([]);

    await press("goals.states.complete");

    expect(patched()).toEqual([{ status: "COMPLETED" }]);
    expect(await screen.findByText("goals.stop.freeze")).toBeTruthy();
  });

  it("says the status did not change when completing fails", async () => {
    server.progress = progressOf({ suggestCompletion: true });
    jest.mocked(api.patch).mockRejectedValue(new Error("offline"));
    await openLoaded();

    await press("goals.states.complete");

    expect(await screen.findByText("goals.detail.statusError")).toBeTruthy();
    expect(screen.queryByText("goals.stop.freeze")).toBeNull();
  });

  it("reopens a completed goal, which the menu cannot pause", async () => {
    serveStatus("COMPLETED");
    await openLoaded();
    await fireEvent.press(screen.getByLabelText("common.moreOptions"));
    await screen.findByText("goals.detail.delete");
    expect(
      screen.queryByText(/^goals\.detail\.menu\.(pause|resume)/),
    ).toBeNull();

    await press("goals.states.reopen");

    expect(patched()).toEqual([{ status: "ACTIVE" }]);
  });

  it("says the status did not change when reopening fails", async () => {
    serveStatus("COMPLETED");
    jest.mocked(api.patch).mockRejectedValue(new Error("offline"));
    await openLoaded();

    await press("goals.states.reopen");

    expect(await screen.findByText("goals.detail.statusError")).toBeTruthy();
  });
});

describe("the upcoming forecasts of a stopped goal", () => {
  it.each(["freeze", "remove"] as const)(
    "are written only once « %s » is chosen",
    async (mode) => {
      serveStatus("COMPLETED");
      await openLoaded();
      await press("goals.states.manage");
      expect(posted()).toEqual([]);

      await press(`goals.stop.${mode}`);

      expect(posted()).toEqual([{ mode, budgetLineIds: ["line-12"] }]);
      expect(screen.queryByText("goals.stop.freeze")).toBeNull();
    },
  );

  it("stay on screen with an error when they cannot be updated", async () => {
    serveStatus("PAUSED");
    jest.mocked(api.post).mockRejectedValue(new Error("offline"));
    await openLoaded();
    await press("goals.states.manage");

    await press("goals.stop.remove");
    expect(await screen.findByText("goals.stop.error")).toBeTruthy();

    await press("goals.stop.cancel");
    expect(screen.queryByText("goals.stop.freeze")).toBeNull();
    await press("goals.states.manage");
    expect(screen.queryByText("goals.stop.error")).toBeNull();
  });
});

describe("a goal whose months hold no forecast", () => {
  beforeEach(() => {
    server.lines = [];
    server.progress = progressOf({
      confirmed: 0,
      linkedLineCount: 0,
      required: 500,
      months: [
        planMonth(12, 2026, {
          isProvisionable: true,
          plannedAmount: 0,
          lines: [],
        }),
      ],
    });
  });

  it("writes the missing months only after the recap is confirmed", async () => {
    await openLoaded();

    await press(/^goals\.detail\.plan\.plan:/);
    expect(posted()).toEqual([]);
    await press(/^goals\.recap\.confirm/);

    expect(posted()).toEqual([
      {
        monthAdjustments: [],
        missingMonthAdjustments: [{ month: 12, year: 2026, amount: 500 }],
      },
    ]);
    expect(screen.queryByText(/^goals\.recap\.confirm/)).toBeNull();
  });

  it("still offers to fill the month being lived when no other is left", async () => {
    const empty = { isProvisionable: true, plannedAmount: 0, lines: [] };
    server.progress = progressOf({
      confirmed: 0,
      linkedLineCount: 0,
      required: 500,
      months: [
        planMonth(11, 2026, {
          ...empty,
          state: "gap",
          isLocked: true,
          isProvisionable: false,
        }),
        planMonth(12, 2026, { ...empty, state: "current" }),
      ],
    });
    await openLoaded();

    expect(screen.getByText(/^goals\.detail\.plan\.plan:.*déc/)).toBeTruthy();
  });

  it("keeps the recap open when the plan cannot be written", async () => {
    jest.mocked(api.post).mockRejectedValue(new Error("offline"));
    await openLoaded();
    await press(/^goals\.detail\.plan\.plan:/);

    await press(/^goals\.recap\.confirm/);
    await act(() => jest.advanceTimersByTimeAsync(0));

    expect(screen.getByText(/^goals\.recap\.error/)).toBeTruthy();
    expect(screen.getByText(/^goals\.recap\.confirm/)).toBeTruthy();
  });
});

it("announces the loading without taking the whole page for it", async () => {
  jest.mocked(api.get).mockReturnValue(new Promise(() => undefined));
  queryClient.clear();
  await open();

  const loading = screen.getByLabelText("common.loading");
  expect(loading).not.toContainElement(screen.getByLabelText("common.back"));
});
