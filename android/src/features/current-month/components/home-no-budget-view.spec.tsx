import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { HomeNoBudgetView } from "./home-no-budget-view";

let mockLines: unknown;
let mockHasFailed = false;
const mockCreate = jest.fn();
const mockRefetch = jest.fn();

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/features/budgets/create-budget-mutation", () => ({
  useCreateBudget: () => ({
    mutate: mockCreate,
    isPending: false,
    isError: false,
  }),
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => ({
    data: [
      { id: "t0", name: "Vacances", isDefault: false },
      { id: "t1", name: "Mois type", isDefault: true },
    ],
    isError: false,
    refetch: jest.fn(),
  }),
  useTemplateLines: () => ({
    data: mockLines,
    isError: mockHasFailed,
    refetch: mockRefetch,
  }),
}));

const page = () => (
  <HomeNoBudgetView
    month={12}
    year={2026}
    monthName="décembre"
    currency="CHF"
  />
);

async function rowHeights(testID: string) {
  const view = await render(page());
  return view
    .getByTestId(testID)
    .children.map((row) =>
      typeof row === "string"
        ? null
        : StyleSheet.flatten(row.props.style).minHeight,
    );
}

it("keeps the room of the plan while it loads, so the button stays put", async () => {
  mockLines = undefined;
  const loading = await rowHeights("home-no-budget-skeleton");
  expect(loading).toEqual([48, 48, 48, 48, 48]);

  mockLines = { lines: [] };
  expect(await rowHeights("home-no-budget-summary")).toEqual(loading);
});

it("creates the month from the default template", async () => {
  mockLines = { lines: [] };
  const view = await render(page());

  await fireEvent.press(view.getByTestId("home-create-budget"));

  expect(mockCreate).toHaveBeenCalledWith({
    month: 12,
    year: 2026,
    description: "décembre",
    templateId: "t1",
  });
});

it("reads the template again after a failure", async () => {
  mockLines = undefined;
  mockHasFailed = true;
  const view = await render(page());

  await fireEvent.press(view.getByText("common.retry"));

  expect(mockRefetch).toHaveBeenCalledTimes(1);
});
