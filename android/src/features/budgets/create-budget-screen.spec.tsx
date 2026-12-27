import { act, fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";

import CreateBudgetScreen from "@/app/(main)/budget/create";
import { formatAmount } from "@/core/ui/amount-format";

const mockBudgets = {
  data: [] as { month: number; year: number }[],
  isPending: false,
  isError: false,
  refetch: jest.fn(),
};
const mockTemplates = {
  data: [] as { id: string; name: string; isDefault: boolean }[],
  isPending: false,
  isError: false,
  refetch: jest.fn(),
};
const mockSettings = {
  data: { payDayOfMonth: null },
  isPending: false,
  isError: false,
  refetch: jest.fn(),
};
let mockParams: { month?: string; year?: string } = {};
const mockCreate = { mutate: jest.fn(), isPending: false, isError: false };

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    dismissTo: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: () => mockParams,
  // The form was opened from the Budgets tab, left focused under it.
  useNavigation: () => ({
    getState: () => ({
      routes: [
        {
          name: "(tabs)",
          state: {
            index: 1,
            routes: [{ name: "(home)" }, { name: "(budgets)" }],
          },
        },
        { name: "budget/create" },
      ],
    }),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: jest.requireActual("react-native").View,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "de", t: (key: string) => key }),
}));
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => false,
}));
jest.mock("@/core/ui/date-format", () => ({
  elidedKey: (key: string) => key,
  formatMonthLabel: (month: number, year: number, locale: string) =>
    locale === "de" ? `${year}-${month}` : "another language",
  formatMonthName: (month: number, year: number) => `${year}-${month}`,
  formatDayMonthShort: () => "d",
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
      <Pressable onPress={onPress}>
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
        accessibilityLabel,
      }: {
        onPress: () => void;
        accessibilityLabel: string;
      }) => (
        <Pressable accessibilityLabel={accessibilityLabel} onPress={onPress} />
      ),
      Content: ({ title }: { title: string }) => <Text>{title}</Text>,
    },
    Button: ({
      children,
      onPress,
      disabled,
    }: {
      children: React.ReactNode;
      onPress: () => void;
      disabled?: boolean;
    }) => (
      <Pressable onPress={onPress} disabled={disabled}>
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
        surfaceVariant: "white",
        primary: "blue",
      },
    }),
  };
});
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetList: () => mockBudgets,
}));
let mockSummaries = new Map<string, { available: number; lineCount: number }>();
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => mockTemplates,
  useTemplateSummaries: () => mockSummaries,
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/budgets/create-budget-mutation", () => ({
  useCreateBudget: () => mockCreate,
}));

beforeEach(() => {
  mockParams = {};
  mockSummaries = new Map();
  jest.clearAllMocks();
  Object.assign(mockBudgets, { data: [], isPending: false, isError: false });
  Object.assign(mockTemplates, { data: [], isPending: false, isError: false });
  Object.assign(mockSettings, {
    data: { payDayOfMonth: null },
    isPending: false,
    isError: false,
  });
  Object.assign(mockCreate, { isPending: false, isError: false });
});

it("renders loading and retries every failed prerequisite", async () => {
  mockBudgets.isPending = true;
  const view = await render(<CreateBudgetScreen />);
  expect(view.getByText("common.loading")).toBeTruthy();

  Object.assign(mockBudgets, {
    data: undefined,
    isPending: false,
    isError: true,
  });
  await view.rerender(<CreateBudgetScreen />);
  await fireEvent.press(view.getByText("common.retry"));
  expect(mockBudgets.refetch).toHaveBeenCalledTimes(1);
  expect(mockTemplates.refetch).toHaveBeenCalledTimes(1);
  expect(mockSettings.refetch).toHaveBeenCalledTimes(1);
});

it("keeps the form when a refresh of the months it has fails", async () => {
  Object.assign(mockBudgets, { data: [], isError: true });
  mockTemplates.data = [{ id: "template-1", name: "Simple", isDefault: true }];
  const view = await render(<CreateBudgetScreen />);

  expect(view.getByText("budgets.create.month")).toBeTruthy();
});

const isChosen = (view: Awaited<ReturnType<typeof render>>, name: string) =>
  view.getByText(name).parent?.parent?.props.accessibilityState?.selected;

it("offers no month that already has a budget, chooses the default template and opens the result", async () => {
  const now = new Date();
  mockBudgets.data = [{ month: now.getMonth() + 1, year: now.getFullYear() }];
  mockTemplates.data = [
    { id: "template-1", name: "Simple", isDefault: false },
    { id: "template-2", name: "Default", isDefault: true },
  ];
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const view = await render(<CreateBudgetScreen />);
  expect(isChosen(view, "Default")).toBe(true);
  expect(isChosen(view, "Simple")).toBe(false);

  await fireEvent.press(view.getByText("budgets.create.month"));
  expect(
    view.queryByText(`${now.getFullYear()}-${now.getMonth() + 1}`),
  ).toBeNull();
  expect(
    view.getByText(`${next.getFullYear()}-${next.getMonth() + 1}`),
  ).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.create.submit"));

  expect(mockCreate.mutate).toHaveBeenCalledWith(
    {
      month: next.getMonth() + 1,
      year: next.getFullYear(),
      description: `${next.getFullYear()}-${next.getMonth() + 1}`,
      templateId: "template-2",
    },
    expect.any(Object),
  );
  const callbacks = mockCreate.mutate.mock.calls[0][1] as {
    onSuccess: (budget: { id: string }) => void;
  };
  await act(() => callbacks.onSuccess({ id: "budget-created" }));
  // Closed, then the month opened in the tab the form came from: `replace`
  // would mint a second tabs navigator.
  expect(router.back).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith("/(budgets)/budget/budget-created");
  expect(router.replace).not.toHaveBeenCalled();
});

it("uses the selected period and template while keeping mutation errors recoverable", async () => {
  const now = new Date();
  mockTemplates.data = [
    { id: "template-1", name: "Simple", isDefault: false },
    { id: "template-2", name: "Default", isDefault: true },
  ];
  mockCreate.isError = true;
  const selected = new Date(now.getFullYear(), now.getMonth() + 2, 1);
  const view = await render(<CreateBudgetScreen />);
  await fireEvent.press(view.getByText("budgets.create.month"));
  await fireEvent.press(
    view.getByText(`${selected.getFullYear()}-${selected.getMonth() + 1}`),
  );
  await fireEvent.press(view.getByText("Simple"));
  expect(view.getByText("budgets.create.error")).toBeTruthy();
  expect(isChosen(view, "Simple")).toBe(true);
  await fireEvent.press(view.getByText("budgets.create.submit"));

  expect(mockCreate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      month: selected.getMonth() + 1,
      templateId: "template-1",
    }),
    expect.anything(),
  );
});

it("says what each model leaves to spend and what the new month starts with", async () => {
  mockTemplates.data = [
    { id: "template-1", name: "Simple", isDefault: true },
    { id: "template-2", name: "Été", isDefault: false },
  ];
  mockSummaries = new Map([
    ["template-1", { available: 1217.2, lineCount: 11 }],
    ["template-2", { available: 1062, lineCount: 12 }],
  ]);
  const view = await render(<CreateBudgetScreen />);

  // The row and the impact block both name the chosen model's figure.
  expect(view.getAllByText(formatAmount(1217.2, "CHF"))).toHaveLength(2);
  expect(view.getByText(formatAmount(1062, "CHF"))).toBeTruthy();
  expect(view.getByText(/budgets\.create\.impactTitle/)).toBeTruthy();

  await fireEvent.press(view.getByText("Été"));
  expect(view.getAllByText(formatAmount(1062, "CHF"))).toHaveLength(2);
});

/**
 * This screen is pushed over the tabs: `replace` would stack a second tabs
 * navigator on the (main) stack, and back would walk through both.
 */
it("pops back to the existing tabs when there is no template to create from", async () => {
  const view = await render(<CreateBudgetScreen />);

  expect(view.getByText("budgets.create.noTemplatesTitle")).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.create.viewTemplates"));

  expect(router.dismissTo).toHaveBeenCalledWith("/templates");
  expect(router.replace).not.toHaveBeenCalled();
});

it("opens on the month a list row asked for, even past the first few", async () => {
  const now = new Date();
  const far = new Date(now.getFullYear(), now.getMonth() + 6, 1);
  mockParams = {
    month: String(far.getMonth() + 1),
    year: String(far.getFullYear()),
  };
  mockTemplates.data = [{ id: "template-1", name: "Simple", isDefault: true }];
  const view = await render(<CreateBudgetScreen />);

  await fireEvent.press(view.getByText("budgets.create.submit"));

  expect(mockCreate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      month: far.getMonth() + 1,
      year: far.getFullYear(),
    }),
    expect.anything(),
  );
});
