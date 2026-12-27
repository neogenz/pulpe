import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";

import HomeScreen from "@/app/(main)/(tabs)/(home)/home";
import {
  keepReconcileDraft,
  pendingReconcileResume,
} from "@/features/current-month/reconcile-draft";

const mockWithdrawal = { isOffered: false };
const mockRefresh = jest.fn(async () => undefined);
const mockCurrentMonth = { status: "loading" } as Record<string, unknown>;
// Counted by the mocked sheet itself, so a remount cannot pass for the same
// instance.
const mockSheetLifecycle = { mounts: 0, unmounts: 0 };
const mockBudgets = { data: [] as unknown[] };
const mockDeepLink = { isAddExpenseRequested: false };
const mockToggle = { mutateAsync: jest.fn(), isPending: false };
const mockReminders = {
  isVisible: false,
  offer: jest.fn(),
  dismiss: jest.fn(),
  enable: jest.fn(),
};

const mockRefetchStaleList = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => effect(),
  useIsFocused: () => true,
  useNavigationContainerRef: jest.fn(),
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("react-native-paper", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  const Action = ({
    label,
    onPress,
    testID,
  }: {
    label?: string;
    onPress?: () => void;
    testID?: string;
  }) => (
    <Pressable onPress={onPress} testID={testID} accessibilityLabel={label}>
      <Text>{label}</Text>
    </Pressable>
  );
  return {
    ActivityIndicator: ({
      accessibilityLabel,
    }: {
      accessibilityLabel: string;
    }) => <Text>{accessibilityLabel}</Text>,
    Button: ({
      children,
      onPress,
    }: {
      children: React.ReactNode;
      onPress?: () => void;
    }) => (
      <Pressable onPress={onPress}>
        <Text>{children}</Text>
      </Pressable>
    ),
    FAB: ({
      onPress,
      accessibilityLabel,
      testID,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
      testID: string;
    }) => (
      <Action onPress={onPress} label={accessibilityLabel} testID={testID} />
    ),
    IconButton: ({
      onPress,
      accessibilityLabel,
      testID,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
      testID: string;
    }) => (
      <Action onPress={onPress} label={accessibilityLabel} testID={testID} />
    ),
    Divider: () => null,
    List: {
      Item: ({ title }: { title: string }) => <Text>{title}</Text>,
      Subheader: Text,
    },
    Text,
    useTheme: () => ({
      colors: { background: "white", onSurfaceVariant: "gray" },
    }),
    SegmentedButtons: () => null,
  };
});
jest.mock("@/core/ui/action-button", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    ActionButton: ({
      children,
      onPress,
      testID,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      testID?: string;
    }) => (
      <Pressable onPress={onPress} testID={testID}>
        <Text>{children}</Text>
      </Pressable>
    ),
  };
});
jest.mock("@/core/ui/theme", () => ({
  SPACING: { md: 16, lg: 24 },
  RADIUS: { full: 999 },
  FAB_CLEARANCE: 96,
}));
jest.mock("@/core/ui/nav-title", () => {
  const { Text, View } = jest.requireActual("react-native");
  return {
    NavTitle: ({
      title,
      children,
    }: {
      title: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock("@/core/ui/bar-actions", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    AmountsToggleAction: ({ testID = "home-amounts-toggle" }) => (
      <Pressable testID={testID} />
    ),
    AccountAction: ({
      onPress,
      testID = "home-account",
    }: {
      onPress: () => void;
      testID?: string;
    }) => <Pressable onPress={onPress} testID={testID} />,
  };
});
jest.mock(
  "@/features/budget-details/savings-withdrawal/withdrawal-gate",
  () => ({ shouldOfferWithdrawal: () => mockWithdrawal.isOffered }),
);
let mockLocale = "fr";
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: mockLocale, t: (key: string) => key }),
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
jest.mock("@/core/linking/deep-links", () => ({
  consumeAddExpenseRequest: jest.fn(),
  useDeepLinkStore: (selector: (state: typeof mockDeepLink) => unknown) =>
    selector(mockDeepLink),
}));
jest.mock("@/core/notifications/use-reminder-priming", () => ({
  useReminderPriming: () => mockReminders,
}));
jest.mock("@/core/notifications/use-weekly-recap-sync", () => ({
  useWeeklyRecapSync: jest.fn(),
}));
jest.mock("@/features/feedback/use-automatic-feedback-prompt", () => ({
  useAutomaticFeedbackPrompt: () => ({
    promptNumber: null,
    dismiss: jest.fn(),
  }),
}));
jest.mock("@/features/feedback/components/feedback-sheet", () => ({
  FeedbackSheet: () => null,
}));
jest.mock("@/core/tips/tips-store", () => ({ dismissTip: jest.fn() }));
jest.mock("@/core/tips/tooltip", () => ({ Tooltip: () => null }));
jest.mock("@/features/current-month/current-month-queries", () => ({
  useCurrentMonth: () => mockCurrentMonth,
  currentBudgetPeriod: () => ({ month: 8, year: 2026 }),
}));
jest.mock("@/features/current-month/use-movement-editor", () => ({
  useMovementEditor: () => ({ edit: jest.fn(), isOpen: false, element: null }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => mockBudgets,
  refetchStaleBudgetList: () => mockRefetchStaleList(),
}));
jest.mock("@/features/budgets/toggle-check-mutation", () => ({
  useToggleCheck: () => mockToggle,
  usePendingCheck: () => () => false,
}));
const mockHeroInput = jest.fn();
jest.mock("@/features/current-month/home-hero-presentation", () => ({
  heroPresentation: (input: unknown) => {
    mockHeroInput(input);
    return { absorbsEnvelopeOverrun: false };
  },
}));
jest.mock("@/features/current-month/components/home-hero-card", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    HomeHeroCard: ({
      onPressCalculation,
      onCover,
    }: {
      onPressCalculation: () => void;
      onCover?: () => void;
    }) => (
      <>
        <Pressable onPress={onPressCalculation}>
          <Text>open-calculation</Text>
        </Pressable>
        {onCover !== undefined && (
          <Pressable onPress={onCover}>
            <Text>cover-month</Text>
          </Pressable>
        )}
      </>
    ),
  };
});
jest.mock("@/features/current-month/components/home-hero-skeleton", () => {
  const { View } = jest.requireActual("react-native");
  return {
    HomeHeroSkeleton: () => (
      <View testID="home-hero-skeleton" accessibilityLabel="common.loading" />
    ),
  };
});
jest.mock("@/features/current-month/components/savings-done-card", () => ({
  SavingsDoneCard: () => null,
}));
jest.mock(
  "@/features/current-month/components/recent-movements-section",
  () => {
    const { Text } = jest.requireActual("react-native");
    return { RecentMovementsSection: () => <Text>latest-movements</Text> };
  },
);
jest.mock("@/features/current-month/components/home-start-card", () => {
  const { Text } = jest.requireActual("react-native");
  return { HomeStartCard: () => <Text>start-card</Text> };
});
jest.mock("@/features/current-month/components/home-no-budget-view", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    HomeNoBudgetView: ({ monthName }: { monthName: string }) => (
      <Text>{`no-budget:${monthName}`}</Text>
    ),
  };
});
jest.mock("@/features/current-month/components/calculation-sheet", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    CalculationSheet: ({
      isVisible,
      onReconcile,
    }: {
      isVisible: boolean;
      onReconcile?: () => void;
    }) =>
      isVisible && onReconcile ? (
        <Pressable onPress={onReconcile}>
          <Text>reconcile-from-calculation</Text>
        </Pressable>
      ) : null,
  };
});
jest.mock(
  "@/features/current-month/components/reconcile-accounts-sheet",
  () => {
    const { useEffect } = jest.requireActual("react");
    const { Pressable, Text, View } = jest.requireActual("react-native");
    return {
      ReconcileAccountsSheet: function ReconcileAccountsSheet({
        isVisible,
        budgetId,
        month,
        onDismiss,
        onRecorded,
        onRecordFailed,
      }: {
        isVisible: boolean;
        budgetId: string;
        month: { available: number } | null;
        onDismiss: () => void;
        onRecorded: () => void;
        onRecordFailed?: () => void;
      }) {
        useEffect(() => {
          mockSheetLifecycle.mounts += 1;
          return () => {
            mockSheetLifecycle.unmounts += 1;
          };
        }, []);
        return isVisible ? (
          <View>
            <Text>{`reconcile-sheet:${budgetId}:${month?.available ?? "none"}`}</Text>
            <Pressable onPress={onDismiss}>
              <Text>close-reconcile</Text>
            </Pressable>
            {/* What the real sheet does when a write it still held fails
                after the month went away: close, then say so. */}
            <Pressable
              onPress={() => {
                onDismiss();
                onRecordFailed?.();
              }}
            >
              <Text>fail-adjustment</Text>
            </Pressable>
            <Pressable onPress={onRecorded}>
              <Text>record-adjustment</Text>
            </Pressable>
          </View>
        ) : null;
      },
    };
  },
);
jest.mock(
  "@/features/current-month/components/notification-prime-sheet",
  () => ({ NotificationPrimeSheet: () => null }),
);
jest.mock("@/features/current-month/components/month-recap-sheet", () => ({
  MonthRecapSheet: () => null,
}));
jest.mock("@/features/current-month/components/home-todo-card", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    HomeTodoCard: ({
      items,
      onPointItem,
      onCatchUp,
    }: {
      items: { id: string }[];
      onPointItem: (item: { id: string; name: string }) => void;
      onCatchUp: () => void;
    }) => (
      <>
        <Pressable
          onPress={() => onPointItem(items[0] as { id: string; name: string })}
        >
          <Text>{`point:${items[0].id}`}</Text>
        </Pressable>
        <Pressable onPress={onCatchUp}>
          <Text>catch-up-drifts</Text>
        </Pressable>
      </>
    ),
  };
});
jest.mock("@/features/transactions/components/transaction-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    TransactionSheet: ({
      isVisible,
      onSaved,
      onDismiss,
    }: {
      isVisible: boolean;
      onSaved: () => void;
      onDismiss: () => void;
    }) =>
      isVisible ? (
        <View>
          <Text>add-sheet</Text>
          <Pressable onPress={onSaved}>
            <Text>save-entry</Text>
          </Pressable>
          <Pressable onPress={onDismiss}>
            <Text>close-entry</Text>
          </Pressable>
        </View>
      ) : null,
  };
});
jest.mock("@/core/ui/notice", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    Notice: ({
      visible,
      children,
      action,
    }: {
      visible: boolean;
      children: React.ReactNode;
      action?: { label: string; onPress: () => void };
    }) =>
      visible ? (
        <View>
          <Text>{children}</Text>
          {action && (
            <Pressable onPress={action.onPress}>
              <Text>{action.label}</Text>
            </Pressable>
          )}
        </View>
      ) : null,
  };
});

function readyMonth() {
  return {
    status: "ready",
    budgetId: "budget-1",
    details: {
      budget: { id: "budget-1", month: 8, year: 2026 },
      transactions: [],
    },
    currency: "CHF",
    payDayOfMonth: null,
    refresh: mockRefresh,
    viewModel: {
      periodProgress: { day: 3, totalDays: 30 },
      uncheckedMovementCount: 1,
      metrics: { remaining: 100, endingBalance: 100 },
      plannedRemaining: 150,
      trajectory: [],
      driftLines: [],
      savings: { isComplete: false, totalRealized: 0 },
      uncheckedCount: 1,
      separatedToPoint: [],
      uncheckedItems: [{ id: "item-1", name: "Courses", type: "transaction" }],
      realized: {},
    },
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = "fr";
  Object.assign(mockCurrentMonth, { status: "loading" });
  // A month already lived: the start card is asked for by its own test.
  mockBudgets.data = [{ id: "budget-0", month: 7, year: 2026 }];
  mockWithdrawal.isOffered = false;
  mockDeepLink.isAddExpenseRequested = false;
  Object.assign(mockReminders, { isVisible: false });
  Object.assign(mockSheetLifecycle, { mounts: 0, unmounts: 0 });
});

it("renders loading, retryable failure and the no-budget view", async () => {
  const loading = await render(<HomeScreen />);
  expect(loading.getByTestId("home-hero-skeleton")).toBeTruthy();
  // The Bilan reads the budget list: a stale one is asked again on focus.
  expect(mockRefetchStaleList).toHaveBeenCalled();
  expect(loading.getByLabelText("common.loading")).toBeTruthy();
  // The mocked spinner prints its label as text; the skeleton only labels it.
  expect(loading.queryByText("common.loading")).toBeNull();

  Object.assign(mockCurrentMonth, { status: "failed", refresh: mockRefresh });
  await loading.rerender(<HomeScreen />);
  expect(loading.getByText("home.states.loadErrorTitle")).toBeTruthy();
  await fireEvent.press(loading.getByText("common.retry"));
  expect(mockRefresh).toHaveBeenCalledTimes(1);

  Object.assign(mockCurrentMonth, { status: "empty", viewModel: null });
  await loading.rerender(<HomeScreen />);
  expect(loading.getByText("no-budget:août")).toBeTruthy();

  mockLocale = "it";
  await loading.rerender(<HomeScreen />);
  expect(loading.getByText("no-budget:agosto")).toBeTruthy();
});

it("swaps « À faire » for the start card on a first, untouched month", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  // August is the current month; September was prepared ahead.
  const august = { id: "budget-1", month: 8, year: 2026 };
  mockBudgets.data = [august, { id: "budget-2", month: 9, year: 2026 }];
  const first = await render(<HomeScreen />);
  expect(first.getByText("start-card")).toBeTruthy();
  expect(first.queryByText("point:item-1")).toBeNull();

  mockBudgets.data = [{ id: "budget-0", month: 7, year: 2026 }, august];
  await first.rerender(<HomeScreen />);
  expect(first.getByText("point:item-1")).toBeTruthy();
});

it("ends the start card with a first movement on a separate account", async () => {
  const august = { id: "budget-1", month: 8, year: 2026 };
  mockBudgets.data = [august];
  const ready = readyMonth();
  const onSeparateAccount = (transactions: object[]) => ({
    ...ready,
    details: {
      ...ready.details,
      separatedAccounts: [{ budgetLines: [{}], transactions }],
    },
  });
  Object.assign(mockCurrentMonth, onSeparateAccount([]));
  const view = await render(<HomeScreen />);
  expect(view.getByText("start-card")).toBeTruthy();

  Object.assign(mockCurrentMonth, onSeparateAccount([{ id: "tx" }]));
  await view.rerender(<HomeScreen />);
  expect(view.queryByText("start-card")).toBeNull();
});

it("shows « Derniers mouvements » only once the month has one", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  const view = await render(<HomeScreen />);
  expect(view.queryByText("latest-movements")).toBeNull();

  const month = readyMonth();
  Object.assign(mockCurrentMonth, {
    ...month,
    details: {
      ...month.details,
      transactions: [{ id: "t1", transactionDate: "2026-08-02T10:00:00.000Z" }],
    },
  });
  await view.rerender(<HomeScreen />);
  expect(view.getByText("latest-movements")).toBeTruthy();
});

/**
 * The account was only ever reachable from the home's header, which the empty
 * and failed states used to drop — leaving no way to sign out or to fix the
 * pay day that emptied the month in the first place.
 */
it.each(["loading", "failed", "empty"])(
  "keeps the way to the account in the %s state",
  async (status) => {
    Object.assign(mockCurrentMonth, {
      status,
      viewModel: null,
      refresh: mockRefresh,
    });
    const view = await render(<HomeScreen />);

    await fireEvent.press(view.getByTestId("home-account"));

    expect(router.push).toHaveBeenCalledWith("/settings");
  },
);

it("opens the month on what is over from « prévisions dépassées »", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  const view = await render(<HomeScreen />);

  await fireEvent.press(view.getByText("catch-up-drifts"));

  expect(router.push).toHaveBeenCalledWith("/budget/budget-1?checked=over");
});

it("offers no cover button while the month holds", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  const view = await render(<HomeScreen />);

  expect(view.queryByText("cover-month")).toBeNull();
});

it("offers to cover a short month and opens it with the savings sheet", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  mockWithdrawal.isOffered = true;
  const view = await render(<HomeScreen />);

  await fireEvent.press(view.getByText("cover-month"));

  expect(router.push).toHaveBeenCalledWith("/budget/budget-1?cover=1");
});

it("opens addition from its action and a pending deep link", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  const view = await render(<HomeScreen />);
  await fireEvent.press(view.getByTestId("home-add-entry"));
  expect(view.getByText("add-sheet")).toBeTruthy();
  await fireEvent.press(view.getByText("save-entry"));
  expect(view.getByText("home.movements.added")).toBeTruthy();

  mockDeepLink.isAddExpenseRequested = true;
  await view.rerender(<HomeScreen />);
  expect(view.getByText("add-sheet")).toBeTruthy();
});

it("reads the plan alone when the month has no trajectory, like iOS", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  await render(<HomeScreen />);

  // 150 planned, 100 left after the movements: the gap must not read zero.
  expect(mockHeroInput).toHaveBeenLastCalledWith(
    expect.objectContaining({ fallbackPlannedBalance: 150 }),
  );
});

it("hands « Le calcul » over to the reconciliation of the loaded budget", async () => {
  Object.assign(mockCurrentMonth, readyMonth(), {
    details: {
      budget: { id: "budget-1", month: 8, year: 2026, rollover: -120 },
      transactions: [],
    },
  });
  const view = await render(<HomeScreen />);

  await fireEvent.press(view.getByText("open-calculation"));
  await fireEvent.press(view.getByText("reconcile-from-calculation"));

  expect(view.queryByText("reconcile-from-calculation")).toBeNull();
  expect(view.getByText("reconcile-sheet:budget-1:100")).toBeTruthy();
  expect(view.queryByTestId("home-add-entry")).toBeNull();

  await fireEvent.press(view.getByText("record-adjustment"));

  expect(view.queryByText("reconcile-sheet:budget-1:100")).toBeNull();
  expect(view.getByText("home.reconcile.recorded")).toBeTruthy();
});

it("reopens the reconciliation a lock took away, on its own month only", async () => {
  const loaded = {
    details: {
      budget: { id: "budget-1", month: 8, year: 2026, rollover: -120 },
      transactions: [],
    },
  };
  const draft = {
    rows: [],
    chosenIds: [],
    unchosenIds: [],
    hasCompleted: false,
  };
  Object.assign(mockCurrentMonth, readyMonth(), loaded);
  keepReconcileDraft({ budgetId: "budget-1", ...draft });
  const view = await render(<HomeScreen />);
  expect(view.getByText("reconcile-sheet:budget-1:100")).toBeTruthy();
  await view.unmount();
  keepReconcileDraft(null);

  keepReconcileDraft({ budgetId: "budget-0", ...draft });
  const other = await render(<HomeScreen />);
  expect(other.queryByText(/reconcile-sheet:budget/)).toBeNull();
  expect(pendingReconcileResume()).toBeNull();
});

it("offers the reconciliation only once the loaded budget's own details are in", async () => {
  Object.assign(mockCurrentMonth, readyMonth(), { details: null });
  const view = await render(<HomeScreen />);
  await fireEvent.press(view.getByText("open-calculation"));
  expect(view.queryByText("reconcile-from-calculation")).toBeNull();

  Object.assign(mockCurrentMonth, {
    details: { budget: { id: "budget-0", month: 7, year: 2026 } },
  });
  await view.rerender(<HomeScreen />);
  expect(view.queryByText("reconcile-from-calculation")).toBeNull();
  expect(view.queryByText(/reconcile-sheet/)).toBeNull();
});

it("locks each opening to the budget loaded when it opened", async () => {
  const month = (id: string, rollover: number) => ({
    budgetId: id,
    details: { budget: { id, month: 8, year: 2026, rollover } },
  });
  Object.assign(mockCurrentMonth, readyMonth(), month("budget-1", -120));
  const view = await render(<HomeScreen />);
  await fireEvent.press(view.getByText("open-calculation"));
  await fireEvent.press(view.getByText("reconcile-from-calculation"));
  expect(view.getByText("reconcile-sheet:budget-1:100")).toBeTruthy();

  // The screen loads another budget under the open sheet: its identity and
  // its figures stay out of the flow aimed at the first one.
  Object.assign(mockCurrentMonth, month("budget-2", 300));
  await view.rerender(<HomeScreen />);
  expect(view.getByText("reconcile-sheet:budget-1:none")).toBeTruthy();
  expect(view.queryByText(/budget-2/)).toBeNull();

  // The next opening takes the budget loaded at that moment.
  await fireEvent.press(view.getByText("close-reconcile"));
  await fireEvent.press(view.getByText("open-calculation"));
  await fireEvent.press(view.getByText("reconcile-from-calculation"));
  expect(view.getByText("reconcile-sheet:budget-2:100")).toBeTruthy();
});

it("says so on the screen when a write refused after the budget changed closes the sheet", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  const view = await render(<HomeScreen />);
  await fireEvent.press(view.getByText("open-calculation"));
  await fireEvent.press(view.getByText("reconcile-from-calculation"));
  Object.assign(mockCurrentMonth, {
    budgetId: "budget-2",
    details: { budget: { id: "budget-2", month: 9, year: 2026 } },
  });
  await view.rerender(<HomeScreen />);

  await fireEvent.press(view.getByText("fail-adjustment"));

  expect(view.queryByText(/reconcile-sheet/)).toBeNull();
  expect(view.getByText("budgets.mutations.activity.error")).toBeTruthy();
  expect(view.queryByText("home.reconcile.recorded")).toBeNull();
});

it.each([
  ["loading", { status: "loading", budgetId: "budget-2", details: null }],
  [
    "empty",
    { status: "empty", budgetId: null, details: null, viewModel: null },
  ],
  ["failed", { status: "failed" }],
])(
  "keeps the open reconciliation mounted on its budget while the screen turns %s",
  async (_status, next) => {
    Object.assign(mockCurrentMonth, readyMonth());
    const view = await render(<HomeScreen />);
    await fireEvent.press(view.getByText("open-calculation"));
    await fireEvent.press(view.getByText("reconcile-from-calculation"));
    expect(view.getByText("reconcile-sheet:budget-1:100")).toBeTruthy();

    Object.assign(mockCurrentMonth, next);
    await view.rerender(<HomeScreen />);

    // The same instance, still aimed at budget-1, with nothing to show.
    expect(view.getByText("reconcile-sheet:budget-1:none")).toBeTruthy();
    expect(mockSheetLifecycle).toEqual({ mounts: 1, unmounts: 0 });

    // A write it still held is refused: the notice outlives the sheet.
    await fireEvent.press(view.getByText("fail-adjustment"));
    expect(view.queryByText(/reconcile-sheet/)).toBeNull();
    expect(view.getByText("budgets.mutations.activity.error")).toBeTruthy();
    expect(mockSheetLifecycle).toEqual({ mounts: 1, unmounts: 0 });
  },
);

it("surfaces pointing and undo failures without hiding the recovery action", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  mockToggle.mutateAsync.mockRejectedValueOnce(new Error("offline"));
  const view = await render(<HomeScreen />);

  await fireEvent.press(view.getByText("point:item-1"));
  await waitFor(() =>
    expect(view.getByText("home.checking.pointFailure")).toBeTruthy(),
  );

  mockToggle.mutateAsync.mockResolvedValueOnce(undefined);
  await fireEvent.press(view.getByText("point:item-1"));
  await waitFor(() => expect(mockReminders.offer).toHaveBeenCalledTimes(1));

  mockToggle.mutateAsync.mockRejectedValueOnce(new Error("offline"));
  await fireEvent.press(view.getByText("common.cancel"));
  await waitFor(() =>
    expect(view.getByText("home.checking.undoFailure")).toBeTruthy(),
  );
});

/**
 * `mutate(vars, callbacks)` keeps only the latest call's callbacks: pointing a
 * second operation before the first answered dropped the first one's failure.
 */
it("says a pointing failed even when another was asked for meanwhile", async () => {
  Object.assign(mockCurrentMonth, readyMonth());
  let failFirst: (error: Error) => void = () => undefined;
  mockToggle.mutateAsync
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          failFirst = reject;
        }),
    )
    .mockImplementationOnce(() => new Promise(() => undefined));
  const view = await render(<HomeScreen />);

  await fireEvent.press(view.getByText("point:item-1"));
  await fireEvent.press(view.getByText("point:item-1"));
  await act(async () => failFirst(new Error("offline")));

  expect(view.getByText("home.checking.pointFailure")).toBeTruthy();
});
