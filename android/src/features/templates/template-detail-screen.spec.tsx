import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import type { BudgetTemplate, TemplateLine } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import TemplateDetailScreen from "@/app/(main)/(tabs)/(templates)/template/[id]";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

import * as api from "./template-api";

const mockSettings = {
  data: { currency: "CHF", payDayOfMonth: null },
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
const mockBudgetDetails = jest.fn((_id: string | null) => ({
  data: undefined,
}));

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: "model-1" }),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${Object.values(params).join("|")}`,
  }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: { all: ["budgets"] },
  useBudgetDetails: (id: string | null) => mockBudgetDetails(id),
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  goalKeys: { all: ["goals"] },
  useSavingsGoals: () => ({ data: [{ id: "goal-1" }] }),
}));
// Paper's Menu animates and measures; only its entries matter here.
jest.mock("@/core/ui/menu", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const Menu = (props: {
    visible: boolean;
    anchor: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <View>
      {props.anchor}
      {props.visible ? props.children : null}
    </View>
  );
  Menu.Item = function Item(props: { title: string; onPress: () => void }) {
    return (
      <Pressable onPress={props.onPress}>
        <Text>{props.title}</Text>
      </Pressable>
    );
  };
  return { Menu };
});
jest.mock("./template-api", () => ({
  fetchTemplates: jest.fn(),
  fetchTemplate: jest.fn(),
  fetchTemplateLines: jest.fn(),
  fetchTemplateUsage: jest.fn(),
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
  deleteTemplate: jest.fn(),
  createTemplateLine: jest.fn(),
  updateTemplateLine: jest.fn(),
  deleteTemplateLine: jest.fn(),
  bulkTemplateLines: jest.fn(),
}));
// Both sheets have their own specs: here only what the screen hands them counts.
jest.mock("@/features/templates/components/template-line-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    TemplateLineSheet: (props: {
      line?: { name: string };
      propagationCount: number;
      propagationMonth: string | null;
      onDismiss: () => void;
      onSaved: (outcome: { updatedBudgets: number }) => void;
    }) => (
      <View>
        <Text>{`sheet:${props.line?.name ?? "new"}`}</Text>
        <Text>{`reach:${props.propagationCount}:${props.propagationMonth !== null}`}</Text>
        <Pressable testID="sheet-close" onPress={props.onDismiss} />
        <Pressable
          testID="sheet-save"
          onPress={() => props.onSaved({ updatedBudgets: 0 })}
        />
        <Pressable
          testID="sheet-save-budgets"
          onPress={() => props.onSaved({ updatedBudgets: 2 })}
        />
      </View>
    ),
  };
});
jest.mock("@/features/templates/components/template-form-sheet", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    TemplateFormSheet: (props: { onDismiss: () => void }) => (
      <Pressable onPress={props.onDismiss}>
        <Text>rename-sheet</Text>
      </Pressable>
    ),
  };
});

const model = {
  id: "model-1",
  name: "Mois type",
  description: "Sans vacances",
  isDefault: false,
} as BudgetTemplate;

const rent = {
  id: "line-1",
  name: "Loyer",
  kind: "expense",
  recurrence: "fixed",
  amount: 1500,
  savingsGoalId: null,
} as TemplateLine;

const today = new Date();
const thisMonth = {
  id: "budget-now",
  month: today.getMonth() + 1,
  year: today.getFullYear(),
};
const longAgo = { id: "budget-old", month: 1, year: 2020 };

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  for (const call of Object.values(api))
    if (jest.isMockFunction(call)) call.mockReset();
  mockBudgetDetails.mockReturnValue({ data: undefined });
  useAmountVisibility.setState({ areAmountsHidden: false });
  jest.mocked(api.fetchTemplate).mockResolvedValue(model);
  jest
    .mocked(api.fetchTemplateLines)
    .mockResolvedValue({ lines: [rent], separatedAccounts: [] });
  used([]);
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
});

afterEach(() => client.clear());

function used(budgets: (typeof thisMonth)[]) {
  jest.mocked(api.fetchTemplateUsage).mockResolvedValue({ budgets } as never);
}

function renderScreen() {
  return render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 400, height: 800 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <PaperProvider theme={pulpeLightTheme}>
          <TemplateDetailScreen />
        </PaperProvider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
}

type View = Awaited<ReturnType<typeof render>>;
const RENT = "templates.lines.editAccessibility:Loyer";

async function loaded() {
  const view = await renderScreen();
  await view.findByText("Mois type");
  await waitFor(() =>
    expect(view.queryByText("templates.detail.deleteChecking")).toBeNull(),
  );
  return view;
}

const askToRemoveRent = (view: View) =>
  fireEvent(view.getByLabelText(RENT), "longPress");

it("leaves a way back while the model loads and when it cannot", async () => {
  let fail = (_error: Error) => {};
  jest.mocked(api.fetchTemplate).mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      fail = reject;
    }),
  );
  const view = await renderScreen();
  expect(view.getByLabelText("common.loading")).toBeTruthy();
  await fireEvent.press(view.getByLabelText("common.back"));
  expect(router.back).toHaveBeenCalledTimes(1);

  await act(() => fail(new Error("offline")));
  await view.findByText("templates.detail.loadErrorTitle");
  await fireEvent.press(view.getByLabelText("common.back"));
  expect(router.back).toHaveBeenCalledTimes(2);
});

it("offers to retry when the model cannot be loaded", async () => {
  jest.mocked(api.fetchTemplate).mockRejectedValueOnce(new Error("offline"));
  const view = await renderScreen();
  await view.findByText("templates.detail.loadErrorTitle");

  await fireEvent.press(view.getByText("common.retry"));

  expect(await view.findByText("Mois type")).toBeTruthy();
});

it("shows what the model leaves to spend once savings and expenses are out", async () => {
  jest.mocked(api.fetchTemplateLines).mockResolvedValue({
    lines: [
      { ...rent, id: "pay", name: "Salaire", kind: "income", amount: 5000 },
      rent,
      { ...rent, id: "save", name: "Livret", kind: "saving", amount: 500 },
    ],
    separatedAccounts: [],
  });

  const view = await loaded();

  expect(view.getAllByLabelText(/3’000/).length).toBeGreaterThan(0);
  expect(
    view.getByText("Sans vacances · templates.list.lineCount:3"),
  ).toBeTruthy();
});

it("says when the model has no forecast yet", async () => {
  jest
    .mocked(api.fetchTemplate)
    .mockResolvedValue({ ...model, isDefault: true });
  jest
    .mocked(api.fetchTemplateLines)
    .mockResolvedValue({ lines: [], separatedAccounts: [] });

  const view = await loaded();

  expect(view.getByText("templates.detail.empty")).toBeTruthy();
  expect(
    view.getByText("templates.list.default · templates.list.lineCount:0"),
  ).toBeTruthy();
});

it("opens a budget built from the model and refuses to delete the model", async () => {
  used([longAgo]);
  const view = await loaded();

  await fireEvent.press(view.getByText(/2020/));
  expect(router.push).toHaveBeenCalledWith("/budget/budget-old");

  await fireEvent.press(view.getByText("templates.detail.delete"));
  expect(view.getByText("templates.detail.deleteBlocked:1")).toBeTruthy();
  expect(
    view.queryByText("templates.detail.deleteTemplateTitle:Mois type"),
  ).toBeNull();
});

it("deletes an unused model only once confirmed, then goes back", async () => {
  const view = await loaded();
  await fireEvent.press(view.getByText("templates.detail.delete"));
  expect(api.deleteTemplate).not.toHaveBeenCalled();

  await fireEvent.press(view.getByText("templates.detail.confirmDelete"));

  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(jest.mocked(api.deleteTemplate).mock.calls[0][0]).toBe("model-1");
});

it("stays on the model and says why when its deletion fails", async () => {
  jest.mocked(api.deleteTemplate).mockRejectedValue(new Error("offline"));
  const view = await loaded();
  await fireEvent.press(view.getByText("templates.detail.delete"));

  await fireEvent.press(view.getByText("templates.detail.confirmDelete"));

  expect(
    await view.findByText("templates.detail.deleteTemplateError"),
  ).toBeTruthy();
  expect(router.back).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText("common.cancel"));
  expect(view.queryByText("templates.detail.deleteTemplateError")).toBeNull();
});

it("removes a forecast once confirmed", async () => {
  const view = await loaded();
  await askToRemoveRent(view);
  expect(view.getByText("templates.detail.deleteLineBody:Loyer")).toBeTruthy();
  expect(api.deleteTemplateLine).not.toHaveBeenCalled();

  await fireEvent.press(view.getByText("templates.detail.confirmDelete"));

  await waitFor(() =>
    expect(view.queryByText("templates.detail.deleteLineTitle")).toBeNull(),
  );
  expect(jest.mocked(api.deleteTemplateLine).mock.calls[0][0]).toEqual({
    templateId: "model-1",
    lineId: "line-1",
  });
});

it("keeps the question open with the reason when a removal fails", async () => {
  jest.mocked(api.deleteTemplateLine).mockRejectedValue(new Error("offline"));
  const view = await loaded();
  await askToRemoveRent(view);

  await fireEvent.press(view.getByText("templates.detail.confirmDelete"));

  expect(
    await view.findByText("templates.detail.deleteLineError"),
  ).toBeTruthy();
  await fireEvent.press(view.getByText("common.cancel"));
  expect(view.queryByText("templates.detail.deleteLineTitle")).toBeNull();
  expect(view.getByText("Loyer")).toBeTruthy();
});

it.each([
  [
    "a forecast",
    jest.mocked(api.deleteTemplateLine),
    askToRemoveRent,
    "templates.detail.deleteLineTitle",
  ],
  [
    "the model",
    jest.mocked(api.deleteTemplate),
    (view: View) => fireEvent.press(view.getByText("templates.detail.delete")),
    "templates.detail.deleteTemplateTitle:Mois type",
  ],
])(
  "cannot be cancelled while the removal of %s is on its way",
  async (_what, request, ask, title) => {
    request.mockReturnValue(new Promise(() => undefined));
    const view = await loaded();
    await ask(view);
    await fireEvent.press(view.getByText("templates.detail.confirmDelete"));

    const cancel = view.getByRole("button", { name: "common.cancel" });
    await waitFor(() => expect(cancel).toBeDisabled());
    await fireEvent.press(cancel);

    expect(view.getByText(title)).toBeTruthy();
  },
);

it("lets nothing change until it knows which budgets an edit would reach", async () => {
  jest.mocked(api.fetchTemplateUsage).mockRejectedValueOnce(new Error("x"));
  const view = await renderScreen();
  await view.findByText("templates.detail.usageError");

  await fireEvent.press(view.getByText("templates.detail.addLine"));
  expect(view.queryByText("sheet:new")).toBeNull();
  expect(view.getByText("templates.detail.deleteChecking")).toBeTruthy();

  await fireEvent.press(view.getByText("common.retry"));
  await view.findByText("templates.detail.deleteFree");
  await fireEvent.press(view.getByText("templates.detail.addLine"));
  expect(view.getByText("sheet:new")).toBeTruthy();
});

it("tells the editor how many budgets an edit reaches, past months left out", async () => {
  used([longAgo, thisMonth]);
  const view = await loaded();

  await fireEvent.press(view.getByText("templates.detail.addLine"));

  expect(view.getByText("reach:1:true")).toBeTruthy();
  expect(mockBudgetDetails).toHaveBeenLastCalledWith("budget-now");
  await fireEvent.press(view.getByTestId("sheet-close"));
  expect(view.queryByText("sheet:new")).toBeNull();
});

it.each([
  ["sheet-save", "templates.lines.updatedTemplateOnly"],
  ["sheet-save-budgets", "templates.lines.updated:2"],
])("says how far an edit went after %s", async (button, message) => {
  const view = await loaded();
  await fireEvent.press(view.getByLabelText(RENT));
  expect(view.getByText("sheet:Loyer")).toBeTruthy();

  await fireEvent.press(view.getByTestId(button));

  expect(view.queryByText("sheet:Loyer")).toBeNull();
  expect(view.getByText(message)).toBeTruthy();
});

it("opens the rename sheet from the overflow menu", async () => {
  const view = await loaded();

  await fireEvent.press(view.getByLabelText("common.moreOptions"));
  await fireEvent.press(await view.findByText("templates.detail.rename"));

  await fireEvent.press(view.getByText("rename-sheet"));
  expect(view.queryByText("rename-sheet")).toBeNull();
});
