import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type {
  Asset,
  BudgetLine,
  EarlierSeparatedMonth,
  NetWorth,
  SeparatedAccountMovements,
  Transaction,
} from "pulpe-shared";

import { captureEvent } from "@/core/observability/analytics";

import type { RealizedMetrics } from "../current-month-view-model";
import { keepReconcileDraft, pendingReconcileResume } from "../reconcile-draft";
import {
  clearFreeAccounts,
  readFreeAccounts,
} from "../reconcile-free-accounts";
import type { LinkedAccounts } from "../reconcile-linked-accounts";
import {
  type ReconcileMonth,
  ReconcileAccountsSheet,
} from "./reconcile-accounts-sheet";

const mockCreate = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};

let mockUuidCount = 0;
jest.mock("react-native-quick-crypto", () => ({
  randomUUID: () => `adjustment-${(mockUuidCount += 1)}`,
}));
// Swapped for the real hook by the one test that follows the body to the wire.
let mockCreateHook: () => typeof mockCreate = () => mockCreate;
jest.mock("@/features/transactions/transaction-mutations", () => ({
  useCreateTransaction: () => mockCreateHook(),
}));
const mockHttpPost = jest.fn();
// No gc timer left behind to hold the test process open.
const wireClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
jest.mock("@/core/api/api", () => ({
  api: { post: (...args: unknown[]) => mockHttpPost(...args) },
}));
const mockFollow = { mutate: jest.fn(), reset: jest.fn(), isError: false };
// The real linked-accounts hook runs on top of these two: its filter is under test.
const mockNetWorth: {
  isOn: boolean;
  isFetching: boolean;
  isError: boolean;
  data: NetWorth | undefined;
  refetch: jest.Mock;
} = {
  isOn: false,
  isFetching: false,
  isError: false,
  data: undefined,
  refetch: jest.fn(() => Promise.resolve({ isError: false })),
};
/** `null`: flag off. `undefined`: still loading. Else the flag is on with this data. */
function offer(linked: LinkedAccounts | null | undefined) {
  mockNetWorth.isOn = linked !== null;
  mockNetWorth.isFetching = linked === undefined;
  mockNetWorth.data = linked
    ? ({ categories: linked.categories, assets: linked.assets } as NetWorth)
    : undefined;
}
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  useFollowAccounts: () => mockFollow,
  // A fresh object per render, as react-query gives: the memoized hooks see a change.
  useNetWorth: () => ({ ...mockNetWorth }),
}));
// The earlier months' read is the hook's own spec; here it only has to answer.
const mockEarlier = {
  months: [] as EarlierSeparatedMonth[],
  reread: jest.fn(() => Promise.resolve()),
  clear: jest.fn(),
};
const mockEarlierEnabled = jest.fn();
jest.mock("../reconcile-linked-accounts", () => ({
  ...jest.requireActual("../reconcile-linked-accounts"),
  useEarlierSeparatedMovements: (budgetId: string, isEnabled: boolean) => {
    mockEarlierEnabled(budgetId, isEnabled);
    return mockEarlier;
  },
}));
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => mockNetWorth.isOn,
}));
let mockVaultStatus = "unlocked";
let mockHasKey = true;
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: { getState: () => ({ status: mockVaultStatus }) },
}));
jest.mock("@/core/crypto/client-key-manager", () => ({
  hasClientKey: () => mockHasKey,
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({ color: "gray" }) }));
jest.mock("@/core/ui/segmented-picker", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    SegmentedPicker: ({
      value,
      onValueChange,
      buttons,
      accessibilityLabel,
    }: {
      value: string;
      onValueChange: (value: string) => void;
      buttons: { value: string; label: string }[];
      accessibilityLabel: string;
    }) => (
      <View accessibilityLabel={accessibilityLabel}>
        <Text>{`side:${value}`}</Text>
        {buttons.map((button) => (
          <Pressable
            key={button.value}
            onPress={() => onValueChange(button.value)}
          >
            <Text>{button.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});
let mockPayDay: number | null = null;
let mockDefaultAccountId: string | null = null;
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { payDayOfMonth: mockPayDay, defaultAccountId: mockDefaultAccountId },
  }),
}));
jest.mock("@/core/observability/analytics", () => ({
  captureEvent: jest.fn(),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticSuccess: jest.fn(),
  hapticFailure: jest.fn(),
}));
const mockToggle = { mutateAsync: jest.fn(() => Promise.resolve()) };
const mockChecksSettled = jest.fn(() => Promise.resolve());
jest.mock("@/features/budgets/toggle-check-mutation", () => ({
  useToggleCheck: () => mockToggle,
  useChecksSettled: () => () => mockChecksSettled(),
}));
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => false,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr-CH",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${Object.values(params).join("|")}`,
  }),
}));
jest.mock("@/core/ui/theme", () => ({
  ACCESSIBLE_FONT_SCALE: 1.5,
  HAND_MARKS: { tickSize: 26, lineWidth: 2 },
  ICON_SIZE: { xs: 12, sm: 16, md: 20, lg: 24, xl: 32 },
  RADIUS: { card: 18, field: 14, formCard: 18, full: 999 },
  SPACING: { lg: 24, md: 16, sm: 8, xs: 4, xxs: 2 },
  SHEET: {
    gutter: 20,
    gap: 18,
    fieldHeight: 50,
    rowHeight: 52,
  },
  TOUCH_TARGET: 48,
  EMPHASIS: { pending: 0.5, disabled: 0.38, faded: 0.45 },
  TABULAR_DIGITS: {},
  DISPLAY_FAMILY: {},
  BRAND_TYPE: new Proxy({}, { get: () => ({}) }),
  LEGEND_LABEL: {},
  ACTION_HEIGHT: 52,
}));
jest.mock("@/core/ui/scheme-colors", () => ({
  useV2Colors: () => ({
    accentWash: "mint",
    accentInk: "green",
    overWash: "sand",
    ink3: "grey",
    line: "line",
    line2: "line",
  }),
  useFinancialColors: () => ({ overBudget: "ochre" }),
}));
jest.mock("@/core/ui/amount", () => {
  const { Text } = jest.requireActual("react-native");
  return { Amount: Text };
});
jest.mock("@/core/ui/field-error", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    FieldError: ({ children }: { children: React.ReactNode }) => (
      <Text>{children}</Text>
    ),
  };
});
jest.mock("@/core/ui/notice", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    Notice: ({
      visible,
      children,
      testID,
    }: {
      visible: boolean;
      children: React.ReactNode;
      testID?: string;
    }) => (visible ? <Text testID={testID}>{children}</Text> : null),
  };
});
jest.mock("react-native-paper", () => {
  const { Pressable, Text, TextInput, View } =
    jest.requireActual("react-native");
  return {
    Button: ({
      children,
      onPress,
      disabled,
      accessibilityLabel,
      testID,
    }: {
      children: React.ReactNode;
      onPress?: () => void;
      disabled?: boolean;
      accessibilityLabel?: string;
      testID?: string;
    }) => (
      <Pressable
        testID={testID}
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!disabled }}
      >
        <Text>{children}</Text>
      </Pressable>
    ),
    IconButton: ({
      onPress,
      accessibilityLabel,
      accessibilityState,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
      accessibilityState?: { selected?: boolean };
    }) => (
      <Pressable
        onPress={onPress}
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
      />
    ),
    ActivityIndicator: () => <View testID="reconcile-loading" />,
    Checkbox: () => null,
    Icon: () => null,
    ProgressBar: () => <View testID="reconcile-progress" />,
    Text,
    TextInput: Object.assign(
      ({
        label,
        accessibilityLabel,
        value,
        onChangeText,
        onFocus,
        onBlur,
        onSubmitEditing,
        autoFocus,
      }: {
        label: string;
        accessibilityLabel?: string;
        value: string;
        onChangeText: (value: string) => void;
        onFocus?: () => void;
        onBlur?: () => void;
        onSubmitEditing?: () => void;
        autoFocus?: boolean;
      }) => (
        <TextInput
          accessibilityLabel={accessibilityLabel ?? label}
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          onSubmitEditing={onSubmitEditing}
          autoFocus={autoFocus}
        />
      ),
      { Affix: () => null },
    ),
    useTheme: () => ({
      colors: { onSurfaceVariant: "gray", surfaceVariant: "beige" },
      fonts: { bodySmall: { fontSize: 12 } },
    }),
    Divider: () => <View />,
  };
});
let mockSeenGuide = true;
const mockSeenListeners = new Set<() => void>();
const mockMarkSeen = jest.fn();
jest.mock("../reconcile-guide-gate", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  return {
    useHasSeenReconcileGuide: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          mockSeenListeners.add(listener);
          return () => mockSeenListeners.delete(listener);
        },
        () => mockSeenGuide,
      ),
    markReconcileGuideSeen: () => {
      mockMarkSeen();
      mockSeenGuide = true;
      mockSeenListeners.forEach((listener) => listener());
    },
  };
});
// Seen by default: the comparisons below end as they always did.
let mockSeenNotice = true;
const mockMarkNoticeSeen = jest.fn(() => {
  mockSeenNotice = true;
});
jest.mock("../reconcile-values-notice-gate", () => ({
  ...jest.requireActual("../reconcile-values-notice-gate"),
  hasSeenReconcileValuesNotice: () => mockSeenNotice,
  markReconcileValuesNoticeSeen: () => mockMarkNoticeSeen(),
}));
// The guide's own behavior is its page's spec; here it only has to be a page.
const mockGuideSkip = jest.fn();
jest.mock("./reconcile-guide-page", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    useReconcileGuidePage: ({
      source,
      onFinish,
    }: {
      source: string | null;
      onFinish: (outcome: string) => void;
    }) =>
      source === null
        ? null
        : {
            skip: () => {
              mockGuideSkip(source);
              onFinish("skipped");
            },
            skipAction: <Text>skip-action</Text>,
            body: <Text>{`guide:${source}`}</Text>,
            footer: (
              <Pressable
                accessibilityLabel="guide-start"
                onPress={() => onFinish("completed")}
              />
            ),
          },
  };
});
const mockReveal = jest.fn();
jest.mock("@/core/ui/sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    useRevealInSheet: () => mockReveal,
    FormModal: ({
      title,
      subtitle,
      children,
      footer,
      onDismiss,
      onBack,
      isBusy,
      isVisible,
      headerAction,
    }: {
      title: string;
      subtitle?: string;
      children: React.ReactNode;
      footer: React.ReactNode;
      onDismiss: () => void;
      onBack?: () => void;
      isBusy: boolean;
      isVisible: boolean;
      headerAction?: React.ReactNode;
    }) =>
      isVisible ? (
        <View>
          <Text>{title}</Text>
          <Text>{subtitle}</Text>
          <Text>{`busy:${isBusy}`}</Text>
          {headerAction}
          {children}
          {footer}
          <Pressable
            accessibilityLabel="scrim"
            onPress={isBusy ? undefined : onDismiss}
          />
          <Pressable
            accessibilityLabel="android-back"
            onPress={isBusy ? undefined : (onBack ?? onDismiss)}
          />
        </View>
      ) : null,
  };
});

const REALIZED: RealizedMetrics = {
  realizedIncome: 5000,
  realizedExpenses: 3380.01,
  realizedSpending: 3080.01,
  realizedSavings: 300,
  realizedBalance: 1499.99,
  checkedItemsCount: 4,
  totalItemsCount: 6,
};
const REALIZED_LEVEL: RealizedMetrics = { ...REALIZED, realizedBalance: 1500 };

function renderSheet(
  realized: Partial<RealizedMetrics> = {},
  transactions: Transaction[] = [],
  budgetLines: BudgetLine[] = [],
  /** Needed by the real mutation hook, which the one wire-level test uses. */
  withQueryClient = false,
  separatedAccounts: SeparatedAccountMovements[] = [],
) {
  const month: ReconcileMonth = {
    realized: { ...REALIZED, ...realized },
    available: 900,
    budgetLines,
    transactions,
    separatedAccounts,
    period: { month: 11, year: 2026 },
  };
  const props = {
    isVisible: true,
    onDismiss: jest.fn(),
    onRecorded: jest.fn(),
    onViewItemsToCheck: jest.fn(),
    onRecordFailed: jest.fn(),
    budgetId: "budget-1",
    month,
    currency: "CHF" as const,
  };
  const sheet = <ReconcileAccountsSheet {...props} />;
  return {
    props,
    view: render(
      withQueryClient ? (
        <QueryClientProvider client={wireClient()}>{sheet}</QueryClientProvider>
      ) : (
        sheet
      ),
    ),
  };
}

async function reachVerdict(
  view: Awaited<ReturnType<typeof renderSheet>["view"]>,
  amount: string,
) {
  await fireEvent.changeText(view.getByLabelText(AMOUNT), amount);
  await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
}

/**
 * Two taps landing in one frame, before React renders the first one's state.
 * `fireEvent.press` awaits an act per tap: two at once overlap. This clicks the
 * button around the label twice, as an accessibility service does.
 */
async function tapTwiceInOneFrame(label: { parent: unknown }) {
  const button = label.parent as {
    props: { onClick: (event: object) => void };
  };
  const click = { nativeEvent: {}, target: 1, currentTarget: 1 };
  await act(() => {
    button.props.onClick(click);
    button.props.onClick(click);
  });
}

// Read out with the account it belongs to.
const AMOUNT = /^home\.reconcile\.accounts\.amountOf:/;
const STEP_2 = "reconcile-step-heading";
const NOTE_INCOME = /home\.reconcile\.compare\.yesNoteIncome/;
const NOTE_EXPENSE = /home\.reconcile\.compare\.yesNoteExpense/;

beforeEach(() => {
  jest.clearAllMocks();
  mockSeenGuide = true;
  mockSeenNotice = true;
  mockDefaultAccountId = null;
  Object.assign(mockCreate, { isPending: false, isError: false });
  mockFollow.isError = false;
  mockEarlier.months = [];
  mockNetWorth.isError = false;
  mockCreateHook = () => mockCreate;
  mockPayDay = null;
  offer(null);
  mockVaultStatus = "unlocked";
  mockHasKey = true;
  keepReconcileDraft(null);
  clearFreeAccounts();
});

function assetRowOf(asset: Asset, id = 0) {
  return {
    id,
    label: asset.name,
    amountText: "",
    side: asset.direction,
    account: { kind: "asset" as const, id: asset.id },
  };
}

function account(
  id: string,
  inPulpe: boolean,
  direction: "own" | "owe" = "own",
): Asset {
  return {
    id,
    categoryId: "type",
    name: `Compte ${id}`,
    currency: "CHF",
    direction,
    inPulpe,
    separatedFromBudget: false,
    archivedAt: null,
    latestValue: 100,
    recordedValue: 100,
    latestRecordedAt: "2026-11-01T10:00:00.000Z",
    convertedValue: 100,
    suggestion: null,
  };
}

describe("guide", () => {
  const HELP = "home.reconcile.guide.help";
  const BARE_PROPS = {
    isVisible: true,
    onDismiss: jest.fn(),
    onRecorded: jest.fn(),
    onViewItemsToCheck: jest.fn(),
    onRecordFailed: jest.fn(),
    budgetId: "budget-1",
    currency: "CHF" as const,
  };
  const MONTH: ReconcileMonth = {
    realized: REALIZED,
    available: 900,
    budgetLines: [],
    transactions: [],
    separatedAccounts: [],
    period: { month: 11, year: 2026 },
  };
  async function open() {
    const { props, view } = renderSheet();
    return { props, view: await view };
  }

  it("opens on the guide the first time, then on step 1 once it is left", async () => {
    mockSeenGuide = false;
    const { view } = await open();
    expect(await view.getByText("guide:auto")).toBeTruthy();
    expect(view.queryByLabelText(AMOUNT)).toBeNull();
    expect(view.queryByLabelText(HELP)).toBeNull();

    await fireEvent.press(view.getByLabelText("guide-start"));

    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
    expect(view.getByLabelText(AMOUNT)).toBeTruthy();
  });

  it("counts the back action as skipped and goes on to step 1", async () => {
    mockSeenGuide = false;
    const { view } = await open();

    await fireEvent.press(view.getByLabelText("android-back"));

    expect(mockGuideSkip).toHaveBeenCalledWith("auto");
    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
    expect(view.getByLabelText(AMOUNT)).toBeTruthy();
  });

  it("counts the scrim as skipped and closes the sheet", async () => {
    mockSeenGuide = false;
    const { view, props } = await open();

    await fireEvent.press(await view.getByLabelText("scrim"));

    expect(mockGuideSkip).toHaveBeenCalledWith("auto");
    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps the typed values when ✕ or the scrim leaves a replay", async () => {
    const { view, props } = await open();
    await fireEvent.changeText(view.getByLabelText(AMOUNT), "890");
    await fireEvent.press(view.getByLabelText(HELP));
    expect(view.getByText("guide:help")).toBeTruthy();

    await fireEvent.press(view.getByLabelText("scrim"));

    expect(mockGuideSkip).toHaveBeenCalledWith("help");
    expect(props.onDismiss).not.toHaveBeenCalled();
    expect(view.getByLabelText(AMOUNT).props.value).toBe("890");
  });

  it("shows the guide in one sheet only once the other has been through it", async () => {
    mockSeenGuide = false;
    const view = await render(
      <>
        <ReconcileAccountsSheet {...BARE_PROPS} month={MONTH} />
        <ReconcileAccountsSheet {...BARE_PROPS} month={MONTH} />
      </>,
    );
    expect(view.getAllByText("guide:auto")).toHaveLength(2);

    await fireEvent.press(view.getAllByLabelText("guide-start")[0]);

    expect(view.queryByText("guide:auto")).toBeNull();
    expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  });

  it("counts the guide as skipped when the month leaves under it", async () => {
    mockSeenGuide = false;
    await render(<ReconcileAccountsSheet {...BARE_PROPS} month={null} />);
    expect(mockGuideSkip).toHaveBeenCalledWith("auto");
    expect(mockMarkSeen).toHaveBeenCalled();
  });

  it("replays from « ? » over the typed values and gives them back", async () => {
    const { view } = await open();
    expect(view.queryByText(/^guide:/)).toBeNull();
    await fireEvent.changeText(view.getByLabelText(AMOUNT), "890");

    await fireEvent.press(view.getByLabelText(HELP));
    expect(await view.getByText("guide:help")).toBeTruthy();
    await fireEvent.press(view.getByLabelText("guide-start"));

    expect(view.getByLabelText(AMOUNT).props.value).toBe("890");
  });

  it("gives a new row the keyboard once, never again when the guide gives step 1 back", async () => {
    const { view } = await open();
    const NAME = "home.reconcile.accounts.accountName";
    await fireEvent.press(view.getByText("home.reconcile.accounts.addOwe"));
    const added = view.getAllByLabelText(NAME)[1];
    expect(added.props.autoFocus).toBe(true);
    await fireEvent(added, "focus");

    await fireEvent.press(view.getByLabelText(HELP));
    await fireEvent.press(view.getByLabelText("guide-start"));

    for (const field of view.getAllByLabelText(NAME)) {
      expect(field.props.autoFocus).toBeFalsy();
    }
  });
});

it("brings a focused row above the footer and the keyboard, and lets go on blur", async () => {
  const view = await renderSheet().view;
  const amount = view.getByLabelText(AMOUNT);

  await fireEvent(amount, "focus");
  expect(mockReveal).toHaveBeenLastCalledWith(expect.anything());
  expect(mockReveal.mock.lastCall?.[0]).not.toBeNull();

  await fireEvent(amount, "blur");
  expect(mockReveal).toHaveBeenLastCalledWith(null);
});

describe("with Mon patrimoine", () => {
  const BALANCE = AMOUNT;
  const linked = (...assets: Asset[]): LinkedAccounts => ({
    categories: [{ id: "type", name: "Comptes", total: 0 }],
    assets,
  });

  it("waits for my accounts before showing a row", async () => {
    offer(undefined);
    const view = await renderSheet().view;
    expect(view.getByTestId("reconcile-loading")).toBeTruthy();
    expect(view.queryByLabelText(BALANCE)).toBeNull();
    expect(mockFollow.mutate).not.toHaveBeenCalled();
  });

  it("opens on my followed accounts and follows the finished ones on completion, with no balance", async () => {
    offer(
      linked(
        account("a", true),
        account("b", false),
        account("card", true, "owe"),
      ),
    );
    const view = await renderSheet(REALIZED_LEVEL).view;
    expect(view.getByText("Compte a")).toBeTruthy();
    expect(
      view.queryByText("home.reconcile.accounts.linkedCaption"),
    ).toBeNull();
    expect(
      view.getAllByText("home.reconcile.accounts.cardCaption"),
    ).toHaveLength(1);

    // « Compte a » leaves the comparison, « Compte b » joins it from the add sheet.
    await fireEvent.press(
      view.getByLabelText("home.reconcile.accounts.remove:Compte a"),
    );
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    await fireEvent.press(view.getByTestId("reconcile-add-asset-b"));
    const [card, added] = view.getAllByLabelText(BALANCE);
    await fireEvent.changeText(card, "500");
    await fireEvent.changeText(added, "2000");

    expect(view.getByTestId("reconcile-total")).toHaveTextContent(/1’500/);
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText("home.reconcile.compare.finish"));

    expect(mockFollow.mutate).toHaveBeenCalledTimes(1);
    expect(mockFollow.mutate).toHaveBeenCalledWith({
      links: ["b"],
      unlinks: ["a"],
    });
  });

  async function openAddSheet(assets: Asset[], isOn: boolean) {
    // The same cached data in both cases: only the flag differs.
    offer(linked(...assets));
    mockNetWorth.isOn = isOn;
    const view = await renderSheet().view;
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    return view;
  }
  const ELIGIBLE = account("b", false);
  const ARCHIVED = { ...account("old", false), archivedAt: "2026-01-01" };

  it("offers the eligible accounts with the flag on, never an archived one", async () => {
    const view = await openAddSheet([ELIGIBLE, ARCHIVED], true);
    expect(view.getByTestId("reconcile-add-asset-b")).toBeTruthy();
    expect(view.queryByTestId("reconcile-add-asset-old")).toBeNull();
  });

  it("offers none of them with the flag off, whatever is cached", async () => {
    const view = await openAddSheet([ELIGIBLE], false);
    expect(view.getByTestId("reconcile-add-own")).toBeTruthy();
    expect(view.queryByTestId("reconcile-add-asset-b")).toBeNull();
  });

  it("brings an account deleted while locked back as a free row, and writes nothing to it", async () => {
    offer(linked(account("a", true)));
    keepReconcileDraft({
      budgetId: "budget-1",
      rows: [
        {
          id: 0,
          label: "Compte a",
          amountText: "1500",
          side: "own",
          account: { kind: "asset", id: "a" },
        },
        {
          id: 1,
          label: "Compte gone",
          amountText: "20",
          side: "own",
          account: { kind: "asset", id: "gone" },
        },
      ],
      chosenIds: [],
      unchosenIds: [],
    });
    const view = await renderSheet(REALIZED).view;
    expect(
      view.getByLabelText("home.reconcile.accounts.accountName").props.value,
    ).toBe("Compte gone");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText(NOTE_INCOME));
    await act(() => mockCreate.mutate.mock.calls[0][1].onSuccess());
    // Followed and kept: nothing to write, and nothing aimed at the gone item.
    expect(mockFollow.mutate).not.toHaveBeenCalled();
  });

  it("gives a new row its own id: nothing is inherited from a removed one", async () => {
    const view = await renderSheet().view;
    const first = view.getByLabelText(AMOUNT);
    await fireEvent.changeText(first, "12.");
    await fireEvent(first, "blur");
    expect(
      view.getByText("home.reconcile.accounts.invalidAmount"),
    ).toBeTruthy();

    await fireEvent.press(
      view.getByLabelText(
        "home.reconcile.accounts.remove:home.reconcile.accounts.accountNumbered:1",
      ),
    );
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    await fireEvent.press(view.getByTestId("reconcile-add-own"));
    await fireEvent.changeText(view.getByLabelText(AMOUNT), "12.");

    expect(
      view.queryByText("home.reconcile.accounts.invalidAmount"),
    ).toBeNull();
  });

  it("follows once, as the rows stand when the sheet closes after a completed comparison", async () => {
    offer(linked(account("a", true), account("b", false)));
    const { props, view: pending } = renderSheet({ realizedBalance: 4200 });
    const view = await pending;
    await reachVerdict(view, "4000");
    await fireEvent.press(view.getByLabelText("android-back"));
    await fireEvent.press(
      view.getByLabelText("home.reconcile.accounts.remove:Compte a"),
    );
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    await fireEvent.press(view.getByTestId("reconcile-add-asset-b"));
    await fireEvent.changeText(view.getByLabelText(BALANCE), "4200");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText("home.reconcile.compare.finish"));

    expect(mockFollow.mutate).toHaveBeenCalledTimes(1);
    expect(mockFollow.mutate).toHaveBeenCalledWith({
      links: ["b"],
      unlinks: ["a"],
    });

    // The next opening, left before its end, saves nothing more.
    await view.rerender(
      <ReconcileAccountsSheet {...props} isVisible={false} />,
    );
    await view.rerender(<ReconcileAccountsSheet {...props} />);
    await fireEvent.press(view.getByLabelText("scrim"));
    expect(mockFollow.mutate).toHaveBeenCalledTimes(1);
  });

  it("writes nothing there when the sheet is left before the end", async () => {
    offer(linked(account("a", true)));
    const view = await renderSheet().view;
    await fireEvent.changeText(view.getByLabelText(BALANCE), "1000");
    await fireEvent.press(view.getByLabelText("scrim"));
    expect(mockFollow.mutate).not.toHaveBeenCalled();
  });
});

it("walks back one step at a time from the Android back action, then leaves", async () => {
  const { props, view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1500");
  await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
  expect(view.getByTestId(STEP_2)).toBeTruthy();

  await fireEvent.press(view.getByLabelText("android-back"));
  expect(view.getByLabelText(AMOUNT).props.value).toBe("1500");
  expect(props.onDismiss).not.toHaveBeenCalled();

  await fireEvent.press(view.getByLabelText("android-back"));
  expect(props.onDismiss).toHaveBeenCalledTimes(1);
  expect(mockCreate.mutate).not.toHaveBeenCalled();
});

it("dismisses from the scrim without changing step, and forgets what was typed", async () => {
  const { props, view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1500");
  await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

  await fireEvent.press(view.getByLabelText("scrim"));

  expect(props.onDismiss).toHaveBeenCalledTimes(1);
  expect(view.getByLabelText(AMOUNT).props.value).toBe("");
  expect(mockCreate.mutate).not.toHaveBeenCalled();
});

it("adds free rows, totals « J'ai » minus « Je dois » live and keeps an overdraft", async () => {
  const { view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1000");
  expect(view.getByText("home.reconcile.accounts.cardHelp")).toBeTruthy();

  // The card help adds a « Je dois » row.
  await fireEvent.press(view.getByText("home.reconcile.accounts.addOwe"));
  expect(view.queryByText("home.reconcile.accounts.cardHelp")).toBeNull();
  await fireEvent.changeText(
    view.getAllByLabelText("home.reconcile.accounts.accountName")[1],
    "Carte",
  );
  // Each balance is read out with its account, the unnamed one by its number.
  expect(
    view.getByLabelText(
      "home.reconcile.accounts.amountOf:home.reconcile.accounts.accountNumbered:1",
    ),
  ).toBeTruthy();
  await fireEvent.changeText(
    view.getByLabelText("home.reconcile.accounts.amountOf:Carte"),
    "300",
  );
  expect(view.getByTestId("reconcile-total")).toHaveTextContent(/700/);
  expect(view.getByText(/accounts\.breakdown:1’000 CHF\|300 CHF/)).toBeTruthy();

  // The side control moves a row from one side to the other.
  await fireEvent.press(view.getAllByText("home.reconcile.accounts.owe")[0]);
  expect(view.getByTestId("reconcile-total")).toHaveTextContent(/−1’300/);

  await fireEvent.press(
    view.getByLabelText("home.reconcile.accounts.remove:Carte"),
  );
  expect(view.getAllByLabelText(AMOUNT)).toHaveLength(1);
});

it("remembers the free rows by name and side when Comparer is pressed, never their amounts", async () => {
  const { view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(
    view.getByLabelText("home.reconcile.accounts.accountName"),
    "Revolut",
  );
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1000");
  expect(readFreeAccounts()).toEqual([]);

  await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

  expect(readFreeAccounts()).toEqual([{ name: "Revolut", side: "own" }]);
});

it("keeps what was typed when the vault locks under it, and opens on it again", async () => {
  const { props, view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(
    view.getByLabelText("home.reconcile.accounts.accountName"),
    "Revolut",
  );
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1000");

  // The lock drops the key, then the month's data, then every screen.
  mockHasKey = false;
  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);
  expect(props.onDismiss).not.toHaveBeenCalled();
  mockVaultStatus = "locked";
  await view.unmount();
  expect(pendingReconcileResume()).toBe("budget-1");

  mockHasKey = true;
  mockVaultStatus = "unlocked";
  const reopened = await renderSheet().view;
  expect(reopened.getByLabelText(AMOUNT).props.value).toBe("1000");
  expect(
    reopened.getByLabelText("home.reconcile.accounts.accountName").props.value,
  ).toBe("Revolut");

  await fireEvent.press(reopened.getByLabelText("scrim"));
  expect(pendingReconcileResume()).toBeNull();
});

it("keeps nothing when the sheet goes away without a lock", async () => {
  const view = await renderSheet().view;
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1500");

  await view.unmount();

  expect(pendingReconcileResume()).toBeNull();
  expect((await renderSheet().view).getByLabelText(AMOUNT).props.value).toBe(
    "",
  );
});

describe("a drafted Mon patrimoine row while the read is unavailable", () => {
  const drafted = [
    {
      id: 0,
      label: "Compte a",
      amountText: "1500",
      side: "own" as const,
      account: { kind: "asset" as const, id: "a" },
    },
  ];

  it("waits while the read is pending", async () => {
    keepReconcileDraft({
      budgetId: "budget-1",
      rows: drafted,
      chosenIds: [],
      unchosenIds: [],
    });
    offer(undefined);
    const view = await renderSheet().view;
    expect(view.getByTestId("reconcile-loading")).toBeTruthy();
  });

  it("stays linked, and its name is never remembered, when the read fails with the flag on", async () => {
    keepReconcileDraft({
      budgetId: "budget-1",
      rows: drafted,
      chosenIds: [],
      unchosenIds: [],
    });
    // Flag on, nothing came back: a network error.
    offer(undefined);
    mockNetWorth.isFetching = false;
    const view = await renderSheet().view;

    expect(view.getByText("Compte a")).toBeTruthy();
    expect(
      view.queryByLabelText("home.reconcile.accounts.accountName"),
    ).toBeNull();
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    // The press went through: an inactive « Comparer » would leave the memory empty too.
    expect(view.getByTestId(STEP_2)).toBeTruthy();
    expect(readFreeAccounts()).toEqual([]);
  });

  it("stays linked with the flag off", async () => {
    keepReconcileDraft({
      budgetId: "budget-1",
      rows: drafted,
      chosenIds: [],
      unchosenIds: [],
    });
    offer(null);
    const view = await renderSheet().view;
    expect(view.getByText("Compte a")).toBeTruthy();
  });
});

it("refuses an unreadable amount even beside a valid one", async () => {
  const { view: pending } = renderSheet();
  const view = await pending;
  await fireEvent.changeText(view.getByLabelText(AMOUNT), "1000");
  await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
  await fireEvent.press(view.getByTestId("reconcile-add-own"));
  const second = view.getAllByLabelText(AMOUNT)[1];
  await fireEvent.changeText(second, "12abc");
  await fireEvent(second, "blur");

  expect(view.getByText("home.reconcile.accounts.invalidAmount")).toBeTruthy();
  await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
  expect(view.queryByTestId(STEP_2)).toBeNull();
});

describe("step 2", () => {
  const STAMP = "2026-11-18T10:00:00.000Z";
  const essence: Transaction = {
    id: "t-essence",
    budgetId: "budget-1",
    budgetLineId: null,
    name: "Essence",
    amount: 60,
    kind: "expense",
    transactionDate: STAMP,
    checkedAt: null,
    createdAt: STAMP,
    updatedAt: STAMP,
  };
  // An income cannot explain money missing on the accounts: it stays for « Voir les autres ».
  const refund: Transaction = {
    ...essence,
    id: "t-refund",
    name: "Remboursement",
    amount: 30,
    kind: "income",
  };
  const pharmacie: Transaction = {
    ...essence,
    id: "t-pharmacie",
    name: "Pharmacie",
    amount: 40,
  };
  const PULPE = { realizedBalance: 1050 };

  function deferredCheck() {
    let settle: (isKept: boolean) => void = () => undefined;
    mockToggle.mutateAsync.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          settle = (isKept) => (isKept ? resolve() : reject(new Error("no")));
        }),
    );
    return (isKept: boolean) => act(() => settle(isKept));
  }

  it("checks each stored item by id, holds every exit until its re-read lands, then completes once", async () => {
    const { props, view: pending } = renderSheet(PULPE, [
      essence,
      pharmacie,
      refund,
    ]);
    const view = await pending;
    await reachVerdict(view, "950");
    expect(view.getByText("home.reconcile.compare.leadExpense")).toBeTruthy();
    expect(view.getByText("home.reconcile.compare.othersOne:1")).toBeTruthy();

    const settle = deferredCheck();
    await fireEvent.press(view.getByText("Essence"));
    expect(mockToggle.mutateAsync).toHaveBeenCalledWith({
      source: "transaction",
      sourceId: "t-essence",
    });
    expect(view.getByText("busy:true")).toBeTruthy();
    await fireEvent.press(view.getByLabelText("android-back"));
    await fireEvent.press(view.getByLabelText("scrim"));
    expect(props.onDismiss).not.toHaveBeenCalled();
    expect(view.getByTestId(STEP_2)).toBeTruthy();

    // The month comes back with Essence checked, then the check settles.
    const checkedMonth = {
      ...props.month,
      realized: { ...props.month.realized, realizedBalance: 990 },
      transactions: [{ ...essence, checkedAt: STAMP }, pharmacie, refund],
    };
    await view.rerender(
      <ReconcileAccountsSheet {...props} month={checkedMonth} />,
    );
    await settle(true);

    expect(view.getByTestId("reconcile-compared-before")).toBeTruthy();
    expect(view.getByText("home.reconcile.compare.found:60 CHF")).toBeTruthy();
    expect(view.getByText("busy:false")).toBeTruthy();

    const settlePharmacie = deferredCheck();
    await fireEvent.press(view.getByText("Pharmacie"));
    expect(mockToggle.mutateAsync).toHaveBeenLastCalledWith({
      source: "transaction",
      sourceId: "t-pharmacie",
    });
    // Still listed until it settles: a second tap would uncheck it.
    await fireEvent.press(view.getByText("Pharmacie"));
    expect(mockToggle.mutateAsync).toHaveBeenCalledTimes(2);

    await view.rerender(
      <ReconcileAccountsSheet
        {...props}
        month={{
          ...checkedMonth,
          realized: { ...checkedMonth.realized, realizedBalance: 950 },
          transactions: [
            { ...essence, checkedAt: STAMP },
            { ...pharmacie, checkedAt: STAMP },
            refund,
          ],
        }}
      />,
    );
    await settlePharmacie(true);

    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
    expect(view.getByText("busy:false")).toBeTruthy();
    await fireEvent.press(view.getByText("home.reconcile.compare.finish"));
    expect(captureEvent).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledWith(
      "account_reconciliation_completed",
      { adjustment_kind: "none" },
    );
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps the figure from before the first check through a second one", async () => {
    const cafe: Transaction = {
      ...essence,
      id: "t-cafe",
      name: "Café",
      amount: 20,
    };
    const { props, view: pending } = renderSheet(PULPE, [essence, cafe]);
    const view = await pending;
    await reachVerdict(view, "950");

    await fireEvent.press(view.getByText("Essence"));
    const afterEssence = {
      ...props.month,
      realized: { ...props.month.realized, realizedBalance: 990 },
      transactions: [{ ...essence, checkedAt: STAMP }, cafe],
    };
    await view.rerender(
      <ReconcileAccountsSheet {...props} month={afterEssence} />,
    );
    await fireEvent.press(view.getByText("Café"));
    await view.rerender(
      <ReconcileAccountsSheet
        {...props}
        month={{
          ...afterEssence,
          realized: { ...afterEssence.realized, realizedBalance: 970 },
          transactions: [
            { ...essence, checkedAt: STAMP },
            { ...cafe, checkedAt: STAMP },
          ],
        }}
      />,
    );

    expect(view.getByTestId("reconcile-compared-before")).toHaveTextContent(
      /1’050/,
    );
    expect(view.getByTestId("reconcile-in-pulpe")).toHaveTextContent(/970/);
  });

  it("says so when a check is refused, and strikes nothing through", async () => {
    const view = await renderSheet(PULPE, [essence]).view;
    await reachVerdict(view, "950");
    const settle = deferredCheck();
    await fireEvent.press(view.getByText("Essence"));
    await settle(false);

    expect(view.getByText("home.checking.pointFailure")).toBeTruthy();
    expect(view.queryByTestId("reconcile-compared-before")).toBeNull();
    expect(view.getByText("Essence")).toBeTruthy();
  });

  // CA10, through the real create mutation with only the HTTP layer faked: the
  // body posted for the gap carries no `accountId`, the flag on as off.
  it.each([
    ["on", { categories: [], assets: [] }],
    ["off", null],
  ])(
    "posts the gap movement without accountId, the flag %s",
    async (_, data) => {
      offer(data);
      mockCreateHook = jest.requireActual(
        "@/features/transactions/transaction-mutations",
      ).useCreateTransaction;
      mockHttpPost.mockResolvedValue({ data: { id: "adjustment-1" } });
      const view = await renderSheet(PULPE, [essence], [], true).view;
      await reachVerdict(view, "930");
      await fireEvent.press(
        view.getByText("home.reconcile.compare.noExpenseMatches"),
      );
      await fireEvent.press(view.getByText(NOTE_EXPENSE));

      await waitFor(() => expect(mockHttpPost).toHaveBeenCalledTimes(1));
      const [endpoint, body] = mockHttpPost.mock.calls[0] as [string, object];
      expect(endpoint).toBe("/transactions");
      expect(body).not.toHaveProperty("accountId");
    },
  );

  it("goes from « Aucune dépense ne correspond » to one entry with a stable id, completed once", async () => {
    const { props, view: pending } = renderSheet(PULPE, [essence]);
    const view = await pending;
    await reachVerdict(view, "930");
    await fireEvent.press(
      view.getByText("home.reconcile.compare.noExpenseMatches"),
    );
    expect(
      view.getByText("home.reconcile.compare.availableNote:900 CHF|780 CHF"),
    ).toBeTruthy();

    await fireEvent.press(view.getByText(NOTE_EXPENSE));
    // A second tap landing before the pending state renders writes nothing.
    await fireEvent.press(view.getByText(NOTE_EXPENSE));
    expect(mockCreate.mutate).toHaveBeenCalledTimes(1);
    const [payload, first] = mockCreate.mutate.mock.calls[0] as [
      Record<string, unknown>,
      { onSettled: () => void },
    ];
    expect(payload).toEqual({
      id: expect.any(String),
      budgetId: "budget-1",
      name: "home.reconcile.compare.entryName",
      amount: 120,
      kind: "expense",
      transactionDate: expect.any(String),
      checkedAt: expect.any(String),
    });

    // Refused: the screen stays, and the retry replays the same write, id included.
    Object.assign(mockCreate, { isError: true });
    await act(() => first.onSettled());
    await view.rerender(<ReconcileAccountsSheet {...props} />);
    await fireEvent.press(view.getByText(NOTE_EXPENSE));
    const [replayed, retry] = mockCreate.mutate.mock.calls[1] as [
      unknown,
      { onSuccess: () => void },
    ];
    expect(replayed).toBe(payload);
    expect(captureEvent).not.toHaveBeenCalled();

    await act(() => retry.onSuccess());
    expect(captureEvent).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledWith(
      "account_reconciliation_completed",
      { adjustment_kind: "expense" },
    );
    expect(props.onRecorded).toHaveBeenCalledTimes(1);
  });

  it("offers a small gap as a note of its own amount", async () => {
    const view = await renderSheet(PULPE).view;
    await reachVerdict(view, "1047.60");
    expect(view.getByTestId("reconcile-small-gap")).toBeTruthy();
    expect(
      view.getByText("home.reconcile.compare.noteExpense:2.40 CHF"),
    ).toBeTruthy();
    expect(
      view.getByText("home.reconcile.compare.availableNote:900 CHF|897.60 CHF"),
    ).toBeTruthy();
  });

  it("finishes a match once, writing nothing", async () => {
    const { props, view: pending } = renderSheet({
      realizedBalance: 0.1 + 0.2,
    });
    const view = await pending;
    await reachVerdict(view, "0.30");
    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();

    // A double tap: both presses land on the same render.
    const finish = view.getByText("home.reconcile.compare.finish");
    await tapTwiceInOneFrame(finish);

    expect(mockCreate.mutate).not.toHaveBeenCalled();
    expect(captureEvent).toHaveBeenCalledTimes(1);
    expect(captureEvent).toHaveBeenCalledWith(
      "account_reconciliation_completed",
      { adjustment_kind: "none" },
    );
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("takes « Je dois » out of the comparison and compares again", async () => {
    const view = await renderSheet(PULPE, [essence]).view;
    await fireEvent.press(view.getByText("home.reconcile.accounts.addOwe"));
    const [own, owe] = view.getAllByLabelText(AMOUNT);
    await fireEvent.changeText(own, "1000");
    await fireEvent.changeText(owe, "100");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    expect(view.getByText("home.reconcile.compare.leadCard")).toBeTruthy();

    await fireEvent.press(
      view.getByText("home.reconcile.compare.removeOwe:100 CHF"),
    );

    expect(view.getByTestId(STEP_2)).toBeTruthy();
    expect(view.queryByTestId("reconcile-owe-box")).toBeNull();
    expect(view.queryByText("home.reconcile.compare.leadCard")).toBeNull();
  });

  it("keeps the struck figure when « Je dois » goes; what was found waits for the next check", async () => {
    const cafe: Transaction = {
      ...essence,
      id: "t-cafe",
      name: "Café",
      amount: 20,
    };
    const { props, view: pending } = renderSheet(PULPE, [essence, cafe]);
    const view = await pending;
    await fireEvent.press(view.getByText("home.reconcile.accounts.addOwe"));
    const [own, owe] = view.getAllByLabelText(AMOUNT);
    await fireEvent.changeText(own, "1000");
    await fireEvent.changeText(owe, "100");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText("Essence"));
    await view.rerender(
      <ReconcileAccountsSheet
        {...props}
        month={{
          ...props.month,
          realized: { ...props.month.realized, realizedBalance: 990 },
          transactions: [{ ...essence, checkedAt: STAMP }, cafe],
        }}
      />,
    );
    expect(view.getByTestId("reconcile-found")).toBeTruthy();

    await fireEvent.press(
      view.getByText("home.reconcile.compare.removeOwe:100 CHF"),
    );

    expect(view.getByTestId("reconcile-compared-before")).toHaveTextContent(
      /1’050/,
    );
    expect(view.queryByTestId("reconcile-found")).toBeNull();
  });

  it("starts a new comparison from step 1 with nothing struck through", async () => {
    const { props, view: pending } = renderSheet(PULPE, [essence]);
    const view = await pending;
    await reachVerdict(view, "950");
    await fireEvent.press(view.getByText("Essence"));
    await view.rerender(
      <ReconcileAccountsSheet
        {...props}
        month={{
          ...props.month,
          realized: { ...props.month.realized, realizedBalance: 990 },
          transactions: [{ ...essence, checkedAt: STAMP }],
        }}
      />,
    );
    expect(view.getByTestId("reconcile-compared-before")).toBeTruthy();

    await fireEvent.press(view.getByLabelText("android-back"));
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

    expect(view.queryByTestId("reconcile-compared-before")).toBeNull();
    expect(view.queryByTestId("reconcile-found")).toBeNull();
  });

  describe("the reasons sheet", () => {
    // 4 000 on the accounts against 900 checked, pay day two days away.
    beforeEach(() => {
      const soon = new Date();
      soon.setDate(soon.getDate() + 2);
      // A pay day of 1 is never an early salary.
      mockPayDay = soon.getDate() === 1 ? 2 : soon.getDate();
    });

    it("notes the income from the reasons only while the gap is the one it showed", async () => {
      const { props, view: pending } = renderSheet({ realizedBalance: 900 });
      const view = await pending;
      await reachVerdict(view, "4000");
      await fireEvent.press(
        view.getByText("home.reconcile.compare.seeOtherReasons"),
      );
      expect(
        view.getByText("home.reconcile.reasons.title:3’100\u00a0CHF"),
      ).toBeTruthy();

      // A check elsewhere moves the figure while the sheet is open.
      await view.rerender(
        <ReconcileAccountsSheet
          {...props}
          month={{
            ...props.month,
            realized: { ...props.month.realized, realizedBalance: 1000 },
          }}
        />,
      );
      await fireEvent.press(
        view.getByText("home.reconcile.compare.noteIncome:3’100\u00a0CHF"),
      );
      expect(mockCreate.mutate).not.toHaveBeenCalled();
      expect(view.queryByText(/home\.reconcile\.reasons\.title/)).toBeNull();
      expect(view.getByTestId("reconcile-step-heading")).toHaveTextContent(
        /3’000/,
      );

      // Unmoved, the same answer writes the entry once.
      await fireEvent.press(
        view.getByText("home.reconcile.compare.seeOtherReasons"),
      );
      await fireEvent.press(
        view.getByText("home.reconcile.compare.noteIncome:3’000\u00a0CHF"),
      );
      expect(mockCreate.mutate).toHaveBeenCalledTimes(1);
      expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
        kind: "income",
        amount: 3000,
      });
    });

    it("notes nothing from the reasons once the step turned to suggestions, the gap unchanged", async () => {
      const { props, view: pending } = renderSheet({ realizedBalance: 900 });
      const view = await pending;
      await reachVerdict(view, "4000");
      await fireEvent.press(
        view.getByText("home.reconcile.compare.seeOtherReasons"),
      );

      // A 3 100 salary, still unchecked, comes in while the sheet is open.
      const salary: Transaction = {
        id: "t-salary",
        budgetId: "budget-1",
        budgetLineId: null,
        name: "Salaire",
        amount: 3100,
        kind: "income",
        transactionDate: "2026-11-18T10:00:00.000Z",
        checkedAt: null,
        createdAt: "2026-11-18T10:00:00.000Z",
        updatedAt: "2026-11-18T10:00:00.000Z",
      };
      await view.rerender(
        <ReconcileAccountsSheet
          {...props}
          month={{ ...props.month, transactions: [salary] }}
        />,
      );
      await fireEvent.press(
        view.getByText("home.reconcile.compare.noteIncome:3’100\u00a0CHF"),
      );

      expect(mockCreate.mutate).not.toHaveBeenCalled();
      expect(view.getAllByTestId("reconcile-suggestion")).toHaveLength(1);
    });
  });

  it("goes back to step 1 with one new « Je dois » row from the card question", async () => {
    const view = await renderSheet(PULPE).view;
    await reachVerdict(view, "1200");
    const addOwe = view.getByText("home.reconcile.accounts.addOwe");
    await tapTwiceInOneFrame(addOwe);

    expect(view.queryByTestId(STEP_2)).toBeNull();
    expect(view.getAllByLabelText(AMOUNT)).toHaveLength(2);
  });

  it("opens « À pointer » from « Voir les autres »", async () => {
    const { props, view: pending } = renderSheet(PULPE, [essence, refund]);
    const view = await pending;
    await reachVerdict(view, "950");
    await fireEvent.press(view.getByText("home.reconcile.compare.othersOne:1"));
    expect(props.onViewItemsToCheck).toHaveBeenCalledTimes(1);
    expect(captureEvent).not.toHaveBeenCalled();
  });
});

it("closes, writing nothing, once the screen no longer holds the month it opened on", async () => {
  const { props, view: pending } = renderSheet();
  const view = await pending;
  await reachVerdict(view, "1500");

  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);

  expect(props.onDismiss).toHaveBeenCalledTimes(1);
  expect(mockCreate.mutate).not.toHaveBeenCalled();
  expect(captureEvent).not.toHaveBeenCalled();
  expect(view.getByLabelText(AMOUNT).props.value).toBe("");
});

it("lets a write already out settle on its own month, then closes and hands the refusal over", async () => {
  const { props, view: pending } = renderSheet({ realizedBalance: 1600 });
  const view = await pending;
  await reachVerdict(view, "1500");
  await fireEvent.press(view.getByText(NOTE_EXPENSE));
  const [payload, callbacks] = mockCreate.mutate.mock.calls[0] as [
    Record<string, unknown>,
    { onSettled: () => void },
  ];
  expect(payload).toEqual(
    expect.objectContaining({ budgetId: "budget-1", amount: 100 }),
  );

  Object.assign(mockCreate, { isPending: true });
  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);
  expect(props.onDismiss).not.toHaveBeenCalled();

  Object.assign(mockCreate, { isPending: false, isError: true });
  await act(() => callbacks.onSettled());
  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);

  expect(props.onDismiss).toHaveBeenCalledTimes(1);
  expect(props.onRecordFailed).toHaveBeenCalledTimes(1);
  expect(props.onDismiss.mock.invocationCallOrder[0]).toBeLessThan(
    props.onRecordFailed.mock.invocationCallOrder[0],
  );
  expect(captureEvent).not.toHaveBeenCalled();
});

it("completes once when a write already out succeeds after the month went away", async () => {
  const { props, view: pending } = renderSheet({ realizedBalance: 1600 });
  const view = await pending;
  await reachVerdict(view, "1500");
  await fireEvent.press(view.getByText(NOTE_EXPENSE));
  const [, callbacks] = mockCreate.mutate.mock.calls[0] as [
    unknown,
    { onSuccess: () => void; onSettled: () => void },
  ];

  Object.assign(mockCreate, { isPending: true });
  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);
  Object.assign(mockCreate, { isPending: false });
  await act(() => {
    callbacks.onSuccess();
    callbacks.onSettled();
  });
  await view.rerender(<ReconcileAccountsSheet {...props} month={null} />);

  expect(captureEvent).toHaveBeenCalledTimes(1);
  expect(props.onRecorded).toHaveBeenCalledTimes(1);
  expect(props.onRecordFailed).not.toHaveBeenCalled();
});

describe("separated accounts (PUL-391)", () => {
  const STAMP = "2026-11-18T10:00:00.000Z";
  const dupont: Asset = {
    ...account("dupont", false),
    name: "Chantier Dupont",
    separatedFromBudget: true,
    latestValue: 20_000,
  };
  const commun: Asset = {
    ...dupont,
    id: "commun",
    name: "Compte commun",
    latestValue: 3000,
  };
  const carreleur: Transaction = {
    id: "t-carreleur",
    budgetId: "budget-1",
    budgetLineId: null,
    name: "Carreleur",
    amount: 3000,
    kind: "expense",
    transactionDate: STAMP,
    checkedAt: null,
    createdAt: STAMP,
    updatedAt: STAMP,
    accountId: "dupont",
  };
  const section = (
    accountId: string,
    transactions: Transaction[],
  ): SeparatedAccountMovements => ({
    accountId,
    accountName: "",
    budgetLines: [],
    transactions,
  });
  const offered = (...assets: Asset[]) =>
    offer({
      categories: [{ id: "type", name: "Comptes", total: 0 }],
      assets,
    });
  const QUESTION = "home.reconcile.accounts.separatedQuestion";
  const FIVE_THOUSAND = { realizedBalance: 5000 };

  // Midday: the comparison reads today to date its candidates.
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(2026, 10, 18, 12),
      doNotFake: [
        "nextTick",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
        "queueMicrotask",
        "performance",
        "requestAnimationFrame",
        "cancelAnimationFrame",
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  async function choose(
    view: Awaited<ReturnType<typeof renderSheet>["view"]>,
    ...ids: string[]
  ) {
    await fireEvent.press(view.getByTestId("reconcile-separated-choose"));
    for (const id of ids) {
      await fireEvent.press(view.getByTestId(`reconcile-separated-${id}`));
    }
    await fireEvent.press(view.getByTestId("reconcile-separated-done"));
  }

  it("is never a balance line, a prefilled row or an addable one, and is not unfollowed (CA1)", async () => {
    offered(account("a", true), { ...dupont, inPulpe: true });
    const view = await renderSheet(FIVE_THOUSAND).view;

    expect(view.getByText("Compte a")).toBeTruthy();
    expect(view.queryByText("Chantier Dupont")).toBeNull();
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    expect(view.queryByTestId("reconcile-add-asset-dupont")).toBeNull();
    await fireEvent.press(view.getAllByLabelText("scrim")[1]);
    await reachVerdict(view, "5000");
    await fireEvent.press(view.getByText("home.reconcile.compare.finish"));
    expect(mockFollow.mutate).not.toHaveBeenCalled();
  });

  it("asks only with the flag on and a separated account offered (CA2)", async () => {
    offer(null);
    mockNetWorth.data = {
      assets: [dupont],
      categories: [],
    } as unknown as NetWorth;
    expect((await renderSheet().view).queryByText(QUESTION)).toBeNull();

    offered(account("a", true));
    expect((await renderSheet().view).queryByText(QUESTION)).toBeNull();

    offered(
      account("a", true),
      { ...dupont, currency: "EUR" },
      {
        ...dupont,
        id: "old",
        archivedAt: "2026-01-01",
      },
      { ...dupont, id: "debt", direction: "owe" },
    );
    expect((await renderSheet().view).queryByText(QUESTION)).toBeNull();

    offered(account("a", true), dupont);
    expect((await renderSheet().view).getByText(QUESTION)).toBeTruthy();
  });

  it("steps the form aside for « Choisir », lists each account with its value, and names the chosen (CA7)", async () => {
    offered(dupont, commun);
    const view = await renderSheet().view;

    await fireEvent.press(view.getByTestId("reconcile-separated-choose"));
    expect(view.queryByLabelText(AMOUNT)).toBeNull();
    expect(view.getByText("Chantier Dupont")).toBeTruthy();
    expect(view.getByText(/20’000/)).toBeTruthy();
    await fireEvent.press(view.getByTestId("reconcile-separated-dupont"));
    await fireEvent.press(view.getByTestId("reconcile-separated-commun"));
    await fireEvent.press(view.getByTestId("reconcile-separated-commun"));
    await fireEvent.press(view.getByTestId("reconcile-separated-done"));

    expect(view.getByLabelText(AMOUNT)).toBeTruthy();
    expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
      "Chantier Dupont",
    );
  });

  it("shows the bank breakdown and finds no gap (CA3)", async () => {
    offered(dupont, commun);
    const view = await renderSheet(FIVE_THOUSAND).view;
    await choose(view, "dupont");
    await reachVerdict(view, "25000");

    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
    expect(view.getByText("home.reconcile.compare.atBank")).toBeTruthy();
    expect(
      view.getByText("home.reconcile.compare.deduction:Chantier Dupont"),
    ).toBeTruthy();
    expect(view.getByTestId("reconcile-matched")).toHaveTextContent(
      /25’000.*20’000.*5’000/,
    );
    expect(view.queryByText("home.reconcile.compare.onAccounts")).toBeNull();
  });

  it("moves the gap with a second chosen account, and back when it is dropped (CA4)", async () => {
    offered(dupont, commun);
    const view = await renderSheet(FIVE_THOUSAND).view;
    await choose(view, "dupont", "commun");
    await reachVerdict(view, "25000");
    expect(view.getByTestId("reconcile-step-heading")).toHaveTextContent(
      "home.reconcile.compare.less:3’000 CHF",
    );

    await fireEvent.press(view.getByLabelText("android-back"));
    await choose(view, "commun");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
  });

  it("keeps today's step with no account chosen", async () => {
    offered(dupont);
    const view = await renderSheet(FIVE_THOUSAND).view;
    await reachVerdict(view, "5000");

    expect(view.getByText("home.reconcile.compare.onAccounts")).toBeTruthy();
    expect(view.queryByText("home.reconcile.compare.atBank")).toBeNull();
  });

  it("proposes a chosen account's movement only, points it, and reads the values again (CA8, CA5)", async () => {
    const autre: Transaction = {
      ...carreleur,
      id: "t-autre",
      name: "Autre",
      accountId: "commun",
    };
    offered(dupont, commun);
    const sections = [
      section("dupont", [carreleur]),
      section("commun", [autre]),
    ];
    const { props, view: pending } = renderSheet(
      FIVE_THOUSAND,
      [],
      [],
      false,
      sections,
    );
    const view = await pending;
    await choose(view, "dupont");
    await reachVerdict(view, "22000");

    expect(view.getByText("Carreleur")).toBeTruthy();
    expect(view.queryByText("Autre")).toBeNull();

    mockNetWorth.refetch.mockClear();
    await fireEvent.press(view.getByText("Carreleur"));
    expect(mockToggle.mutateAsync).toHaveBeenCalledWith({
      source: "transaction",
      sourceId: "t-carreleur",
    });
    expect(mockNetWorth.refetch).toHaveBeenCalledTimes(1);

    // What the re-read brings: the account holds 3 000 less, the movement is checked.
    offered({ ...dupont, latestValue: 17_000 }, commun);
    await view.rerender(
      <ReconcileAccountsSheet
        {...props}
        month={{
          ...props.month,
          separatedAccounts: [
            section("dupont", [{ ...carreleur, checkedAt: STAMP }]),
            section("commun", [autre]),
          ],
        }}
      />,
    );
    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
    expect(view.getByTestId("reconcile-matched")).toHaveTextContent(/17’000/);
  });

  it("reads the values again after a pointing with none chosen, for « Oui, le retirer »", async () => {
    const plain: Transaction = {
      ...carreleur,
      id: "t-plain",
      name: "Essence",
      amount: 60,
      accountId: undefined,
    };
    offered(dupont);
    const view = await renderSheet(FIVE_THOUSAND, [plain]).view;
    await reachVerdict(view, "4940");

    mockNetWorth.refetch.mockClear();
    await fireEvent.press(view.getByText("Essence"));
    expect(mockToggle.mutateAsync).toHaveBeenCalled();
    expect(mockNetWorth.refetch).toHaveBeenCalledTimes(1);
  });

  it("lets no gap be noted while the re-read on choosing is pending", async () => {
    offered(dupont);
    const view = await renderSheet(FIVE_THOUSAND, [], [], false, [
      section("dupont", [carreleur]),
    ]).view;
    let settle: (value: { isError: boolean }) => void = () => {};
    mockNetWorth.refetch.mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await choose(view, "dupont");
    await reachVerdict(view, "22000");
    await fireEvent.press(
      view.getByText("home.reconcile.compare.noExpenseMatches"),
    );
    expect(view.queryByText(NOTE_EXPENSE)).toBeNull();

    await act(async () => settle({ isError: false }));
    await fireEvent.press(
      view.getByText("home.reconcile.compare.noExpenseMatches"),
    );
    expect(view.getByText(NOTE_EXPENSE)).toBeTruthy();
  });

  it("starts no second read when « Choisir » closes while one is out", async () => {
    offered(dupont);
    const view = await renderSheet(FIVE_THOUSAND).view;
    mockNetWorth.refetch.mockClear();
    let settle: (value: { isError: boolean }) => void = () => {};
    mockNetWorth.refetch.mockReturnValueOnce(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    await choose(view, "dupont");
    await choose(view);

    expect(mockNetWorth.refetch).toHaveBeenCalledTimes(1);
    await act(async () => settle({ isError: false }));
  });

  describe("when the values cannot be read again", () => {
    const STALE = "home.reconcile.compare.separatedStale";
    const RETRY = "home.reconcile.compare.separatedRetry";

    async function pointCarreleur() {
      offered(dupont);
      const view = await renderSheet(FIVE_THOUSAND, [], [], false, [
        section("dupont", [carreleur]),
      ]).view;
      await choose(view, "dupont");
      await reachVerdict(view, "22000");
      mockNetWorth.refetch.mockClear();
      mockNetWorth.refetch.mockResolvedValueOnce({ isError: true });
      await fireEvent.press(view.getByText("Carreleur"));
      return view;
    }

    async function dismissToNote(
      view: Awaited<ReturnType<typeof renderSheet>["view"]>,
    ) {
      await fireEvent.press(
        view.getByText("home.reconcile.compare.noExpenseMatches"),
      );
      return view.getByText(NOTE_EXPENSE);
    }

    it("says so, keeps « Noter l'écart » off, and a retry that reads clears it", async () => {
      const view = await pointCarreleur();
      expect(view.getByText(STALE)).toBeTruthy();
      const note = await dismissToNote(view);
      expect(note.parent).toHaveProp("accessibilityState", {
        busy: false,
        disabled: true,
      });
      await fireEvent.press(note);
      expect(mockCreate.mutate).not.toHaveBeenCalled();

      await fireEvent.press(view.getByText(RETRY));
      expect(mockNetWorth.refetch).toHaveBeenCalledTimes(2);
      expect(view.queryByText(STALE)).toBeNull();
      await fireEvent.press(view.getByText(NOTE_EXPENSE));
      expect(mockCreate.mutate).toHaveBeenCalledTimes(1);
    });

    it("warns when the opening read failed, and a retry that reads clears it", async () => {
      offered(dupont);
      mockNetWorth.isError = true;
      const { props, view: pending } = renderSheet(
        FIVE_THOUSAND,
        [],
        [],
        false,
        [section("dupont", [carreleur])],
      );
      const view = await pending;
      await choose(view, "dupont");
      await reachVerdict(view, "22000");
      expect(view.getByText(STALE)).toBeTruthy();

      await fireEvent.press(view.getByText(RETRY));
      // The read succeeded: react-query clears `isError` and renders again.
      mockNetWorth.isError = false;
      await view.rerender(<ReconcileAccountsSheet {...props} />);
      expect(view.queryByText(STALE)).toBeNull();
    });

    it("hides the failure while nothing is chosen, and shows it again when the re-read on choosing fails", async () => {
      const view = await pointCarreleur();
      expect(view.getByText(STALE)).toBeTruthy();

      // Nothing chosen: no stale value to warn about.
      await fireEvent.press(view.getByLabelText("android-back"));
      await choose(view, "dupont");
      await reachVerdict(view, "22000");
      expect(view.queryByText(STALE)).toBeNull();
      // Choosing again: the re-read on choosing fails too, so the warning is back.
      mockNetWorth.refetch.mockResolvedValueOnce({ isError: true });
      await fireEvent.press(view.getByLabelText("android-back"));
      await choose(view, "dupont");
      await reachVerdict(view, "22000");
      expect(view.getByText(STALE)).toBeTruthy();
    });

    it("warns once a typed balance chooses the account, after the read of a pointing made with none chosen failed", async () => {
      const pro = { ...account("pro", true), latestValue: 5000 };
      offered(pro, { ...dupont, holdingAccountId: "pro" });
      const plain: Transaction = {
        ...carreleur,
        id: "t-plain",
        name: "Essence",
        amount: 60,
        accountId: undefined,
      };
      const view = await renderSheet(FIVE_THOUSAND, [plain]).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "4940");
      await choose(view, "dupont");
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
      mockNetWorth.refetch.mockResolvedValueOnce({ isError: true });
      await fireEvent.press(view.getByText("Essence"));
      expect(view.queryByText(STALE)).toBeNull();

      // Typing the balance again chooses the held account without a read: only the failure blocks the gap.
      await fireEvent.press(view.getByLabelText("android-back"));
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "");
      await reachVerdict(view, "4940");
      expect(view.getByText(STALE)).toBeTruthy();
    });

    it("forgets the failure once the sheet closes, so the next opening can note the gap", async () => {
      const pro = { ...account("pro", true), latestValue: 5000 };
      offered(pro, { ...dupont, holdingAccountId: "pro" });
      const { props, view: pending } = renderSheet(
        FIVE_THOUSAND,
        [],
        [],
        false,
        [section("dupont", [carreleur])],
      );
      const view = await pending;
      await reachVerdict(view, "22000");
      mockNetWorth.refetch.mockResolvedValueOnce({ isError: true });
      await fireEvent.press(view.getByText("Carreleur"));
      expect(view.getByText(STALE)).toBeTruthy();

      await fireEvent.press(view.getByLabelText("scrim"));
      expect(props.onDismiss).toHaveBeenCalledTimes(1);
      await view.rerender(
        <ReconcileAccountsSheet {...props} isVisible={false} />,
      );
      await view.rerender(<ReconcileAccountsSheet {...props} />);
      // The balance line chooses the held account again, without a new read.
      await reachVerdict(view, "22000");
      expect(
        view.getByText("home.reconcile.compare.deduction:Chantier Dupont"),
      ).toBeTruthy();
      expect(view.queryByText(STALE)).toBeNull();
    });
  });

  it("forgets the earlier months read when the sheet closes", async () => {
    const { props, view: pending } = renderSheet(FIVE_THOUSAND);
    const view = await pending;
    await fireEvent.press(view.getByLabelText("scrim"));
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(mockEarlier.clear).toHaveBeenCalled();
  });

  it("reads the values again when an account is chosen, for a pointing done before (CA5)", async () => {
    offered(dupont);
    const view = await renderSheet(FIVE_THOUSAND, [], [], false, [
      section("dupont", [carreleur]),
    ]).view;
    mockNetWorth.refetch.mockClear();
    await fireEvent.press(view.getByTestId("reconcile-separated-choose"));
    await fireEvent.press(view.getByTestId("reconcile-separated-dupont"));
    expect(mockNetWorth.refetch).not.toHaveBeenCalled();
    await fireEvent.press(view.getByTestId("reconcile-separated-done"));
    expect(mockNetWorth.refetch).toHaveBeenCalledTimes(1);

    // Choosing nothing reads nothing.
    mockNetWorth.refetch.mockClear();
    await fireEvent.press(view.getByTestId("reconcile-separated-choose"));
    await fireEvent.press(view.getByTestId("reconcile-separated-dupont"));
    await fireEvent.press(view.getByTestId("reconcile-separated-done"));
    expect(mockNetWorth.refetch).not.toHaveBeenCalled();
  });

  it("follows no chosen account, and starts the next comparison with none (CA6)", async () => {
    offered(dupont);
    const { props, view: pending } = renderSheet(FIVE_THOUSAND);
    const view = await pending;
    await choose(view, "dupont");
    await reachVerdict(view, "25000");
    await fireEvent.press(view.getByText("home.reconcile.compare.finish"));

    expect(mockFollow.mutate).not.toHaveBeenCalled();
    await view.rerender(<ReconcileAccountsSheet {...props} />);
    expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
  });

  it("gives the choice back to the comparison the lock interrupted, to no other (CA6)", async () => {
    offered(dupont);
    const { props, view: pending } = renderSheet();
    const view = await pending;
    await choose(view, "dupont");

    mockVaultStatus = "locked";
    await view.unmount();
    mockVaultStatus = "unlocked";
    const reopened = await renderSheet().view;
    expect(
      reopened.getByTestId("reconcile-separated-chosen"),
    ).toHaveTextContent("Chantier Dupont");

    await fireEvent.press(reopened.getByLabelText("scrim"));
    await reopened.rerender(<ReconcileAccountsSheet {...props} />);
    expect(reopened.queryByTestId("reconcile-separated-chosen")).toBeNull();
  });

  it("drops a chosen account that is no longer offered when the values are read again", async () => {
    offered(dupont);
    const { props, view: pending } = renderSheet(FIVE_THOUSAND);
    const view = await pending;
    await choose(view, "dupont");

    offered();
    await view.rerender(<ReconcileAccountsSheet {...props} />);
    expect(view.queryByText(QUESTION)).toBeNull();
    await reachVerdict(view, "5000");
    expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
    expect(view.queryByText("home.reconcile.compare.atBank")).toBeNull();
  });

  describe("the account that holds separated money (PUL-388)", () => {
    const pro = { ...account("pro", true), latestValue: 5000 };
    const held = { ...dupont, holdingAccountId: "pro" };

    it("chooses the accounts held by a balance line once its amount reads, and unchooses them when it is cleared (A)", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();

      await reachVerdict(view, "25000");
      expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
      expect(view.queryByTestId("reconcile-gap-match")).toBeNull();
    });

    it("does not choose what an empty balance line holds when another one is typed", async () => {
      offered(pro, account("revolut", true), held);
      const view = await renderSheet(FIVE_THOUSAND).view;

      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[1], "200");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
    });

    it("keeps what was chosen by hand while the amount changes to another valid one (R3)", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toBeTruthy();
      await choose(view, "dupont");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25001");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
    });

    it("chooses what the line holds again once its amount is cleared and typed anew", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      await choose(view, "dupont");

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "");
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );
    });

    it("chooses a separated account checked by hand together with what a line holds when it is typed (R1)", async () => {
      offered(pro, held, commun);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await choose(view, "commun");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Compte commun",
      );

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "22000");
      const chosen = view.getByTestId("reconcile-separated-chosen");
      expect(chosen).toHaveTextContent(/Chantier Dupont/);
      expect(chosen).toHaveTextContent(/Compte commun/);
    });

    it("unchooses what a removed line held even after « Oui, le retirer », and finds no gap (R2)", async () => {
      const courant = { ...account("courant", true), name: "Compte courant" };
      offered(pro, courant, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[0], "25000");
      await choose(view, "dupont");
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
      expect(view.getByTestId("reconcile-gap-match")).toBeTruthy();
      await fireEvent.press(
        view.getByText("home.reconcile.compare.gapMatchesTake"),
      );
      expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();

      await fireEvent.press(view.getByLabelText("android-back"));
      await fireEvent.press(
        view.getByLabelText("home.reconcile.accounts.remove:Compte pro"),
      );
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "5000");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

      expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
      expect(view.queryByText(/noteExpense/)).toBeNull();
      expect(view.queryByTestId("reconcile-gap-match")).toBeNull();
    });

    it("chooses what a line holds when it is typed and unchooses it when cleared (R4)", async () => {
      offered(pro, account("revolut", true), held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[1], "200");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();

      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[0], "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[0], "");
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
    });

    it("opening « Choisir » and confirming without a change changes nothing", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await choose(view);

      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );
    });

    it("leaves unchosen an account whose holder is no balance line, or that holds nothing", async () => {
      offered(pro, dupont, { ...commun, holdingAccountId: "elsewhere" });
      const view = await renderSheet(FIVE_THOUSAND).view;

      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
    });

    it("drops what a removed line held, and takes it back with the line once typed", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toBeTruthy();

      await fireEvent.press(
        view.getByLabelText("home.reconcile.accounts.remove:Compte pro"),
      );
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();

      await fireEvent.press(
        view.getByText("home.reconcile.accounts.addAccount"),
      );
      await fireEvent.press(view.getByTestId("reconcile-add-asset-pro"));
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );
    });

    it("gives a draft its own chosen set back as is, never the seed", async () => {
      offered(pro, held);
      keepReconcileDraft({
        budgetId: "budget-1",
        rows: [{ ...assetRowOf(pro), amountText: "25000" }],
        chosenIds: [],
        unchosenIds: ["dupont"],
      });
      const view = await renderSheet(FIVE_THOUSAND).view;
      expect(view.queryByTestId("reconcile-separated-chosen")).toBeNull();
    });

    it("gives a draft's chosen account back as is", async () => {
      offered(pro, held);
      keepReconcileDraft({
        budgetId: "budget-1",
        rows: [assetRowOf(pro)],
        chosenIds: ["dupont"],
        unchosenIds: [],
      });
      const view = await renderSheet(FIVE_THOUSAND).view;
      expect(view.getByTestId("reconcile-separated-chosen")).toHaveTextContent(
        "Chantier Dupont",
      );
    });

    it("gives the choices made by hand back after the lock even when the accounts are read only after the restore", async () => {
      offered(pro, held, commun);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      await choose(view, "dupont", "commun");
      mockVaultStatus = "locked";
      await view.unmount();

      mockVaultStatus = "unlocked";
      // Flag on, nothing came back: the restore finds no separated account.
      offer(undefined);
      mockNetWorth.isFetching = false;
      const { props, view: pending } = renderSheet(FIVE_THOUSAND);
      const reopened = await pending;
      expect(reopened.getByLabelText(AMOUNT).props.value).toBe("25000");

      offered(pro, held, commun);
      await reopened.rerender(<ReconcileAccountsSheet {...props} />);
      expect(
        reopened.getByTestId("reconcile-separated-chosen"),
      ).toHaveTextContent("Compte commun");
    });

    it("keeps the restored choices through a second lock before the accounts are read", async () => {
      keepReconcileDraft({
        budgetId: "budget-1",
        rows: [{ ...assetRowOf(pro), amountText: "25000" }],
        chosenIds: ["commun"],
        unchosenIds: ["dupont"],
      });
      // Flag on, nothing came back: both restores find no separated account.
      offer(undefined);
      mockNetWorth.isFetching = false;
      const first = await renderSheet(FIVE_THOUSAND).view;
      mockVaultStatus = "locked";
      await first.unmount();

      mockVaultStatus = "unlocked";
      const { props, view: pending } = renderSheet(FIVE_THOUSAND);
      const reopened = await pending;
      offered(pro, held, commun);
      await reopened.rerender(<ReconcileAccountsSheet {...props} />);
      expect(
        reopened.getByTestId("reconcile-separated-chosen"),
      ).toHaveTextContent("Compte commun");
    });

    it("asks whether the money is on the account when the gap is its value, and removes it on « Oui » (C)", async () => {
      offered(pro, held);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getByLabelText(AMOUNT), "25000");
      await choose(view, "dupont");
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

      expect(view.getByTestId("reconcile-gap-match")).toHaveTextContent(
        /gapMatchesOne:Chantier Dupont\|20’000\sCHF/,
      );
      mockNetWorth.refetch.mockClear();
      await fireEvent.press(
        view.getByText("home.reconcile.compare.gapMatchesTake"),
      );

      expect(mockNetWorth.refetch).toHaveBeenCalledTimes(1);
      expect(view.getByText("home.reconcile.compare.matched")).toBeTruthy();
      expect(view.queryByTestId("reconcile-gap-match")).toBeNull();
    });

    it("words the question for one account when only one balance line is typed", async () => {
      offered(pro, account("other", true), held);
      keepReconcileDraft({
        budgetId: "budget-1",
        rows: [assetRowOf(pro), assetRowOf(account("other", true), 1)],
        chosenIds: [],
        unchosenIds: ["dupont"],
      });
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[0], "25000");
      await choose(view, "dupont");
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

      expect(view.getByTestId("reconcile-gap-match")).toHaveTextContent(
        /gapMatchesOne:/,
      );
    });

    it("words the question for several balance lines", async () => {
      offered(pro, account("other", true), held);
      keepReconcileDraft({
        budgetId: "budget-1",
        rows: [assetRowOf(pro), assetRowOf(account("other", true), 1)],
        chosenIds: [],
        unchosenIds: ["dupont"],
      });
      const view = await renderSheet(FIVE_THOUSAND).view;
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[0], "25000");
      await fireEvent.changeText(view.getAllByLabelText(AMOUNT)[1], "0");
      await choose(view, "dupont");
      await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));

      expect(view.getByTestId("reconcile-gap-match")).toHaveTextContent(
        /gapMatchesMany:Chantier Dupont\|20’000\sCHF/,
      );
    });
  });

  describe("the earlier months of a chosen account (PUL-388 D)", () => {
    const earlierMonth = (
      month: number,
      year: number,
      transactions: Transaction[],
    ): EarlierSeparatedMonth => ({
      budgetId: "00000000-0000-4000-8000-0000000000b0",
      month,
      year,
      separatedAccounts: [section("dupont", transactions)],
    });
    const october = { ...carreleur, id: "t-october" };

    async function openWithEarlier(months: EarlierSeparatedMonth[]) {
      mockEarlier.months = months;
      offered(dupont);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await choose(view, "dupont");
      // 22 000 at the bank, 20 000 of it Dupont's: 2 000 for the budget against 5 000 pointed.
      await reachVerdict(view, "22000");
      return view;
    }

    it("reads them only while the sheet is open and an account is offered", async () => {
      offer(null);
      await renderSheet().view;
      expect(mockEarlierEnabled).toHaveBeenLastCalledWith("budget-1", false);

      offered(dupont);
      const { props, view: pending } = renderSheet();
      const view = await pending;
      expect(mockEarlierEnabled).toHaveBeenLastCalledWith("budget-1", true);

      await view.rerender(
        <ReconcileAccountsSheet {...props} isVisible={false} />,
      );
      expect(mockEarlierEnabled).toHaveBeenLastCalledWith("budget-1", false);
    });

    it("proposes the earlier movement with its month, and points it by its id", async () => {
      const view = await openWithEarlier([earlierMonth(10, 2026, [october])]);

      expect(
        view.getByText("home.reconcile.compare.earlierRow:Carreleur|octobre"),
      ).toBeTruthy();
      await fireEvent.press(view.getByTestId("reconcile-suggestion"));

      expect(mockToggle.mutateAsync).toHaveBeenCalledWith({
        source: "transaction",
        sourceId: "t-october",
      });
      expect(mockEarlier.reread).toHaveBeenCalledTimes(1);
      // Gone at once, whatever the re-read brings back.
      expect(view.queryByTestId("reconcile-suggestion")).toBeNull();
    });

    it("adds the year when it is not the compared month's", async () => {
      const view = await openWithEarlier([earlierMonth(10, 2025, [october])]);

      expect(
        view.getByText(
          "home.reconcile.compare.earlierRow:Carreleur|octobre 2025",
        ),
      ).toBeTruthy();
    });

    it("keeps a refused pointing in the list", async () => {
      mockToggle.mutateAsync.mockRejectedValueOnce(new Error("refused"));
      const view = await openWithEarlier([earlierMonth(10, 2026, [october])]);

      await fireEvent.press(view.getByTestId("reconcile-suggestion"));

      expect(view.getByTestId("reconcile-suggestion")).toBeTruthy();
    });

    it("offers nothing from an account that is not chosen", async () => {
      mockEarlier.months = [earlierMonth(10, 2026, [october])];
      offered(dupont);
      const view = await renderSheet(FIVE_THOUSAND).view;
      await reachVerdict(view, "2000");

      expect(view.queryByText(/earlierRow/)).toBeNull();
    });
  });

  it("says so when following the accounts fails (CA9)", async () => {
    mockFollow.isError = true;
    const view = await renderSheet().view;

    expect(view.getByTestId("reconcile-follow-error-notice")).toHaveTextContent(
      "home.reconcile.followFailed",
    );
  });
});

describe("the message about the accounts' values (PUL-394 CA8)", () => {
  const BALANCE = AMOUNT;
  const WITHOUT_DEFAULT = "home.reconcile.valuesNotice.withoutDefault";
  const WITH_DEFAULT = "home.reconcile.valuesNotice.withDefault";
  const DONE = "home.reconcile.valuesNotice.done";
  const FINISH = "home.reconcile.compare.finish";
  const linked = (...assets: Asset[]): LinkedAccounts => ({
    categories: [{ id: "type", name: "Comptes", total: 0 }],
    assets,
  });
  const completed = () =>
    jest
      .mocked(captureEvent)
      .mock.calls.filter(
        ([event]) => event === "account_reconciliation_completed",
      );

  beforeEach(() => {
    mockSeenNotice = false;
  });

  /** Compte a, followed before this comparison, leaves for b: the follow plan has a write. */
  async function endWithFollowedAccount() {
    offer(linked(account("a", true), account("b", false)));
    const { props, view: pending } = renderSheet({ realizedBalance: 4200 });
    const view = await pending;
    await fireEvent.press(
      view.getByLabelText("home.reconcile.accounts.remove:Compte a"),
    );
    await fireEvent.press(view.getByText("home.reconcile.accounts.addAccount"));
    await fireEvent.press(view.getByTestId("reconcile-add-asset-b"));
    await fireEvent.changeText(view.getByLabelText(BALANCE), "4200");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText(FINISH));
    return { props, view };
  }

  it("says it once after the first comparison that had a followed account, and leaves on « Compris »", async () => {
    const { props, view } = await endWithFollowedAccount();

    expect(view.getByText(WITHOUT_DEFAULT)).toBeTruthy();
    expect(view.getByText("home.reconcile.title")).toBeTruthy();
    expect(view.queryByTestId(STEP_2)).toBeNull();
    expect(props.onDismiss).not.toHaveBeenCalled();
    expect(mockFollow.mutate).toHaveBeenCalledTimes(1);
    expect(completed()).toHaveLength(1);
    expect(mockMarkNoticeSeen).toHaveBeenCalledTimes(1);

    await fireEvent.press(view.getByText(DONE));

    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(props.onRecorded).not.toHaveBeenCalled();
    expect(mockFollow.mutate).toHaveBeenCalledTimes(1);
    expect(completed()).toHaveLength(1);
  });

  it("holds « Écart noté » back until « Compris » when an adjustment was written", async () => {
    offer(linked(account("a", true)));
    const { props, view: pending } = renderSheet({ realizedBalance: 4200 });
    const view = await pending;
    await fireEvent.changeText(view.getByLabelText(BALANCE), "4220");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText(NOTE_INCOME));
    await act(() => mockCreate.mutate.mock.calls[0][1].onSuccess());

    expect(view.getByText(WITHOUT_DEFAULT)).toBeTruthy();
    expect(props.onRecorded).not.toHaveBeenCalled();

    await fireEvent.press(view.getByText(DONE));

    expect(props.onRecorded).toHaveBeenCalledTimes(1);
    expect(props.onDismiss).not.toHaveBeenCalled();
  });

  it("is also left by the scrim or back, as « Compris »", async () => {
    const { props, view } = await endWithFollowedAccount();

    await fireEvent.press(view.getByLabelText("android-back"));

    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps nothing when the vault locks on the message's page", async () => {
    const { view } = await endWithFollowedAccount();
    expect(view.getByText(WITHOUT_DEFAULT)).toBeTruthy();

    mockVaultStatus = "locked";
    await view.unmount();

    expect(pendingReconcileResume()).toBeNull();
  });

  it("forgets the draft of an earlier lock when the comparison ends on the message", async () => {
    keepReconcileDraft({
      budgetId: "budget-1",
      rows: [
        {
          id: 0,
          label: "Compte a",
          amountText: "1500",
          side: "own",
          account: { kind: "asset", id: "a" },
        },
      ],
      chosenIds: [],
      unchosenIds: [],
    });
    const { view } = await endWithFollowedAccount();

    mockVaultStatus = "locked";
    await view.unmount();

    expect(pendingReconcileResume()).toBeNull();
  });

  it("names « un mouvement où tu as choisi un compte » unless a default account is set", async () => {
    mockDefaultAccountId = "a";
    const { view } = await endWithFollowedAccount();

    expect(view.getByText(WITH_DEFAULT)).toBeTruthy();
    expect(view.queryByText(WITHOUT_DEFAULT)).toBeNull();
  });

  it("shows nothing and marks it seen when no account was followed before", async () => {
    offer(linked(account("a", false)));
    const { props, view: pending } = renderSheet({ realizedBalance: 4200 });
    const view = await pending;
    await fireEvent.changeText(view.getByLabelText(BALANCE), "4200");
    await fireEvent.press(view.getByText("home.reconcile.accounts.compare"));
    await fireEvent.press(view.getByText(FINISH));

    expect(view.queryByText(WITHOUT_DEFAULT)).toBeNull();
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(mockMarkNoticeSeen).toHaveBeenCalledTimes(1);
  });

  it("shows nothing and marks nothing with Mon patrimoine off: the accounts were not read", async () => {
    offer(null);
    const { props, view: pending } = renderSheet(REALIZED_LEVEL);
    const view = await pending;
    await reachVerdict(view, "1500");
    await fireEvent.press(view.getByText(FINISH));

    expect(view.queryByText(WITHOUT_DEFAULT)).toBeNull();
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(mockMarkNoticeSeen).not.toHaveBeenCalled();
  });

  it("ends as it always did once seen", async () => {
    mockSeenNotice = true;
    const { props, view } = await endWithFollowedAccount();

    expect(view.queryByText(WITHOUT_DEFAULT)).toBeNull();
    expect(props.onDismiss).toHaveBeenCalledTimes(1);
    expect(mockMarkNoticeSeen).not.toHaveBeenCalled();
  });
});
