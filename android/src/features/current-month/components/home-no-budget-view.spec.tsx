import { fireEvent, render } from "@testing-library/react-native";
import { type StyleProp, StyleSheet, type TextStyle } from "react-native";

import { HomeNoBudgetView } from "./home-no-budget-view";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 800, fontScale: mockFontScale }),
}));

let mockHasTemplates = true;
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
    data: mockHasTemplates
      ? [
          { id: "t0", name: "Vacances", isDefault: false },
          { id: "t1", name: "Mois type", isDefault: true },
        ]
      : undefined,
    isError: mockHasFailed,
    refetch: jest.fn(),
  }),
  useTemplateLines: () => ({
    data: mockLines,
    isError: mockHasFailed,
    refetch: mockRefetch,
  }),
}));

beforeEach(() => {
  mockFontScale = 1;
  mockHasTemplates = true;
  mockHasFailed = false;
});

const page = () => (
  <HomeNoBudgetView
    month={12}
    year={2026}
    monthName="décembre"
    currency="CHF"
  />
);

async function rowStyles(testID: string) {
  const view = await render(page());
  const styles = view
    .getByTestId(testID)
    .children.map((row) =>
      typeof row === "string" ? null : StyleSheet.flatten(row.props.style),
    );
  return { view, styles };
}

/** Written in the colour of its own tile, so only the tile shows. */
function isUnread(text: { props: { style?: StyleProp<TextStyle> } }) {
  const { color, backgroundColor } = StyleSheet.flatten(text.props.style) ?? {};
  return backgroundColor !== undefined && color === backgroundColor;
}

const LABELS = ["income", "expenses", "savings", "available"].map(
  (key) => `home.noBudget.${key}`,
);

it.each([1, 2])(
  "keeps the room of the plan while it loads, so the button stays put (×%s)",
  async (fontScale) => {
    mockFontScale = fontScale;
    mockHasTemplates = false;
    mockLines = undefined;
    const loading = await rowStyles("home-no-budget-skeleton");
    for (const label of [...LABELS, "home.noBudget.default"]) {
      loading.view.getByText(label);
    }
    // Drawn for its room only: neither a name nor an amount is made up.
    const tiles = loading.view.getAllByText(/^0+$/);
    expect(tiles).toHaveLength(5);
    for (const tile of tiles) expect(isUnread(tile)).toBe(true);

    mockHasTemplates = true;
    mockLines = { lines: [] };
    const loaded = await rowStyles("home-no-budget-summary");
    expect(loaded.styles).toHaveLength(5);
    expect(loaded.styles).toEqual(loading.styles);
    for (const text of [
      loaded.view.getByText("Mois type"),
      ...loaded.view.getAllByText("0"),
    ]) {
      expect(isUnread(text)).toBe(false);
    }
  },
);

it("shows the plan's name before its amounts, never a zero for them", async () => {
  mockLines = undefined;
  const { view } = await rowStyles("home-no-budget-skeleton");

  expect(isUnread(view.getByText("Mois type"))).toBe(false);
  const amounts = view.getAllByText(/^[\d.’' ]+$/);
  expect(amounts).toHaveLength(4);
  for (const amount of amounts) expect(isUnread(amount)).toBe(true);
});

it("starts a new view once read, so TalkBack drops « Chargement… »", async () => {
  mockLines = undefined;
  const view = await render(page());
  const loading = view.getByTestId("home-no-budget-skeleton");

  mockLines = { lines: [] };
  await view.rerender(page());

  expect(view.getByTestId("home-no-budget-summary")).not.toBe(loading);
});

it("never pushes an amount out of the card", async () => {
  mockLines = { lines: [] };
  const { view, styles } = await rowStyles("home-no-budget-summary");

  for (const label of ["Mois type", ...LABELS]) {
    expect(view.getByText(label)).toHaveStyle({ flexShrink: 1 });
  }
  expect(styles.map((style) => style?.flexDirection)).toEqual(
    Array(5).fill("row"),
  );
});

it("puts the amount under its label in very large text", async () => {
  mockFontScale = 1.5;
  mockLines = { lines: [] };
  const { styles } = await rowStyles("home-no-budget-summary");

  expect(styles.map((style) => style?.flexDirection)).toEqual(
    Array(5).fill("column"),
  );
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

it("keeps the amounts already read when a second read fails", async () => {
  mockLines = { lines: [] };
  mockHasFailed = true;
  const view = await render(page());

  expect(view.getAllByText("0")).toHaveLength(4);
  expect(view.queryByText("common.retry")).toBeNull();
});

it("reads the template again after a failure", async () => {
  mockLines = undefined;
  mockHasFailed = true;
  const view = await render(page());

  await fireEvent.press(view.getByText("common.retry"));

  expect(mockRefetch).toHaveBeenCalledTimes(1);
});
