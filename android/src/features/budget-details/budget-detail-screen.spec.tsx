import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import type {
  BudgetDetailsResponse,
  BudgetLine,
  Transaction,
} from "pulpe-shared";

import BudgetDetailScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/budget/[id]";

const mockDetailsRefetch = jest.fn(async () => undefined);
const mockSettingsRefetch = jest.fn(async () => undefined);
const mockToggleRequest = jest.fn();
const mockDetails = {
  data: undefined as BudgetDetailsResponse["data"] | undefined,
  isPending: false,
  isError: false,
  isRefetching: false,
  refetch: mockDetailsRefetch,
};
const mockSettings = {
  data: { currency: "CHF", payDayOfMonth: null },
  isPending: false,
  isError: false,
  refetch: mockSettingsRefetch,
};
const mockTranslate = jest.fn((key: string, _options?: object) => key);
/** Null until the list is read. */
let mockBudgetList: { id: string; month: number; year: number }[] | null = null;
const mockPeriodsByYear = new Map<
  number,
  { id: string; month: number; year: number }[]
>();
const mockUseBudgetPeriods = jest.fn((year: number | null) => ({
  data: year === null ? [] : (mockPeriodsByYear.get(year) ?? []),
}));
const mockParams: Record<string, string> = { id: "budget-1" };
const mockToggle = {
  mutateAsync: jest.fn(async () => undefined),
  isPending: false,
  variables: undefined,
};

jest.mock("expo-router", () => {
  const React = jest.requireActual("react");
  return {
    router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void | (() => void)) =>
      React.useEffect(effect, [effect]),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
let mockReducedMotion = false;
let mockRowTransition: unknown;
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: {
      View,
      get FlatList() {
        return jest.requireMock<typeof import("react-native")>("react-native")
          .FlatList;
      },
    },
    LinearTransition: { springify: () => ({ dampingRatio: () => "spring" }) },
    useReducedMotion: () => mockReducedMotion,
  };
});
jest.mock("react-native", () => {
  const actual = jest.requireActual("react-native");
  Object.defineProperty(actual, "FlatList", {
    value: ({
      data,
      renderItem,
      ListHeaderComponent,
      ListEmptyComponent,
      ListFooterComponent,
      itemLayoutAnimation,
    }: {
      itemLayoutAnimation?: unknown;
      data: { key: string }[];
      renderItem: (value: { item: { key: string } }) => React.ReactNode;
      ListHeaderComponent: React.ReactNode;
      ListEmptyComponent: React.ReactNode;
      ListFooterComponent: React.ReactNode;
    }) => {
      mockRowTransition = itemLayoutAnimation;
      return (
        <actual.View>
          {ListHeaderComponent}
          {data.length === 0
            ? ListEmptyComponent
            : data.map((item) => (
                <actual.View key={item.key}>{renderItem({ item })}</actual.View>
              ))}
          {ListFooterComponent}
        </actual.View>
      );
    },
  });
  Object.defineProperty(actual, "RefreshControl", { value: () => null });
  return actual;
});
jest.mock("react-native-paper", () => {
  const { Pressable, Text, TextInput, View } =
    jest.requireActual("react-native");
  return {
    Button: ({
      children,
      onPress,
    }: {
      children: React.ReactNode;
      onPress: () => void;
    }) => (
      <Pressable onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
    ActivityIndicator: ({
      accessibilityLabel,
    }: {
      accessibilityLabel: string;
    }) => <Text>{accessibilityLabel}</Text>,
    Appbar: {
      BackAction: ({ onPress }: { onPress: () => void }) => (
        <Pressable accessibilityLabel="app-back" onPress={onPress} />
      ),
      Content: ({ title }: { title: string }) => <Text>{title}</Text>,
      Action: ({
        onPress,
        accessibilityLabel,
      }: {
        onPress: () => void;
        accessibilityLabel: string;
      }) => (
        <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} />
      ),
    },
    Searchbar: ({
      placeholder,
      value,
      onChangeText,
      onIconPress,
      onClearIconPress,
    }: {
      placeholder: string;
      value: string;
      onChangeText: (value: string) => void;
      onIconPress: () => void;
      onClearIconPress: () => void;
    }) => (
      <View>
        <TextInput
          accessibilityLabel={placeholder}
          value={value}
          onChangeText={onChangeText}
        />
        <Pressable accessibilityLabel="close-search" onPress={onIconPress} />
        <Pressable
          accessibilityLabel="clear-search"
          onPress={onClearIconPress}
        />
      </View>
    ),
    Text,
    useTheme: () => ({
      colors: { background: "white", onSurfaceVariant: "gray" },
    }),
  };
});
jest.mock("@/core/ui/screen-app-bar", () => ({
  ScreenAppBar: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/core/ui/placeholder-screen", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    PlaceholderScreen: ({
      title,
      action,
    }: {
      title: string;
      action: { label: string; onPress: () => void };
    }) => (
      <View>
        <Text>{title}</Text>
        <Pressable onPress={action.onPress}>
          <Text>{action.label}</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("@/core/ui/amount-visibility", () => ({
  useAmountMasking: jest.fn(),
  areAmountsHidden: () => false,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: mockTranslate }),
}));
jest.mock("@/core/ui/date-format", () => ({
  capitalizeFirst: (text: string) => text,
  formatMonthName: (month: number, year: number) => `${year}-${month}`,
  formatDayMonthShort: () => "day",
  ofMonth: (month: string) => `de ${month}`,
}));
jest.mock("@/core/ui/theme", () => ({
  SPRING: { duration: 500, dampingRatio: 0.8 },
  SCREEN_PADDING: 16,
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  RADIUS: { sm: 8, card: 16, full: 999 },
}));
jest.mock("@/core/ui/scheme-colors", () => ({
  useHeroColors: () => ({ surface: "green", ink: "white" }),
  useV2Colors: () => ({ ink3: "gray" }),
}));
jest.mock("@/core/ui/nav-title", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    NavTitle: ({
      title,
      caption,
      children,
    }: {
      title: string;
      caption?: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <Text>{`title:${title}`}</Text>
        <Text>{`caption:${caption}`}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock("@/core/ui/ledger", () => ({
  LedgerSegment: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/core/ui/section-header", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    SectionHeader: ({ title, total }: { title: string; total: string }) => (
      <Text>{`${title}|${total}`}</Text>
    ),
  };
});
jest.mock("@/core/ui/action-button", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ActionButton: ({
      children,
      onPress,
    }: {
      children: React.ReactNode;
      onPress: () => void;
    }) => (
      <Pressable onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});
jest.mock("@/core/tips/tips-store", () => ({
  armTip: jest.fn(),
  dismissTip: jest.fn(),
  useIsTipArmed: () => false,
}));
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  useNetWorth: () => ({ data: undefined }),
}));
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => false,
}));
jest.mock("@/core/tips/tooltip", () => ({ Tooltip: () => null }));
jest.mock("@/features/tags/tag-selection", () => ({
  tagSummary: () => null,
}));
jest.mock("@/features/tags/tag-queries", () => ({
  useTags: () => ({ data: [] }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: {
    all: ["budgets"],
    detail: (id: string) => ["budgets", "detail", id],
  },
  invalidateAfterBudgetWrite: jest.fn(async () => undefined),
  invalidateBudgetData: jest.fn(async () => undefined),
  useBudgetDetails: () => mockDetails,
  useBudgetList: () => ({ data: mockBudgetList ?? undefined }),
  useBudgetPeriods: (year: number | null) => mockUseBudgetPeriods(year),
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  goalKeys: { all: ["savings-goals"] },
}));
jest.mock("@/features/budgets/toggle-check-api", () => ({
  toggleCheck: (target: unknown) => mockToggleRequest(target),
}));
jest.mock("@/features/budgets/toggle-check-mutation", () => ({
  useToggleCheck: () => mockToggle,
  usePendingCheck: () => () => false,
}));
jest.mock("@/features/current-month/current-month-view-model", () => ({
  buildCurrentMonthViewModel: () => ({ ready: true }),
}));
jest.mock("./components/budget-detail-hero", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    BudgetDetailHero: ({
      onPressCalculation,
      onCover,
      note,
      overrun,
      isUpcoming,
    }: {
      onPressCalculation: () => void;
      onCover?: () => void;
      note: string | null;
      overrun: number;
      isUpcoming: boolean;
    }) => (
      <View>
        <Pressable onPress={onPressCalculation}>
          <Text>open-metrics</Text>
        </Pressable>
        <Text>{`hero:note=${note}:overrun=${overrun}:upcoming=${isUpcoming}`}</Text>
        {onCover !== undefined && (
          <Pressable onPress={onCover}>
            <Text>cover</Text>
          </Pressable>
        )}
      </View>
    ),
    BudgetDetailSkeleton: () => <Text>common.loading</Text>,
  };
});
jest.mock("./components/section-extra-rows", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    RolloverRow: ({
      title,
      subtitle,
      amount,
      onPress,
    }: {
      title: string;
      subtitle: string;
      amount: string;
      onPress?: () => void;
    }) => (
      <Pressable onPress={onPress} disabled={onPress === undefined}>
        <Text>{`rollover:${title}|${subtitle}|${amount}`}</Text>
      </Pressable>
    ),
    AddForecastRow: ({
      accessibilityLabel,
      onPress,
    }: {
      accessibilityLabel: string;
      onPress: () => void;
    }) => (
      <Pressable onPress={onPress}>
        <Text>{`add:${accessibilityLabel}`}</Text>
      </Pressable>
    ),
  };
});
jest.mock("./components/budget-line-row", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    BudgetLineRow: ({
      item,
      onPress,
      onToggle,
    }: {
      item: { line: BudgetLine };
      onPress: () => void;
      onToggle: () => void;
    }) => (
      <View>
        <Pressable onPress={onPress}>
          <Text>{`line:${item.line.name}`}</Text>
        </Pressable>
        <Pressable onPress={onToggle}>
          <Text>{`toggle:${item.line.id}`}</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("./components/transaction-row", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    TransactionRow: ({
      transaction,
      isUnplanned,
      onPress,
      onToggle,
    }: {
      transaction: Transaction;
      isUnplanned?: boolean;
      onPress: () => void;
      onToggle: () => void;
    }) => (
      <View>
        <Pressable onPress={onPress}>
          <Text>{`activity:${transaction.name}${isUnplanned === true ? ":unplanned" : ""}`}</Text>
        </Pressable>
        <Pressable onPress={onToggle}>
          <Text>{`toggle:${transaction.id}`}</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("./components/separated-account-section", () => ({
  SeparatedAccountHeader: () => null,
}));
jest.mock("./components/details-filter-bar", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    DetailsFilterBar: ({
      filters,
      checkedCounts,
      onChange,
    }: {
      filters: { kind: string; checked: string; search: string };
      checkedCounts: { over: number };
      onChange: (filters: {
        kind: "all" | "income";
        checked: "all" | "unchecked";
        search: string;
      }) => void;
    }) => (
      <View>
        <Text>{`filters:${filters.kind}:${filters.checked}`}</Text>
        <Text>{`rail:over=${checkedCounts.over}`}</Text>
        <Pressable
          onPress={() => onChange({ ...filters, checked: "over" } as never)}
        >
          <Text>show-over</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange({ ...filters, checked: "all" } as never)}
        >
          <Text>show-all</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("./components/delete-month-action", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    DeleteMonthAction: ({
      budgetId,
      isOpen,
    }: {
      budgetId: string;
      isOpen: boolean;
    }) => <Text>{`delete-month:${budgetId}:${isOpen}`}</Text>,
  };
});
jest.mock("./components/month-menu", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    MonthMenu: ({
      kind,
      canCompare,
      canDelete,
      onChangeKind,
      onGoToMonth,
      onCompare,
      onSearch,
      onTracking,
      onDelete,
    }: {
      kind: string;
      canCompare: boolean;
      canDelete: boolean;
      onChangeKind: (kind: string) => void;
      onGoToMonth: () => void;
      onCompare: () => void;
      onSearch: () => void;
      onTracking: () => void;
      onDelete: () => void;
    }) => (
      <View>
        <Text>{`menu:kind=${kind}:compare=${canCompare}:delete=${canDelete}`}</Text>
        <Pressable
          accessibilityLabel="menu-go-to-month"
          onPress={onGoToMonth}
        />
        <Pressable accessibilityLabel="menu-compare" onPress={onCompare} />
        <Pressable
          accessibilityLabel="budgets.detail.search"
          onPress={onSearch}
        />
        <Pressable accessibilityLabel="menu-tracking" onPress={onTracking} />
        <Pressable accessibilityLabel="menu-delete" onPress={onDelete} />
        <Pressable
          accessibilityLabel="menu-income-only"
          onPress={() => onChangeKind("income")}
        />
      </View>
    ),
  };
});
jest.mock("./components/month-picker-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    MonthPickerSheet: ({
      isVisible,
      months,
      onSelect,
    }: {
      isVisible: boolean;
      months: { id: string }[];
      onSelect: (id: string) => void;
    }) =>
      isVisible ? (
        <View>
          {months.map((month) => (
            <Pressable key={month.id} onPress={() => onSelect(month.id)}>
              <Text>{`month:${month.id}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null,
  };
});
jest.mock("./components/budget-detail-overlays", () => {
  const React = jest.requireActual("react");
  const { Text } = jest.requireActual("react-native");
  return {
    BudgetDetailOverlays: React.forwardRef(function TestBudgetDetailOverlays(
      _props: unknown,
      ref: React.ForwardedRef<unknown>,
    ) {
      const [message, setMessage] = React.useState("");
      // One slot, as in the real overlays: a failure hides the pointing notice
      // until it is closed, without erasing it.
      const [hasToggleFailed, setToggleFailed] = React.useState(false);
      const [pointed, setPointed] = React.useState(
        null as { name: string; undo: () => void } | null,
      );
      React.useImperativeHandle(ref, () => ({
        editTransaction: (transaction: Transaction) =>
          setMessage(`edit:${transaction.id}`),
        showTransactionMenu: () => setMessage("transaction-menu"),
        showWithdrawal: () => setMessage("withdrawal"),
        showReconcile: () => setMessage("reconcile"),
        showForecast: (kind?: string) => setMessage(`forecast:${kind}`),
        showRealizedBalance: () => setMessage("realized"),
        showCatchUp: () => setMessage("catch-up"),
        showToggleFailure: () => setToggleFailed(true),
        showPointed: setPointed,
      }));
      return (
        <>
          <Text>{message}</Text>
          {hasToggleFailed ? (
            <Text onPress={() => setToggleFailed(false)}>toggle-failure</Text>
          ) : pointed !== null ? (
            <Text
              onPress={() => {
                setPointed(null);
                pointed.undo();
              }}
            >
              {`pointed:${pointed.name}`}
            </Text>
          ) : null}
        </>
      );
    }),
  };
});
jest.mock("./savings-withdrawal/withdrawal-gate", () => ({
  shouldOfferWithdrawal: (input: { available: number }) => input.available < 0,
}));

function line(overrides: Partial<BudgetLine> = {}): BudgetLine {
  return {
    id: "rent",
    budgetId: "budget-1",
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    name: "Loyer",
    amount: 1200,
    kind: "expense",
    recurrence: "fixed",
    isManuallyAdjusted: false,
    checkedAt: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-01T00:00:00.000Z",
    ...overrides,
  };
}

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "coffee",
    budgetId: "budget-1",
    budgetLineId: null,
    name: "Café",
    amount: 4,
    kind: "expense",
    transactionDate: "2026-08-05T00:00:00.000Z",
    checkedAt: null,
    createdAt: "2026-08-05T00:00:00.000Z",
    updatedAt: "2026-08-05T00:00:00.000Z",
    ...overrides,
  };
}

function readyDetails(): BudgetDetailsResponse["data"] {
  return {
    budget: {
      id: "budget-1",
      month: 8,
      year: 2026,
      description: "Août 2026",
      templateId: "template-1",
      rollover: 0,
      previousBudgetId: null,
      createdAt: "2026-08-01T00:00:00.000Z",
      updatedAt: "2026-08-01T00:00:00.000Z",
    },
    budgetLines: [
      line(),
      line({
        id: "salary",
        name: "Salaire",
        kind: "income",
        amount: 4000,
        checkedAt: "2026-08-02T00:00:00.000Z",
      }),
    ],
    transactions: [transaction()],
    history: null,
    separatedAccounts: [],
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams.id = "budget-1";
  delete mockParams.cover;
  delete mockParams.checked;
  Object.assign(mockDetails, {
    data: undefined,
    isPending: false,
    isError: false,
    isRefetching: false,
  });
  Object.assign(mockSettings, {
    data: { currency: "CHF", payDayOfMonth: null },
    isPending: false,
    isError: false,
  });
  mockPeriodsByYear.clear();
  mockBudgetList = null;
  mockReducedMotion = false;
});

afterEach(() => jest.useRealTimers());

it("distinguishes loading, retryable failure and a deleted budget", async () => {
  mockDetails.isPending = true;
  const view = await render(<BudgetDetailScreen />);
  expect(view.getByText("common.loading")).toBeTruthy();

  Object.assign(mockDetails, { isPending: false, isError: true });
  await view.rerender(<BudgetDetailScreen />);
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockDetailsRefetch).toHaveBeenCalledTimes(1);
  expect(mockSettingsRefetch).toHaveBeenCalledTimes(1);

  mockDetails.isError = false;
  await view.rerender(<BudgetDetailScreen />);
  expect(view.getByText("budgets.detail.missingTitle")).toBeTruthy();
  await fireEvent.press(view.getByText("common.back"));
  expect(router.back).toHaveBeenCalledTimes(1);
});

// With reduced motion, Android left a moved row drawn over its neighbour.
it.each([
  { isReduced: false, transition: "spring" },
  { isReduced: true, transition: undefined },
])(
  "animates a moved row unless motion is reduced (reduced: $isReduced)",
  async ({ isReduced, transition }) => {
    mockReducedMotion = isReduced;
    mockDetails.data = readyDetails();
    await render(<BudgetDetailScreen />);

    expect(mockRowTransition).toBe(transition);
  },
);

it("filters, searches and navigates between rendered budget months", async () => {
  mockDetails.data = readyDetails();
  mockPeriodsByYear.set(2026, [
    { id: "budget-1", month: 8, year: 2026 },
    { id: "budget-2", month: 9, year: 2026 },
  ]);
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("line:Loyer")).toBeTruthy();
  expect(view.queryByText("line:Salaire")).toBeNull();
  expect(view.getByText("activity:Café:unplanned")).toBeTruthy();

  await fireEvent.press(view.getByText("show-all"));
  expect(view.getByText("line:Salaire")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("budgets.detail.search"));
  await fireEvent.changeText(
    view.getByLabelText("budgets.detail.search"),
    "Salaire",
  );
  expect(view.getByText("line:Salaire")).toBeTruthy();
  expect(view.queryByText("line:Loyer")).toBeNull();
  await fireEvent.press(view.getByLabelText("close-search"));
  expect(view.getByText("line:Loyer")).toBeTruthy();

  await fireEvent.press(view.getByLabelText("menu-go-to-month"));
  await fireEvent.press(view.getByText("month:budget-2"));
  expect(router.replace).toHaveBeenCalledWith("/budget/budget-2");
  expect(mockUseBudgetPeriods).toHaveBeenCalledWith(2026);
});

it("counts the separated forecasts its filtered list shows", async () => {
  const details = readyDetails();
  details.separatedAccounts = [
    {
      accountId: "dupont",
      accountName: "Chantier Dupont",
      budgetLines: [line({ id: "tiler", name: "Carreleur", amount: 100 })],
      transactions: [
        transaction({ id: "tiles", budgetLineId: "tiler", amount: 150 }),
      ],
    },
  ];
  mockDetails.data = details;
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("rail:over=1")).toBeTruthy();
});

it("loads the previous-year neighbor when January opens directly", async () => {
  const details = readyDetails();
  details.budget.month = 1;
  details.budget.previousBudgetId = "budget-0";
  mockDetails.data = details;
  mockPeriodsByYear.set(2025, [{ id: "budget-0", month: 12, year: 2025 }]);
  mockPeriodsByYear.set(2026, [{ id: "budget-1", month: 1, year: 2026 }]);

  const view = await render(<BudgetDetailScreen />);

  await fireEvent.press(view.getByLabelText("menu-go-to-month"));
  expect(view.getByText("month:budget-0")).toBeTruthy();
  expect(view.getByText("month:budget-1")).toBeTruthy();
  expect(mockUseBudgetPeriods).toHaveBeenCalledWith(2025);
});

it("opens the savings sheet when the home asks to cover the month", async () => {
  mockParams.cover = "1";
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  await waitFor(() => expect(view.getByText("withdrawal")).toBeTruthy());
});

it("opens on « Dépassées » when the home sends there", async () => {
  mockParams.checked = "over";
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("filters:all:over")).toBeTruthy();
});

it("opens no sheet on its own without the cover parameter", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  expect(view.queryByText("withdrawal")).toBeNull();
});

it("uses overlay handles for editing, metrics and rejected pointing", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  await fireEvent.press(view.getByText("activity:Café:unplanned"));
  expect(view.getByText("edit:coffee")).toBeTruthy();
  await fireEvent.press(view.getByText("open-metrics"));
  expect(view.getByText("realized")).toBeTruthy();

  mockToggle.mutateAsync.mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(view.getByText("toggle:rent"));
  await waitFor(() => expect(view.getByText("toggle-failure")).toBeTruthy());
});

it("drops a pointing's undo once a later tap supersedes it", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);
  const pending: (() => void)[] = [];
  mockToggle.mutateAsync.mockImplementation(
    () =>
      new Promise<undefined>((resolve) =>
        pending.push(() => resolve(undefined)),
      ),
  );

  await fireEvent.press(view.getByText("toggle:rent"));
  await fireEvent.press(view.getByText("toggle:rent"));
  await act(async () => pending[0]?.());

  expect(view.queryByText(/^pointed:/)).toBeNull();
  await act(async () => pending[1]?.());
  mockToggle.mutateAsync.mockImplementation(async () => undefined);
  expect(view.getByText("pointed:Loyer")).toBeTruthy();
});

it("offers a failed undo again behind its error", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  await fireEvent.press(view.getByText("toggle:rent"));
  mockToggle.mutateAsync.mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(await view.findByText("pointed:Loyer"));

  await fireEvent.press(await view.findByText("toggle-failure"));
  await fireEvent.press(view.getByText("pointed:Loyer"));
  await waitFor(() => expect(mockToggle.mutateAsync).toHaveBeenCalledTimes(3));
  expect(view.queryByText("pointed:Loyer")).toBeNull();
});

it("restores cached detail when the optimistic point request is rejected", async () => {
  const { useToggleCheck } = jest.requireActual(
    "@/features/budgets/toggle-check-mutation",
  ) as typeof import("@/features/budgets/toggle-check-mutation");
  const client = new QueryClient({
    defaultOptions: {
      mutations: { retry: false, gcTime: Infinity },
      queries: { retry: false, gcTime: Infinity },
    },
  });
  const key = ["budgets", "detail", "budget-1"];
  const original = readyDetails();
  client.setQueryData(key, original);
  mockToggleRequest.mockRejectedValueOnce(new Error("offline"));
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const hook = await renderHook(() => useToggleCheck("budget-1"), { wrapper });

  await act(() =>
    hook.result.current.mutate({ source: "budgetLine", sourceId: "rent" }),
  );
  await waitFor(() => {
    const restored = client.getQueryData<BudgetDetailsResponse["data"]>(key);
    expect(restored?.budgetLines[0]?.checkedAt).toBeNull();
  });
  expect(client.getQueryData(key)).toEqual(original);
  await hook.unmount();
  client.clear();
});

// Today is 2026-10-26. With no payday, October is the month being lived in.
// With a payday on the 25th the quinzaine rule names the period after the month
// it ends in, so November is live and December is the first plan.
it.each([
  { payDay: null, month: 8, canDelete: false, canCompare: false },
  { payDay: null, month: 10, canDelete: false, canCompare: true },
  { payDay: null, month: 11, canDelete: true, canCompare: false },
  { payDay: 25, month: 10, canDelete: false, canCompare: false },
  { payDay: 25, month: 11, canDelete: false, canCompare: true },
  { payDay: 25, month: 12, canDelete: true, canCompare: false },
])(
  "month $month with payday $payDay offers delete: $canDelete, compare: $canCompare",
  async ({ payDay, month, canDelete, canCompare }) => {
    jest.useFakeTimers({ now: new Date(2026, 9, 26, 12), advanceTimers: true });
    const details = readyDetails();
    details.budget.month = month;
    mockDetails.data = details;
    Object.assign(mockSettings, {
      data: { currency: "CHF", payDayOfMonth: payDay },
    });

    const view = await render(<BudgetDetailScreen />);

    expect(
      view.getByText(`menu:kind=all:compare=${canCompare}:delete=${canDelete}`),
    ).toBeTruthy();
  },
);

it("routes the month's menu to its sheets and overlays", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("delete-month:budget-1:false")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("menu-delete"));
  expect(view.getByText("delete-month:budget-1:true")).toBeTruthy();

  await fireEvent.press(view.getByLabelText("menu-compare"));
  expect(view.getByText("reconcile")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("menu-tracking"));
  expect(view.getByText("realized")).toBeTruthy();
});

it("shows only the nature the menu chose", async () => {
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);
  await fireEvent.press(view.getByText("show-all"));
  expect(view.getByText("line:Loyer")).toBeTruthy();

  await fireEvent.press(view.getByLabelText("menu-income-only"));

  expect(view.getByText(/^menu:kind=income/)).toBeTruthy();
  expect(view.getByText("line:Salaire")).toBeTruthy();
  expect(view.queryByText("line:Loyer")).toBeNull();
  expect(view.queryByText("activity:Café:unplanned")).toBeNull();
});

it("reads a month that has not started as a projection, with no state rail", async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 26, 12), advanceTimers: true });
  const details = readyDetails();
  details.budget.month = 12;
  mockDetails.data = details;

  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText(/upcoming=true$/)).toBeTruthy();
  expect(view.queryByText(/^rail:/)).toBeNull();
  // Nothing to point yet: the list shows everything, not only what is unpointed.
  expect(view.getByText("line:Salaire")).toBeTruthy();
  expect(view.getByText("budgets.detail.upcomingFooter")).toBeTruthy();
  // No « Ajouter » under a plan: the speed dial is the way to write into it.
  expect(view.queryByText(/^add:/)).toBeNull();
});

it("offers to catch up from the over filter, and says when nothing is over", async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 26, 12), advanceTimers: true });
  const details = readyDetails();
  details.budget.month = 10;
  mockDetails.data = details;
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText(/upcoming=false$/)).toBeTruthy();
  expect(view.getByText(/^rail:over=/)).toBeTruthy();
  await fireEvent.press(view.getByText("show-over"));
  expect(view.getByText("budgets.detail.noOver")).toBeTruthy();
  expect(view.queryByText("budgets.catchUp.fromMonth")).toBeNull();

  mockDetails.data = {
    ...details,
    transactions: [
      transaction({ id: "big", budgetLineId: "rent", amount: 1500 }),
    ],
  };
  await view.rerender(<BudgetDetailScreen />);
  await fireEvent.press(view.getByText("budgets.catchUp.fromMonth"));
  expect(view.getByText("catch-up")).toBeTruthy();
});

it("does not offer to catch up an overrun that only a separated account has", async () => {
  jest.useFakeTimers({ now: new Date(2026, 9, 26, 12), advanceTimers: true });
  const details = readyDetails();
  details.budget.month = 10;
  details.separatedAccounts = [
    {
      accountId: "dupont",
      accountName: "Chantier Dupont",
      budgetLines: [line({ id: "tiler", name: "Carreleur", amount: 3000 })],
      transactions: [
        transaction({ id: "tiles", budgetLineId: "tiler", amount: 3500 }),
      ],
    },
  ];
  mockDetails.data = details;
  const view = await render(<BudgetDetailScreen />);

  await fireEvent.press(view.getByText("show-over"));
  expect(view.getByText("line:Carreleur")).toBeTruthy();
  expect(view.queryByText("budgets.detail.noOver")).toBeNull();
  expect(view.queryByText("budgets.catchUp.fromMonth")).toBeNull();
});

it("never says everything is pointed while a separated forecast is still listed", async () => {
  const details = readyDetails();
  details.budgetLines = details.budgetLines.map((l) => ({
    ...l,
    checkedAt: "2026-08-02T00:00:00.000Z",
  }));
  details.transactions = [];
  details.separatedAccounts = [
    {
      accountId: "dupont",
      accountName: "Chantier Dupont",
      budgetLines: [line({ id: "tiler", name: "Carreleur", amount: 100 })],
      transactions: [],
    },
  ];
  mockDetails.data = details;
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("line:Carreleur")).toBeTruthy();
  expect(view.queryByText("budgets.detail.allChecked")).toBeNull();
});

it("dates a month of another year by its period, and leaves this year's unsaid", async () => {
  jest.useFakeTimers({ now: new Date(2026, 7, 20, 12), advanceTimers: true });
  mockDetails.data = readyDetails();
  const view = await render(<BudgetDetailScreen />);
  expect(view.getByText(/^caption:/)).not.toHaveTextContent(/2026/);

  const older = readyDetails();
  older.budget.year = 2025;
  mockDetails.data = older;
  await view.rerender(<BudgetDetailScreen />);
  expect(view.getByText(/^caption:/)).toHaveTextContent(/2025$/);

  // Paid on the 5th, December 2025 runs to the 4th of January 2026.
  const december = readyDetails();
  Object.assign(december.budget, { month: 12, year: 2025 });
  mockDetails.data = december;
  Object.assign(mockSettings, { data: { currency: "CHF", payDayOfMonth: 5 } });
  await view.rerender(<BudgetDetailScreen />);
  expect(view.getByText(/^caption:/)).toHaveTextContent(/2026$/);
});

it("never calls a free saving « Imprévu »", async () => {
  const details = readyDetails();
  details.transactions = [
    transaction({ id: "put-aside", name: "Livret", kind: "saving" }),
  ];
  mockDetails.data = details;
  const view = await render(<BudgetDetailScreen />);

  expect(view.getByText("activity:Livret")).toBeTruthy();
});

// Today is 2026-08-20: August is the month being lived in.
describe("the month's sections", () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 7, 20, 12), advanceTimers: true });
  });

  function monthWith(rollover: number) {
    const details = readyDetails();
    details.budget.rollover = rollover;
    details.budget.previousBudgetId = rollover === 0 ? null : "budget-0";
    mockDetails.data = details;
    mockBudgetList = [
      { id: "budget-1", month: 8, year: 2026 },
      { id: "budget-0", month: 7, year: 2026 },
    ];
    return details;
  }

  it("heads each nature with its total, free movements inside it, in the board's order", async () => {
    monthWith(0);
    const view = await render(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("show-all"));

    // 4000 income, 1200 + 4 expenses: the totals come from the month's metrics.
    expect(view.getByText("budgets.detail.filters.income|4’000")).toBeTruthy();
    expect(view.getByText("budgets.detail.filters.expense|1’204")).toBeTruthy();
    expect(view.getByText("activity:Café:unplanned")).toBeTruthy();
    const texts = view
      .getAllByText(/^(budgets\.detail\.filters\.|line:|activity:)/)
      .map((node) => String(node.props.children));
    expect(texts.indexOf("line:Loyer")).toBeLessThan(
      texts.indexOf("activity:Café:unplanned"),
    );
  });

  it("closes each section of the month being lived with « Ajouter », which opens its nature", async () => {
    monthWith(0);
    const view = await render(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("show-all"));

    // Revenus first, then Dépenses, each with its own « Ajouter ».
    const adds = view.getAllByText("add:budgets.detail.add.toSection");
    expect(adds).toHaveLength(2);
    await fireEvent.press(adds[1]!);
    expect(view.getByText("forecast:expense")).toBeTruthy();
    await fireEvent.press(adds[0]!);
    expect(view.getByText("forecast:income")).toBeTruthy();
  });

  it("keeps « Ajouter » off a month that is not the one being lived", async () => {
    jest.useFakeTimers({ now: new Date(2026, 8, 20, 12), advanceTimers: true });
    monthWith(0);
    const view = await render(<BudgetDetailScreen />);

    expect(view.queryByText(/^add:/)).toBeNull();
  });

  it("lists the carry-over in Revenus and opens the month it came from", async () => {
    monthWith(340);
    const view = await render(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("show-all"));

    const row = view.getByText(
      "rollover:budgets.detail.rollover.title|budgets.detail.rollover.subtitle|+340",
    );
    await fireEvent.press(row);

    expect(router.push).toHaveBeenCalledWith("/budget/budget-0");
  });

  it.each([
    ["the skipped months before", 8, { month: 5, year: 2026 }],
    [
      "December, whose last budget is a year back",
      12,
      { month: 11, year: 2025 },
    ],
  ])(
    "names the budget the carry-over comes from, past %s, before the months are read",
    async (_case, month, source) => {
      const details = monthWith(340);
      details.budget.month = month;
      mockBudgetList = [
        { id: "budget-1", month, year: 2026 },
        { id: "budget-0", ...source },
      ];
      await render(<BudgetDetailScreen />);

      expect(mockTranslate).toHaveBeenCalledWith(
        "budgets.detail.rollover.title",
        { month: `${source.year}-${source.month}` },
      );
      expect(mockTranslate).not.toHaveBeenCalledWith(
        "home.recap.reportUnknown",
      );
    },
  );

  it("names an old month's source before the list has come down to it", async () => {
    monthWith(340);
    mockPeriodsByYear.set(2026, [
      { id: "budget-0", month: 7, year: 2026 },
      { id: "budget-1", month: 8, year: 2026 },
    ]);
    mockBudgetList = [{ id: "recent", month: 12, year: 2029 }];
    await render(<BudgetDetailScreen />);

    expect(mockTranslate).toHaveBeenCalledWith(
      "budgets.detail.rollover.title",
      { month: "2026-7" },
    );
  });

  it("names no month while the budget it comes from is not known", async () => {
    monthWith(340);
    mockBudgetList = null;
    const view = await render(<BudgetDetailScreen />);

    expect(
      view.getByText("rollover:home.recap.reportUnknown|undefined|+340"),
    ).toBeTruthy();
  });

  it("has no carry-over row at zero, or while searching", async () => {
    monthWith(0);
    const view = await render(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("show-all"));
    expect(view.queryByText(/^rollover:/)).toBeNull();

    monthWith(340);
    await view.rerender(<BudgetDetailScreen />);
    expect(view.getByText(/^rollover:/)).toBeTruthy();
    await fireEvent.press(view.getByLabelText("budgets.detail.search"));
    await fireEvent.changeText(
      view.getByLabelText("budgets.detail.search"),
      "Loyer",
    );
    expect(view.queryByText(/^rollover:/)).toBeNull();
  });

  it("says everything is pointed under a carry-over, which keeps the list from being empty", async () => {
    const details = monthWith(340);
    details.budgetLines = details.budgetLines.map((l) => ({
      ...l,
      checkedAt: "2026-08-02T00:00:00.000Z",
    }));
    details.transactions = [];
    const view = await render(<BudgetDetailScreen />);

    expect(view.getByText(/^rollover:/)).toBeTruthy();
    expect(view.getByText("budgets.detail.allChecked")).toBeTruthy();

    await fireEvent.press(view.getByText("show-all"));
    expect(view.queryByText("budgets.detail.allChecked")).toBeNull();
  });

  it("shows no carry-over row for a leftover of a fraction of a cent", async () => {
    monthWith(0.004);
    const view = await render(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("show-all"));

    expect(view.queryByText(/^rollover:/)).toBeNull();
  });

  it("hands the hero what went past the plan, and offers to cover a short month", async () => {
    const details = monthWith(0);
    details.transactions = [
      transaction({ id: "big", budgetLineId: "rent", amount: 1500 }),
    ];
    const view = await render(<BudgetDetailScreen />);

    // 1500 spent on a 1200 envelope: 300 over, and the month is 1500 out of 4000.
    expect(view.getByText(/overrun=300:/)).toBeTruthy();
    expect(view.queryByText("cover")).toBeNull();

    details.budgetLines = details.budgetLines.map((l) =>
      l.id === "salary" ? { ...l, amount: 1000 } : l,
    );
    await view.rerender(<BudgetDetailScreen />);
    await fireEvent.press(view.getByText("cover"));
    expect(view.getByText("withdrawal")).toBeTruthy();
  });
});
