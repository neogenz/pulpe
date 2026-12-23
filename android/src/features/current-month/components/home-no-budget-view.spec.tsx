import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { HomeNoBudgetView } from "./home-no-budget-view";

let mockLines: unknown;

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/features/budgets/create-budget-mutation", () => ({
  useCreateBudget: () => ({ isPending: false, isError: false }),
}));
jest.mock("@/features/templates/template-queries", () => ({
  useTemplates: () => ({
    data: [{ id: "t1", name: "Mois type", isDefault: true }],
  }),
  useTemplateLines: () => ({ data: mockLines }),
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
