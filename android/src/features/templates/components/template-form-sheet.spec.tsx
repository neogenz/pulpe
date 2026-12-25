import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import type { BudgetTemplate } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { pulpeLightTheme } from "@/core/ui/theme";

import { createTemplate, updateTemplate } from "../template-api";
import { TemplateFormSheet } from "./template-form-sheet";

jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  budgetKeys: { all: ["budgets"] },
}));
jest.mock("@/features/savings-goals/goals-queries", () => ({
  goalKeys: { all: ["goals"] },
}));
jest.mock("../template-api", () => ({
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
}));
jest.mock("@/core/ui/haptics", () => ({ hapticSuccess: jest.fn() }));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));

const NAME = "templates.form.name";
const DESCRIPTION = "templates.form.description";
const DEFAULT = "templates.form.default";

const onDismiss = jest.fn();
const onSaved = jest.fn();
let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(createTemplate).mockReset();
  jest.mocked(updateTemplate).mockReset();
  client = new QueryClient({
    defaultOptions: { mutations: { gcTime: Infinity, retry: false } },
  });
});

afterEach(() => client.clear());

function renderSheet(template?: BudgetTemplate) {
  return render(
    <QueryClientProvider client={client}>
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 400, height: 800 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <PaperProvider theme={pulpeLightTheme}>
          <TemplateFormSheet
            isVisible
            template={template}
            onDismiss={onDismiss}
            onSaved={onSaved}
          />
        </PaperProvider>
      </SafeAreaProvider>
    </QueryClientProvider>,
  );
}

const existing = {
  id: "model-1",
  name: "Mois type",
  description: "Sans vacances",
  isDefault: true,
} as BudgetTemplate;

it("creates nothing until the model has a name", async () => {
  const view = await renderSheet();
  await fireEvent.changeText(view.getByLabelText(NAME), "   ");

  await fireEvent.press(view.getByText("templates.form.create"));

  expect(createTemplate).not.toHaveBeenCalled();
});

it("creates an empty model from a trimmed name and no blank description", async () => {
  const saved = { id: "new" } as BudgetTemplate;
  jest.mocked(createTemplate).mockResolvedValue(saved);
  const view = await renderSheet();
  await fireEvent.changeText(view.getByLabelText(NAME), "  Été  ");
  await fireEvent.changeText(view.getByLabelText(DESCRIPTION), "  ");

  await fireEvent.press(view.getByText("templates.form.create"));

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
  expect(jest.mocked(createTemplate).mock.calls[0][0]).toEqual({
    name: "Été",
    isDefault: false,
    lines: [],
  });
});

it("creates the default model with its description when both are given", async () => {
  jest.mocked(createTemplate).mockResolvedValue(existing);
  const view = await renderSheet();
  await fireEvent.changeText(view.getByLabelText(NAME), "Été");
  await fireEvent.changeText(view.getByLabelText(DESCRIPTION), " Juillet ");
  await fireEvent(view.getByLabelText(DEFAULT), "valueChange", true);

  await fireEvent.press(view.getByText("templates.form.create"));

  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(jest.mocked(createTemplate).mock.calls[0][0]).toMatchObject({
    description: "Juillet",
    isDefault: true,
  });
});

it("saves a rename on the same model and can clear its description", async () => {
  jest.mocked(updateTemplate).mockResolvedValue(existing);
  const view = await renderSheet(existing);
  await fireEvent.changeText(view.getByLabelText(NAME), "Mois calme");
  await fireEvent.changeText(view.getByLabelText(DESCRIPTION), "");

  await fireEvent.press(view.getByText("templates.form.save"));

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(existing));
  expect(jest.mocked(updateTemplate).mock.calls[0][0]).toEqual({
    templateId: "model-1",
    changes: { name: "Mois calme", description: "", isDefault: true },
  });
  expect(createTemplate).not.toHaveBeenCalled();
});

it("says so and keeps what was typed when the save fails", async () => {
  jest.mocked(updateTemplate).mockRejectedValue(new Error("offline"));
  const view = await renderSheet(existing);
  await fireEvent.changeText(view.getByLabelText(NAME), "Mois calme");

  await fireEvent.press(view.getByText("templates.form.save"));

  expect(await view.findByText("templates.form.error")).toBeTruthy();
  expect(view.getByLabelText(NAME).props.value).toBe("Mois calme");
  expect(onSaved).not.toHaveBeenCalled();
});

it("saves none of the abandoned typing after being closed", async () => {
  jest.mocked(updateTemplate).mockResolvedValue(existing);
  const view = await renderSheet(existing);
  await fireEvent.changeText(view.getByLabelText(NAME), "Brouillon");
  await fireEvent.changeText(view.getByLabelText(DESCRIPTION), "Brouillon");
  await fireEvent(view.getByLabelText(DEFAULT), "valueChange", false);

  await fireEvent.press(view.getByTestId("form-modal-close"));
  await fireEvent.press(view.getByText("templates.form.save"));

  expect(onDismiss).toHaveBeenCalled();
  await waitFor(() => expect(updateTemplate).toHaveBeenCalled());
  expect(jest.mocked(updateTemplate).mock.calls[0][0].changes).toEqual({
    name: "Mois type",
    description: "Sans vacances",
    isDefault: true,
  });
});
