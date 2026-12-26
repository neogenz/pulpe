import { act, fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import { BackHandler } from "react-native";

import PlanBudgetsScreen from "@/app/(main)/budget/plan";

const mockTemplates = {
  data: [] as { id: string; name: string; isDefault: boolean }[],
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockBudgets = {
  data: [] as { month: number; year: number }[],
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockSettings = {
  data: { payDayOfMonth: 25 },
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockSummaries = new Map<string, { available: number }>();
const mockGenerate = {
  mutate: jest.fn(),
  isPending: false,
  isError: false,
};
const mockBackHandlers: Parameters<typeof BackHandler.addEventListener>[1][] =
  [];
const removeBackHandler = jest.fn();

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), dismissTo: jest.fn(), replace: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      options?.count === undefined ? key : `${key}:${String(options.count)}`,
  }),
}));
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => false,
}));
jest.mock("@/core/ui/date-format", () => ({
  formatMonthName: (month: number, year: number) => `${year}-${month}`,
  formatMonthLabel: (month: number, year: number) => `L${year}-${month}`,
  formatMonthShort: (month: number) => `m${month}`,
  ofMonth: (name: string) => `de ${name}`,
}));
jest.mock("@/core/ui/menu", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  function Menu({
    visible,
    anchor,
    children,
  }: {
    visible: boolean;
    anchor: React.ReactNode;
    children: React.ReactNode;
  }) {
    return (
      <View>
        {anchor}
        {visible ? children : null}
      </View>
    );
  }
  function MenuItem({
    title,
    onPress,
  }: {
    title: string;
    onPress: () => void;
  }) {
    return (
      <Pressable accessibilityLabel={`option:${title}`} onPress={onPress}>
        <Text>{title}</Text>
      </Pressable>
    );
  }
  Menu.Item = MenuItem;
  return { Menu };
});
jest.mock("@/core/ui/nav-title", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    NavTitle: ({ title, onBack }: { title: string; onBack: () => void }) => (
      <View>
        <Pressable accessibilityLabel="common.back" onPress={onBack} />
        <Text>{title}</Text>
      </View>
    ),
  };
});
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => mockBudgets,
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => mockTemplates,
  useTemplateSummaries: () => mockSummaries,
}));
jest.mock("@/features/budgets/generate-budgets-mutation", () => ({
  useGenerateBudgets: () => mockGenerate,
}));
jest.mock("react-native-paper", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ...jest.requireActual("react-native-paper"),
    ActivityIndicator: ({
      accessibilityLabel,
    }: {
      accessibilityLabel: string;
    }) => <Text>{accessibilityLabel}</Text>,
    Appbar: {
      BackAction: ({
        onPress,
        disabled,
        accessibilityLabel,
      }: {
        onPress: () => void;
        disabled?: boolean;
        accessibilityLabel: string;
      }) => (
        <Pressable
          onPress={onPress}
          disabled={disabled}
          accessibilityLabel={accessibilityLabel}
        />
      ),
      Content: ({ title }: { title: string }) => <Text>{title}</Text>,
    },
    Button: ({
      children,
      onPress,
      disabled,
      accessibilityLabel,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      disabled?: boolean;
      accessibilityLabel?: string;
    }) => (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
      >
        <Text>{children}</Text>
      </Pressable>
    ),
    Divider: () => null,
    HelperText: ({ children }: { children: React.ReactNode }) => (
      <Text>{children}</Text>
    ),
    Text,
    useTheme: () => ({
      colors: {
        background: "white",
        surface: "white",
        onSurface: "black",
        onSurfaceVariant: "gray",
        primary: "purple",
        surfaceVariant: "white",
      },
    }),
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 8, 1, 12));
  jest.clearAllMocks();
  Object.assign(mockTemplates, {
    data: [
      {
        id: "11111111-2222-3333-4444-555555555555",
        name: "Mois standard",
        isDefault: true,
      },
    ],
    isPending: false,
    isError: false,
  });
  Object.assign(mockSettings, {
    data: { payDayOfMonth: 25 },
    isPending: false,
    isError: false,
  });
  Object.assign(mockBudgets, { data: [], isPending: false, isError: false });
  Object.assign(mockGenerate, { isPending: false, isError: false });
  mockSummaries.clear();
  mockBackHandlers.length = 0;
  removeBackHandler.mockClear();
  jest
    .spyOn(BackHandler, "addEventListener")
    .mockImplementation((_event, listener) => {
      mockBackHandlers.push(listener);
      return { remove: removeBackHandler };
    });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("starts on twelve pay-day-aware periods and submits the shared payload", async () => {
  const view = await render(<PlanBudgetsScreen />);

  expect(view.getByText("2026-9 2026")).toBeTruthy();
  expect(view.getByText("2027-8 2027")).toBeTruthy();
  expect(view.getByText("budgets.plan.chosen:12")).toBeTruthy();
  expect(view.getByText("Mois standard")).toBeTruthy();
  expect(view.getByText("budgets.plan.default")).toBeTruthy();

  await fireEvent.press(view.getByLabelText("budgets.plan.submit:12"));
  expect(mockGenerate.mutate).toHaveBeenCalledWith(
    {
      templateId: "11111111-2222-3333-4444-555555555555",
      startMonth: 9,
      startYear: 2026,
      count: 12,
    },
    expect.any(Object),
  );

  const callbacks = mockGenerate.mutate.mock.calls[0]?.[1] as {
    onSuccess: (response: {
      data: { budgets: unknown[]; skippedMonths: unknown[] };
    }) => void;
  };
  await act(() =>
    callbacks.onSuccess({
      data: { budgets: [{}, {}], skippedMonths: [{}] },
    }),
  );
  // Pops back to the tabs this screen was pushed over: `replace` would stack
  // a second tabs navigator, and back would walk through both.
  expect(router.dismissTo).toHaveBeenCalledWith({
    pathname: "/budgets",
    params: { createdCount: "2", skippedCount: "1" },
  });
  expect(router.replace).not.toHaveBeenCalled();
});

it("sets the end and the start from the months their rows offer", async () => {
  const view = await render(<PlanBudgetsScreen />);

  await fireEvent.press(view.getByText("budgets.plan.to"));
  expect(view.queryByLabelText("option:L2026-8")).toBeNull();
  await fireEvent.press(view.getByLabelText("option:L2026-12"));
  expect(view.getByText("budgets.plan.chosen:4")).toBeTruthy();

  // A start past the chosen end takes the end back to twelve months.
  await fireEvent.press(view.getByText("budgets.plan.from"));
  await fireEvent.press(view.getByLabelText("option:L2027-2"));
  expect(view.getByText("budgets.plan.chosen:12")).toBeTruthy();
  expect(view.getByText("2028-1 2028")).toBeTruthy();

  // The last end on offer is the server's limit, counted from the start.
  await fireEvent.press(view.getByText("budgets.plan.to"));
  expect(view.getByLabelText("option:L2030-1")).toBeTruthy();
  expect(view.queryByLabelText("option:L2030-2")).toBeNull();
  await fireEvent.press(view.getByLabelText("option:L2028-1"));

  await fireEvent.press(view.getByLabelText("budgets.plan.submit:12"));
  expect(mockGenerate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ startMonth: 2, startYear: 2027, count: 12 }),
    expect.any(Object),
  );
});

it("chooses the model from its row", async () => {
  mockTemplates.data = [
    { id: "template-a", name: "Mois standard", isDefault: true },
    { id: "template-b", name: "Mois d'été", isDefault: false },
  ];
  const view = await render(<PlanBudgetsScreen />);

  await fireEvent.press(view.getByText("Mois standard"));
  await fireEvent.press(view.getByLabelText("option:Mois d'été"));
  await fireEvent.press(view.getByLabelText("budgets.plan.submit:12"));

  expect(mockGenerate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ templateId: "template-b" }),
    expect.any(Object),
  );
  expect(view.queryByText("budgets.plan.default")).toBeNull();
});

it("opens on the first month without a budget", async () => {
  mockBudgets.data = [9, 10, 11].map((month) => ({ month, year: 2026 }));
  const view = await render(<PlanBudgetsScreen />);

  expect(view.getByText("2026-12 2026")).toBeTruthy();
  expect(view.getByLabelText("budgets.plan.submit:12")).toBeTruthy();
});

it("keeps the range it sent while the months it created come in", async () => {
  const view = await render(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByLabelText("budgets.plan.submit:12"));

  mockBudgets.data = [9, 10, 11].map((month) => ({ month, year: 2026 }));
  await view.rerender(<PlanBudgetsScreen />);

  expect(view.getByText("2026-9 2026")).toBeTruthy();
  expect(view.getByText("2027-8 2027")).toBeTruthy();
});

it("marks the months that are already there and creates only the others", async () => {
  mockBudgets.data = [{ month: 10, year: 2026 }];
  const view = await render(<PlanBudgetsScreen />);

  expect(view.getAllByText("budgets.plan.alreadyThere")).toHaveLength(1);
  expect(view.getAllByText("budgets.plan.new")).toHaveLength(11);
  expect(view.getByText("budgets.plan.existingOne:11")).toBeTruthy();

  await fireEvent.press(view.getByLabelText("budgets.plan.submit:11"));
  // The server skips the existing month: the whole span is still sent.
  expect(mockGenerate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ startMonth: 9, count: 12 }),
    expect.any(Object),
  );
});

it("says the current disponible stays only when no created month can move it", async () => {
  const view = await render(<PlanBudgetsScreen />);
  // September is lived and has no budget: creating it is not « ne change pas ».
  expect(view.queryByText("budgets.plan.impactTitle")).toBeNull();
  expect(view.queryByText("budgets.plan.impactNote")).toBeNull();

  mockSummaries.set("11111111-2222-3333-4444-555555555555", { available: 900 });
  await view.rerender(<PlanBudgetsScreen />);
  expect(view.queryByText("budgets.plan.impactTitle")).toBeNull();
  expect(view.getAllByText("budgets.plan.impactNote")).toHaveLength(1);

  mockBudgets.data = [{ month: 9, year: 2026 }];
  await view.rerender(<PlanBudgetsScreen />);
  expect(view.getByText("budgets.plan.impactTitle")).toBeTruthy();
  expect(view.getByText("budgets.plan.impactNote")).toBeTruthy();

  // In the range, but already there: it is skipped, so it still does not move.
  await fireEvent.press(view.getByText("budgets.plan.from"));
  await fireEvent.press(view.getByLabelText("option:L2026-9"));
  expect(view.getByText("budgets.plan.impactTitle")).toBeTruthy();
});

it("creates nothing when every month of the span exists", async () => {
  mockBudgets.data = [{ month: 9, year: 2026 }];
  const view = await render(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByText("budgets.plan.from"));
  await fireEvent.press(view.getByLabelText("option:L2026-9"));
  await fireEvent.press(view.getByText("budgets.plan.to"));
  await fireEvent.press(view.getByLabelText("option:L2026-9"));

  expect(view.getByText("budgets.plan.existingAll:1")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("budgets.plan.submit:0"));
  expect(mockGenerate.mutate).not.toHaveBeenCalled();
});

it("keeps a failed generation on screen", async () => {
  mockGenerate.isError = true;
  const view = await render(<PlanBudgetsScreen />);

  expect(view.getByText("budgets.plan.error")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("budgets.plan.submit:12"));
  expect(mockGenerate.mutate).toHaveBeenCalledTimes(1);
});

it("blocks visible and hardware back only while generation is pending", async () => {
  const view = await render(<PlanBudgetsScreen />);

  mockGenerate.isPending = true;
  await view.rerender(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByLabelText("common.back"));

  expect(router.back).not.toHaveBeenCalled();
  expect(mockBackHandlers.at(-1)?.({} as never)).toBe(true);

  mockGenerate.isPending = false;
  mockGenerate.isError = true;
  await view.rerender(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByLabelText("common.back"));

  expect(removeBackHandler).toHaveBeenCalledTimes(1);
  expect(router.back).toHaveBeenCalledTimes(1);
});

it("renders loading, retryable failure and missing-template states", async () => {
  mockSettings.isPending = true;
  const view = await render(<PlanBudgetsScreen />);
  expect(view.getByText("common.loading")).toBeTruthy();

  Object.assign(mockSettings, {
    data: undefined,
    isPending: false,
    isError: true,
  });
  await view.rerender(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockSettings.refetch).toHaveBeenCalledTimes(1);
  expect(mockTemplates.refetch).toHaveBeenCalledTimes(1);
  expect(mockBudgets.refetch).toHaveBeenCalledTimes(1);

  Object.assign(mockSettings, { data: { payDayOfMonth: 25 }, isError: false });
  mockTemplates.data = [];
  await view.rerender(<PlanBudgetsScreen />);
  await fireEvent.press(view.getByText("budgets.plan.viewTemplates"));
  expect(router.dismissTo).toHaveBeenCalledWith("/templates");
  expect(router.replace).not.toHaveBeenCalled();
});
