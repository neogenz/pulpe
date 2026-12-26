import { fireEvent, render } from "@testing-library/react-native";
import { router } from "expo-router";
import type { BudgetTemplate } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import TemplatesScreen from "@/app/(main)/(tabs)/(templates)/templates";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { pulpeLightTheme } from "@/core/ui/theme";

const mockTemplates = {
  data: [] as BudgetTemplate[],
  isPending: false,
  isError: false,
  refetch: jest.fn(async () => undefined),
};
let mockSummaries = new Map<string, { available: number; lineCount: number }>();

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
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
  useUserSettings: () => ({ data: { currency: "CHF" } }),
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => mockTemplates,
  useTemplateSummaries: () => mockSummaries,
}));
jest.mock("@/features/templates/components/template-form-sheet", () => ({
  TemplateFormSheet: () => null,
}));

function template(id: string, isDefault = false): BudgetTemplate {
  return { id, name: `Modèle ${id}`, isDefault } as BudgetTemplate;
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
        <TemplatesScreen />
      </PaperProvider>
    </SafeAreaProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useAmountVisibility.setState({ areAmountsHidden: false });
  mockTemplates.data = [];
  mockTemplates.isPending = false;
  mockSummaries = new Map();
});

it("keeps its title in place while the models are on their way", async () => {
  mockTemplates.isPending = true;
  const view = await renderScreen();

  expect(view.getByText("templates.list.title")).toBeTruthy();
  expect(view.getByLabelText("common.loading")).toBeTruthy();
});

it("offers the first model from a card when there is none", async () => {
  const view = await renderScreen();

  expect(view.getByText("templates.list.emptyTitle")).toBeTruthy();
  expect(view.getByText("templates.list.create")).toBeTruthy();
  expect(view.queryByTestId("templates-create")).toBeNull();
});

it("tags the default model, counts its lines and opens it", async () => {
  mockTemplates.data = [template("a", true), template("b")];
  mockSummaries = new Map([
    ["a", { available: 1017.2, lineCount: 11 }],
    ["b", { available: 212.2, lineCount: 14 }],
  ]);
  const view = await renderScreen();

  expect(view.getByText("templates.list.default")).toBeTruthy();
  expect(view.getByText('templates.list.lineCount:{"count":11}')).toBeTruthy();
  expect(view.getByText("1’017.20")).toBeTruthy();
  await fireEvent.press(view.getByTestId("template-row-b"));
  expect(router.push).toHaveBeenCalledWith("/template/b");
});

it("says how many models fit, and drops the button at the limit", async () => {
  mockTemplates.data = [template("a")];
  const view = await renderScreen();
  expect(
    view.getByText('templates.list.count:{"count":1,"max":5}'),
  ).toBeTruthy();
  expect(view.getByTestId("templates-create")).toBeTruthy();

  await view.unmount();
  mockTemplates.data = ["a", "b", "c", "d", "e"].map((id) => template(id));
  const full = await renderScreen();
  expect(
    full.queryByText('templates.list.count:{"count":5,"max":5}'),
  ).toBeNull();
  expect(full.queryByTestId("templates-create")).toBeNull();
  expect(full.getByText('templates.list.limit:{"count":5}')).toBeTruthy();
});

it("puts the default model first and keeps the round plus beside the button", async () => {
  mockTemplates.data = [template("a"), template("b", true), template("c")];
  const view = await renderScreen();

  const rows = view
    .getAllByTestId(/^template-row-/)
    .map((row) => row.props.testID);
  expect(rows).toEqual(["template-row-b", "template-row-a", "template-row-c"]);
  expect(view.getByTestId("templates-fab")).toBeTruthy();
});
