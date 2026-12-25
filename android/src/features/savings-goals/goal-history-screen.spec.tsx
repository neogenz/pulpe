import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { PaperProvider } from "react-native-paper";

import GoalHistoryScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/goal/[id]/history";
import { api } from "@/core/api/api";
import { queryClient } from "@/core/query/query-client";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: "goal-1" }),
}));
jest.mock("@/core/api/api", () => ({ api: { get: jest.fn() } }));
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
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({ data: { currency: "CHF", payDayOfMonth: null } }),
}));

const month = (
  number: number,
  confirmedAmount: number,
  confirmedCumulative: number,
) => ({
  month: number,
  year: 2026,
  state: number === 11 ? "current" : "past",
  plannedAmount: 500,
  confirmedAmount,
  confirmedCumulative,
  lines: [],
});

const progress = {
  initialAmount: 300,
  confirmed: 1000,
  months: [month(10, 500, 800), month(11, 400, 1000)],
};

const withdrawal = {
  transactionId: "w-1",
  budgetId: "budget-11",
  name: "Billets",
  transactionDate: "2026-11-12T09:00:00.000Z",
  amount: 200,
  checkedAt: null,
};

let server: { progress: unknown; withdrawals: unknown };

async function open() {
  await render(
    <QueryClientProvider client={queryClient}>
      <PaperProvider>
        <GoalHistoryScreen />
      </PaperProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date("2026-11-24T12:00:00.000Z"),
    advanceTimers: true,
  });
  queryClient.clear();
  server = { progress, withdrawals: [withdrawal] };
  jest.mocked(api.get).mockImplementation(async (path) => {
    const value = path.endsWith("/progress")
      ? server.progress
      : path.endsWith("/withdrawals")
        ? server.withdrawals
        : { name: "Voyage Japon" };
    if (value instanceof Error) throw value;
    return { data: value };
  });
});

afterEach(() => jest.useRealTimers());

it("adds up starting amount, payments and withdrawals to what is put aside", async () => {
  await open();

  expect(await screen.findByText("Billets")).toBeTruthy();
  expect(screen.getByText("goals.history.start")).toBeTruthy();
  expect(screen.getByText("300")).toBeTruthy();
  // Beside a long label in large text, the figure goes under it instead of off the screen.
  expect(screen.getByText("+900").parent).toHaveStyle({ flexWrap: "wrap" });
  expect(screen.getByText(/^[-−]200$/)).toBeTruthy();
  expect(screen.getByText(/^1’000\sCHF$/)).toBeTruthy();
  expect(
    screen.getByLabelText(/contributionAccessibility.*400.*80 %/),
  ).toBeTruthy();
  expect(screen.getByText(/filters\.unchecked$/)).toBeTruthy();
});

it("leaves out the starting and withdrawn lines when there are none", async () => {
  server = {
    progress: { ...progress, initialAmount: 0 },
    withdrawals: [],
  };
  await open();
  await screen.findByText("goals.history.saved");

  expect(screen.queryByText("goals.history.start")).toBeNull();
  expect(screen.queryByText("goals.history.withdrawn")).toBeNull();
});

it("warns that withdrawals are missing and brings them back on retry", async () => {
  server.withdrawals = new Error("offline");
  await open();
  await screen.findByText(
    "goals.withdrawals.loadError",
    {},
    { timeout: 10_000 },
  );

  server.withdrawals = [withdrawal];
  await fireEvent.press(screen.getByText("common.retry"));

  expect(await screen.findByText("Billets")).toBeTruthy();
});

it("offers to retry instead of showing an empty account", async () => {
  server.progress = new Error("offline");
  await open();
  await screen.findByText(
    "goals.detail.loadErrorTitle",
    {},
    { timeout: 10_000 },
  );
  expect(screen.queryByText("goals.history.saved")).toBeNull();

  server.progress = progress;
  await fireEvent.press(screen.getByText("common.retry"));
  await act(() => jest.advanceTimersByTimeAsync(0));

  expect(await screen.findByText("goals.history.saved")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("common.back"));
  expect(router.back).toHaveBeenCalled();
});
