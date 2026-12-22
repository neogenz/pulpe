import { fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import type { SavingsGoal } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import GoalsScreen from "@/app/(main)/(tabs)/(goals)/goals";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

const mockGoals = {
  data: [] as SavingsGoal[],
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockProgress: Record<string, unknown> = {};
let mockHasSeenIntro = true;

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
  useUserSettings: () => ({
    data: { currency: "CHF", payDayOfMonth: 1 },
    isPending: false,
    isError: false,
  }),
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  useSavingsGoals: () => mockGoals,
  useSavingsGoalsProgress: () => mockProgress,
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
      <PaperProvider theme={pulpeLightTheme}>
        <GoalsScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useAmountVisibility.setState({ areAmountsHidden: false });
  mockGoals.data = [];
  mockGoals.isPending = false;
  mockHasSeenIntro = true;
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
