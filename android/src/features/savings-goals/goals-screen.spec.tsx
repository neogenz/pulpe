import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import type { SavingsGoal } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import GoalsScreen from "@/app/(main)/(tabs)/(goals)/goals";
import { queryClient } from "@/core/query/query-client";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

const mockGoals = {
  data: [] as SavingsGoal[],
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockSettings = {
  data: { currency: "CHF", payDayOfMonth: 1 } as object | undefined,
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockProgress: Record<string, unknown> = {};
let mockHasProgressFailed = false;
let mockHasSeenIntro = true;

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 411, height: 914 }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), setParams: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  useSavingsGoals: () => mockGoals,
  goalKeys: { all: ["savings-goals"] },
  useSavingsGoalsProgress: () => ({
    byGoalId: mockProgress,
    hasFailed: mockHasProgressFailed,
  }),
}));
jest.mock("@/features/savings-goals/goals-intro-gate", () => ({
  hasSeenGoalsIntro: () => mockHasSeenIntro,
  markGoalsIntroSeen: jest.fn(),
}));
jest.mock("@/features/savings-goals/components/goal-form-sheet", () => ({
  GoalFormSheet: () => null,
}));

function goal(id: string, status: SavingsGoal["status"]): SavingsGoal {
  return {
    id,
    name: `Objectif ${id}`,
    status,
    targetAmount: 1000,
    targetDate: null,
  } as SavingsGoal;
}

function renderScreen() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <QueryClientProvider client={queryClient}>
        <PaperProvider theme={pulpeLightTheme}>
          <GoalsScreen />
        </PaperProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useAmountVisibility.setState({ areAmountsHidden: false });
  mockGoals.data = [];
  mockGoals.isPending = false;
  Object.assign(mockSettings, {
    data: { currency: "CHF", payDayOfMonth: 1 },
    isError: false,
  });
  mockHasSeenIntro = true;
  mockHasProgressFailed = false;
  mockFontScale = 1;
  for (const key of Object.keys(mockProgress)) delete mockProgress[key];
});

it("keeps its title in place while the goals are on their way", async () => {
  mockGoals.isPending = true;
  const view = await renderScreen();

  expect(view.getByText("goals.list.title")).toBeTruthy();
  expect(view.getByLabelText("common.loading")).toBeTruthy();
});

it("shows no title before the intro, which has none", async () => {
  mockGoals.isPending = true;
  mockHasSeenIntro = false;
  const view = await renderScreen();

  expect(view.queryByText("goals.list.title")).toBeNull();
});

it("says the settings could not be read before it plays the intro", async () => {
  Object.assign(mockSettings, { data: undefined, isError: true });
  mockHasSeenIntro = false;
  const view = await renderScreen();

  await fireEvent.press(view.getByText("common.retry"));

  expect(mockSettings.refetch).toHaveBeenCalledTimes(1);
});

it("offers the first goal and three starting points when there is none", async () => {
  const view = await renderScreen();

  expect(view.getByText("goals.list.emptyTitle")).toBeTruthy();
  expect(view.getByText("goals.list.create")).toBeTruthy();
  expect(view.getByText("goals.list.starter.cushion")).toBeTruthy();
  expect(view.queryByTestId("goals-create")).toBeNull();
});

it("sums every goal, the reached ones too, into the one highlighted amount", async () => {
  mockGoals.data = [
    goal("a", "ACTIVE"),
    goal("p", "PAUSED"),
    goal("c", "COMPLETED"),
  ];
  mockProgress.a = { confirmed: 300, achievementPercent: 30, months: [] };
  mockProgress.p = { confirmed: 900, achievementPercent: 90, months: [] };
  mockProgress.c = { confirmed: 500, achievementPercent: 100, months: [] };
  const view = await renderScreen();

  expect(view.getByText('goals.list.totalSet:{"amount":"1’700"}')).toBeTruthy();
});

it("announces no total while one goal is still being read", async () => {
  mockGoals.data = [goal("a", "ACTIVE"), goal("p", "PAUSED")];
  mockProgress.a = { confirmed: 300, achievementPercent: 30, months: [] };
  const view = await renderScreen();

  expect(view.queryByText(/goals\.list\.totalSet/)).toBeNull();
  // The line keeps its height for the total to come.
  expect(view.getByTestId("highlighted-sentence").props.children).toBe(" ");
});

it("reads the progressions again too when the page is pulled", async () => {
  const invalidate = jest
    .spyOn(queryClient, "invalidateQueries")
    .mockResolvedValue();
  mockGoals.data = [goal("a", "ACTIVE")];
  const view = await renderScreen();
  const scroll = view.getByTestId("goals-scroll");

  await act(async () => scroll.props.refreshControl.props.onRefresh());

  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["savings-goals"] });
});

it("says a progression could not be read, and tries again", async () => {
  const invalidate = jest
    .spyOn(queryClient, "invalidateQueries")
    .mockResolvedValue();
  mockGoals.data = [goal("a", "ACTIVE")];
  mockHasProgressFailed = true;
  const view = await renderScreen();

  expect(view.getByRole("alert")).toBeTruthy();
  expect(view.queryByTestId("highlighted-sentence")).toBeNull();
  await fireEvent.press(view.getByText("common.retry"));

  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["savings-goals"] });
});

it.each([
  [1, "50%" as const],
  [2, "100%" as const],
])(
  "gives each tile the width its name needs (text %s times)",
  async (fontScale, width) => {
    mockFontScale = fontScale;
    mockGoals.data = [goal("a", "ACTIVE")];
    const view = await renderScreen();

    expect(view.getByTestId("goal-row-a").parent).toHaveStyle({ width });
  },
);

it("draws active goals as tiles and the others as rows that open them", async () => {
  mockGoals.data = [goal("a", "ACTIVE"), goal("p", "PAUSED")];
  mockProgress.a = { confirmed: 300, achievementPercent: 30, months: [] };
  mockProgress.p = { confirmed: 900, achievementPercent: 90, months: [] };
  const view = await renderScreen();

  expect(view.getByTestId("goal-tile-new")).toBeTruthy();
  await fireEvent.press(view.getByTestId("goal-row-p"));
  expect(router.push).toHaveBeenCalledWith("/goal/p");
});

it("keeps the round plus once there is a goal", async () => {
  mockGoals.data = [goal("a", "ACTIVE")];
  mockProgress.a = { confirmed: 300, achievementPercent: 30, months: [] };
  const view = await renderScreen();

  expect(view.getByTestId("goals-create")).toBeTruthy();
});
