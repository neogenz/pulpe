import {
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";
import { router } from "expo-router";
import type { BudgetSparse } from "pulpe-shared";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import BudgetsScreen from "@/app/(main)/(tabs)/(budgets)/budgets";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

import { uniqueBudgets } from "./budget-list-selectors";

const mockInvalidateBudgets = jest.fn(async () => undefined);
const mockRefetchStaleList = jest.fn(async () => undefined);
const mockInvalidateSettings = jest.fn(async () => undefined);
const mockGenerationResult: {
  createdCount?: string;
  skippedCount?: string;
  deletedMonth?: string;
} = {};
const mockBudgets = {
  data: [] as BudgetSparse[],
  isPending: false,
  isError: false,
  isRefetching: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  isFetchNextPageError: false,
  fetchNextPage: jest.fn(async () => undefined),
};
const mockSettings = {
  data: { currency: "CHF", payDayOfMonth: 1 } as {
    currency?: string;
    payDayOfMonth?: number;
  },
  isPending: false,
  isError: false,
};

jest.mock("expo-router", () => {
  const React = jest.requireActual("react");
  return {
    router: { push: jest.fn(), setParams: jest.fn() },
    useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect]),
    useLocalSearchParams: () => mockGenerationResult,
  };
});
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
let mockLocale = "fr";
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: mockLocale,
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${JSON.stringify(params)}`,
  }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  invalidateUserSettings: () => mockInvalidateSettings(),
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  invalidateBudgetData: () => mockInvalidateBudgets(),
  refetchStaleBudgetList: () => mockRefetchStaleList(),
  useBudgetList: () => mockBudgets,
}));

/** The clock the screen reads its current period from: October 2026. */
const NOW = new Date(2026, 9, 12, 9, 0);

function budget(year: number, month: number, remaining = 100): BudgetSparse {
  return {
    id: `budget-${year}-${month}`,
    year,
    month,
    remaining,
    totalIncome: 1000,
    totalExpenses: 500,
    rollover: 0,
  };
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
        <BudgetsScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = "fr";
  useAmountVisibility.setState({ areAmountsHidden: false });
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  Object.assign(mockBudgets, {
    data: [],
    isPending: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
  });
  Object.assign(mockSettings, {
    data: { currency: "CHF", payDayOfMonth: 1 },
    isPending: false,
    isError: false,
  });
  delete mockGenerationResult.createdCount;
  delete mockGenerationResult.skippedCount;
  delete mockGenerationResult.deletedMonth;
});

afterEach(() => {
  useAmountVisibility.setState({ areAmountsHidden: false });
  jest.useRealTimers();
});

it("asks once for a stale list when the tab gains focus", async () => {
  await renderScreen();

  expect(mockRefetchStaleList).toHaveBeenCalledTimes(1);
});

it("renders loading, retryable failure and empty creation states", async () => {
  mockBudgets.isPending = true;
  const view = await renderScreen();
  expect(view.getByLabelText("common.loading")).toBeTruthy();

  Object.assign(mockBudgets, {
    data: undefined,
    isPending: false,
    isError: true,
  });
  await view.rerender(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <PaperProvider theme={pulpeLightTheme}>
        <BudgetsScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockInvalidateSettings).toHaveBeenCalledTimes(1);
  expect(mockInvalidateBudgets).toHaveBeenCalledTimes(1);

  mockBudgets.isError = false;
  await view.rerender(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <PaperProvider theme={pulpeLightTheme}>
        <BudgetsScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(view.getByText("budgets.list.create"));
  expect(router.push).toHaveBeenCalledWith("/budget/create");
});

it("keeps the months it has when a refresh fails, but not without settings", async () => {
  Object.assign(mockBudgets, { data: [budget(2026, 10)], isError: true });
  const kept = await renderScreen();
  expect(kept.getByText("Octobre")).toBeTruthy();
  await kept.unmount();

  Object.assign(mockSettings, { data: undefined, isError: true });
  const view = await renderScreen();
  expect(view.getByText("budgets.list.loadErrorTitle")).toBeTruthy();
});

it("names the months in the language of the app", async () => {
  mockLocale = "de";
  mockBudgets.data = [budget(2026, 10), budget(2026, 11)];
  const view = await renderScreen();

  expect(view.getByText("Oktober")).toBeTruthy();
  expect(
    view.getByText('budgets.list.nextFree:{"month":"Dezember 2026"}'),
  ).toBeTruthy();
});

it("plans several months from the card that offers the next free one", async () => {
  mockBudgets.data = [budget(2026, 10)];
  const view = await renderScreen();

  await fireEvent.press(view.getByText("budgets.list.planMany"));

  expect(router.push).toHaveBeenCalledWith("/budget/plan");
});

it("creates a budget from its FAB, over the list as over the empty state", async () => {
  mockBudgets.data = [budget(2026, 10)];
  const view = await renderScreen();

  await fireEvent.press(
    view.getByLabelText("budgets.list.createAccessibility"),
  );
  expect(router.push).toHaveBeenCalledWith("/budget/create");

  mockBudgets.data = [];
  await view.rerender(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 400, height: 800 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <PaperProvider theme={pulpeLightTheme}>
        <BudgetsScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
  expect(view.getByTestId("budgets-create")).toBeTruthy();
});

it("reads the month in progress first, then the ones ahead, and opens a month", async () => {
  mockBudgets.data = [
    budget(2026, 11, 300),
    budget(2025, 12),
    budget(2026, 10, 200),
    budget(2026, 1, 50),
  ];
  const view = await renderScreen();

  // The closed month lives in the grid only: no « Mois clos » block.
  const names = view
    .getAllByText(/^(Janvier|Octobre|Novembre|Décembre)$/)
    .map((node) => node.props.children);
  expect(names).toEqual(["Octobre", "Novembre"]);
  expect(view.getByText("budgets.list.current")).toBeTruthy();
  expect(view.getByText("budgets.list.upcoming")).toBeTruthy();
  // The month in progress carries the budget page's consumption: 500 of 1000.
  expect(
    view.getByText(`budgets.list.usage:${JSON.stringify({ percent: 50 })}`),
  ).toBeTruthy();

  await fireEvent.press(view.getByTestId("budget-row-budget-2026-10"));
  expect(router.push).toHaveBeenCalledWith("/budget/budget-2026-10");
});

it("dates the month in progress by day, and the ones ahead by their span", async () => {
  mockBudgets.data = [budget(2026, 10), budget(2026, 11)];
  const view = await renderScreen();

  expect(
    within(view.getByTestId("budget-row-budget-2026-10")).getByText(
      /budgets\.list\.periodDay:.*"day":12,"total":31/,
    ),
  ).toBeTruthy();
  expect(
    within(view.getByTestId("budget-row-budget-2026-11")).getByText(
      /^budgets\.list\.period:/,
    ),
  ).toBeTruthy();
});

it.each([200, -200, 0, undefined])(
  "labels the current remaining amount %s and the upcoming amount",
  async (remaining) => {
    mockBudgets.data = [{ ...budget(2026, 10), remaining }, budget(2026, 11)];
    const view = await renderScreen();
    const current = within(view.getByTestId("budget-row-budget-2026-10"));
    const upcoming = within(view.getByTestId("budget-row-budget-2026-11"));

    expect(
      current
        .queryAllByText(/^budgets\.list\.available/)
        .map((node) => node.props.children),
    ).toEqual(remaining === undefined ? [] : ["budgets.list.available"]);
    expect(
      upcoming.getByText("budgets.list.availablePlanned"),
    ).toBeOnTheScreen();
  },
);

it("draws the twelve months and opens a closed one from its cell", async () => {
  mockBudgets.data = [budget(2026, 2, 180), budget(2026, 10), budget(2026, 11)];
  const view = await renderScreen();

  expect(view.getByText("budgets.list.yearCaption")).toBeTruthy();
  expect(view.getByText("janv.")).toBeTruthy();
  expect(view.getByText("déc.")).toBeTruthy();
  expect(
    view.getByTestId("hand-ring", { includeHiddenElements: true }),
  ).toBeTruthy();

  await fireEvent.press(view.getByTestId("budget-cell-budget-2026-2"));
  expect(router.push).toHaveBeenCalledWith("/budget/budget-2026-2");
});

it("inks the month in progress and the ones ahead, and quiets only a closed one", async () => {
  mockBudgets.data = [
    budget(2026, 2, 180),
    budget(2026, 10, 250),
    budget(2026, 11, 320),
  ];
  const view = await renderScreen();
  const inkOf = (id: string, amount: RegExp) =>
    StyleSheet.flatten(
      within(view.getByTestId(`budget-cell-budget-2026-${id}`)).getByText(
        amount,
        { includeHiddenElements: true },
      ).props.style,
    ).color;

  expect(inkOf("2", /180/)).toBe(pulpeLightTheme.colors.onSurfaceVariant);
  expect(inkOf("10", /250/)).toBe(pulpeLightTheme.colors.onSurface);
  expect(inkOf("11", /320/)).toBe(pulpeLightTheme.colors.onSurface);
});

it("keeps a month's amount on one line, shrinking it instead of breaking it at large text sizes", async () => {
  mockBudgets.data = [budget(2026, 2, 180)];
  const view = await renderScreen();

  const cell = within(view.getByTestId("budget-cell-budget-2026-2"));
  const amount = cell.getByText(/180/, { includeHiddenElements: true });
  expect(amount.props.numberOfLines).toBe(1);
  expect(amount.props.adjustsFontSizeToFit).toBe(true);
});

it("opens the creation form from an empty month that can still be created", async () => {
  mockBudgets.data = [budget(2026, 10)];
  const view = await renderScreen();

  await fireEvent.press(view.getByTestId("budget-cell-new-12"));

  expect(router.push).toHaveBeenCalledWith({
    pathname: "/budget/create",
    params: { month: 12, year: 2026 },
  });
});

it("leaves an empty month already behind us as a plain outline", async () => {
  mockBudgets.data = [budget(2026, 10)];
  const view = await renderScreen();

  expect(view.queryByTestId("budget-cell-new-1")).toBeNull();
  expect(
    view.getByLabelText('budgets.list.cell.none:{"month":"janv."}'),
  ).toBeTruthy();
});

it.each([300, -300, 0])(
  "masks the amount of a cell for a remaining of %s",
  async (remaining) => {
    mockBudgets.data = [budget(2026, 10, remaining)];
    useAmountVisibility.setState({ areAmountsHidden: true });
    const view = await renderScreen();

    expect(
      view.getByLabelText(
        'budgets.list.cell.current:{"month":"oct.","amount":"•••"}',
      ),
    ).toBeTruthy();
    expect(view.queryByText(/[+-]•••/)).toBeNull();
  },
);

it("offers to create the next month still missing, with that month", async () => {
  mockBudgets.data = [budget(2026, 10), budget(2026, 11)];
  const view = await renderScreen();

  await fireEvent.press(view.getByTestId("budgets-create-missing"));

  expect(router.push).toHaveBeenCalledWith({
    pathname: "/budget/create",
    params: { month: 12, year: 2026 },
  });
});

it("offers the next free month even when it falls in the next year", async () => {
  mockBudgets.data = [10, 11, 12].map((month) => budget(2026, month));
  const view = await renderScreen();

  expect(
    view.getByText(/^budgets\.list\.nextFree:.*janvier 2027/),
  ).toBeTruthy();
  await fireEvent.press(view.getByTestId("budgets-create-missing"));
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/budget/create",
    params: { month: 1, year: 2027 },
  });
});

it("moves to another year from the picker, a year behind us with nothing to create", async () => {
  mockBudgets.data = [budget(2025, 6, 40), budget(2026, 10)];
  const view = await renderScreen();

  await fireEvent.press(view.getByRole("radio", { name: "2025" }));

  expect(view.getByTestId("budget-cell-budget-2025-6")).toBeTruthy();
  expect(view.queryByText("Octobre")).toBeNull();
  expect(view.queryByTestId("budgets-create-missing")).toBeNull();
  expect(view.queryByText("budgets.list.upcoming")).toBeNull();
});

it("reads every page, since a year cut at a page boundary closes wrong", async () => {
  Object.assign(mockBudgets, {
    data: [budget(2026, 10)],
    hasNextPage: true,
  });
  await renderScreen();

  await waitFor(() => expect(mockBudgets.fetchNextPage).toHaveBeenCalled());
});

it("stops reading at a failed page and offers the retry instead", async () => {
  Object.assign(mockBudgets, {
    data: [budget(2026, 10)],
    hasNextPage: true,
    isFetchNextPageError: true,
  });
  const view = await renderScreen();

  expect(view.getByText("budgets.list.loadErrorTitle")).toBeTruthy();
  expect(mockBudgets.fetchNextPage).not.toHaveBeenCalled();
});

it("announces zero creations and clears both navigation counters", async () => {
  mockBudgets.data = [budget(2026, 10)];
  Object.assign(mockGenerationResult, { createdCount: "0", skippedCount: "2" });
  const view = await renderScreen();

  expect(view.getByText(/budgets\.plan\.result/)).toBeTruthy();
  await fireEvent(view.getByText(/budgets\.plan\.result/), "onDismiss");
  await waitFor(() =>
    expect(router.setParams).toHaveBeenCalledWith({
      createdCount: undefined,
      skippedCount: undefined,
    }),
  );
});

it("confirms a deleted month on arrival, then clears the flag", async () => {
  mockBudgets.data = [budget(2026, 10)];
  mockGenerationResult.deletedMonth = "1";
  const view = await renderScreen();

  expect(view.getByText("budgets.list.monthDeleted")).toBeTruthy();
  await fireEvent(view.getByText("budgets.list.monthDeleted"), "onDismiss");
  await waitFor(() =>
    expect(router.setParams).toHaveBeenCalledWith({ deletedMonth: undefined }),
  );
});

it("says nothing about a deletion on an ordinary visit", async () => {
  mockBudgets.data = [budget(2026, 10)];
  const view = await renderScreen();

  expect(view.queryByText("budgets.list.monthDeleted")).toBeNull();
});

it("keeps one stable row when consecutive pages overlap", () => {
  const first = [budget(2026, 10), budget(2026, 9)];
  const second = [budget(2026, 9), budget(2026, 8)];

  expect(uniqueBudgets([first, second]).map((row) => row.id)).toEqual([
    "budget-2026-10",
    "budget-2026-9",
    "budget-2026-8",
  ]);
});
