import { fireEvent, render } from "@testing-library/react-native";
import type { BudgetLine, Transaction } from "pulpe-shared";
import { StyleSheet } from "react-native";

import { useAmountVisibility } from "@/core/ui/amount-visibility";
import { FINANCIAL_COLORS, TOUCH_TARGET } from "@/core/ui/theme";

import { DEFAULT_FILTERS, detailsSections } from "../budget-details-selectors";
import { BudgetLineRow } from "./budget-line-row";

let mockFontScale = 1;
let mockSwipe: {
  children: React.ReactNode;
  onSwipeableOpenStartDrag: () => void;
  onSwipeableClose: () => void;
};

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale }),
}));

beforeEach(() => {
  mockFontScale = 1;
});
jest.mock("react-native-gesture-handler/ReanimatedSwipeable", () => ({
  __esModule: true,
  default: (props: typeof mockSwipe) => {
    mockSwipe = props;
    return props.children;
  },
}));

async function renderRow(
  sourceSavingsGoalId?: string,
  checkedAt: string | null = null,
  overrides: Partial<BudgetLine> = {},
) {
  const line: BudgetLine = {
    id: "line-1",
    budgetId: "budget-1",
    templateLineId: null,
    savingsGoalId: null,
    sourceSavingsGoalId,
    assetId: null,
    name: "Loyer",
    amount: 100,
    kind: sourceSavingsGoalId === undefined ? "expense" : "income",
    recurrence: "fixed",
    isManuallyAdjusted: false,
    checkedAt,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    ...overrides,
  };
  const [section] = detailsSections([line], [], {
    ...DEFAULT_FILTERS,
    checked: "all",
  });
  const onPress = jest.fn();
  const onToggle = jest.fn();
  const view = await render(
    <BudgetLineRow
      item={section.items[0]}
      currency="CHF"
      isSyncing={false}
      tagSummary="Maison"
      onPress={onPress}
      onToggle={onToggle}
    />,
  );
  return { view, onPress, onToggle };
}

it.each([false, true])(
  "separates pointing and opening, including during a swipe (%s)",
  async (isDragging) => {
    const { view, onPress, onToggle } = await renderRow();
    const point = view.getByRole("checkbox");
    const open = view.getByRole("button", { name: /Loyer.*Maison.*CHF/ });
    expect(point.parent).toBe(open.parent);
    expect(point).toHaveStyle({ width: TOUCH_TARGET, height: TOUCH_TARGET });

    if (isDragging) mockSwipe.onSwipeableOpenStartDrag();
    await fireEvent.press(point);
    expect(onPress).not.toHaveBeenCalled();
    await fireEvent.press(open);
    expect(onToggle).toHaveBeenCalledTimes(isDragging ? 0 : 1);
    expect(onPress).toHaveBeenCalledTimes(isDragging ? 0 : 1);
    if (isDragging) {
      mockSwipe.onSwipeableClose();
      await fireEvent.press(open);
      expect(onPress).toHaveBeenCalledTimes(1);
    }
  },
);

it("offers only the detail action when the goal owns pointing", async () => {
  const { view, onPress } = await renderRow("goal-1");
  expect(view.queryByRole("checkbox")).toBeNull();
  await fireEvent.press(view.getByRole("button", { name: /Loyer/ }));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("ticks a withdrawal whose money came in, with nothing to press", async () => {
  const [section] = detailsSections(
    [
      {
        id: "line-1",
        name: "Retrait Voyage",
        amount: 500,
        kind: "income",
        recurrence: "one_off",
        sourceSavingsGoalId: "goal-1",
        checkedAt: null,
      } as BudgetLine,
    ],
    [{ id: "t1", budgetLineId: "line-1", amount: 500 } as Transaction],
    { ...DEFAULT_FILTERS, checked: "all" },
  );
  const view = await render(
    <BudgetLineRow
      item={section.items[0]}
      currency="CHF"
      isSyncing={false}
      tagSummary={null}
      onPress={jest.fn()}
      onToggle={jest.fn()}
    />,
  );

  expect(view.queryByRole("checkbox")).toBeNull();
  expect(view.getByRole("button", { name: /Checked off$/ })).toBeTruthy();
  expect(
    view.getByTestId("hand-tick", { includeHiddenElements: true }),
  ).toBeTruthy();
});

it.each([1, 1.5, 2])(
  "switches to stacked layout at large font sizes (scale: %s)",
  async (fontScale) => {
    mockFontScale = fontScale;
    const { view } = await renderRow();
    const title = view.getByText("Loyer");
    const metadata = view.getByText(/Maison/);
    const amount = view.getByText("100");
    const stacked = fontScale > 1;

    expect(title.props.numberOfLines).toBe(stacked ? undefined : 2);
    expect(metadata.props.numberOfLines).toBe(stacked ? undefined : 1);
    expect(amount.props.numberOfLines).toBe(1);
    expect(amount.parent).toBe(
      stacked ? title.parent : view.getByRole("button"),
    );
    if (stacked) expect(title.parent?.children.at(-1)).toBe(amount);
  },
);

it("speaks an income's nature in words and never a sign before masked digits", async () => {
  useAmountVisibility.setState({ areAmountsHidden: true });
  try {
    const { view } = await renderRow("goal-1");
    const open = view.getByRole("button", { name: /^Income · Loyer/ });

    expect(open.props.accessibilityLabel).toMatch(/ · •••$/);
  } finally {
    useAmountVisibility.setState({ areAmountsHidden: false });
  }
});

it("shows a pointed line by its tick alone: name not struck, no « pointé » in the subtitle", async () => {
  const { view } = await renderRow(undefined, "2026-11-02T08:00:00Z");

  expect(view.getByText("Loyer")).not.toHaveStyle({
    textDecorationLine: "line-through",
  });
  expect(view.getByText(/Maison/).props.children).not.toMatch(/point/i);
  expect(view.getByRole("checkbox")).toHaveProp("accessibilityState", {
    checked: true,
    busy: false,
  });
  expect(
    view.getByTestId("hand-tick", { includeHiddenElements: true }),
  ).toBeTruthy();
});

describe("the envelope's meter", () => {
  async function renderSpent(
    spent: number,
    hasChevron = false,
    kind: BudgetLine["kind"] = "expense",
  ) {
    const line: BudgetLine = {
      id: "courses",
      budgetId: "budget-1",
      templateLineId: null,
      savingsGoalId: null,
      assetId: null,
      name: "Courses",
      amount: 600,
      kind,
      recurrence: "fixed",
      isManuallyAdjusted: false,
      checkedAt: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
    };
    const transaction = {
      id: "t1",
      budgetId: "budget-1",
      budgetLineId: "courses",
      name: "Migros",
      amount: spent,
      kind,
      transactionDate: "2026-11-02T10:00:00Z",
      checkedAt: null,
      createdAt: "2026-11-02T10:00:00Z",
      updatedAt: "2026-11-02T10:00:00Z",
    };
    const [section] = detailsSections([line], [transaction], {
      ...DEFAULT_FILTERS,
      checked: "all",
    });
    return render(
      <BudgetLineRow
        item={section.items[0]}
        currency="CHF"
        isSyncing={false}
        tagSummary={null}
        onPress={jest.fn()}
        onToggle={jest.fn()}
        hasChevron={hasChevron}
      />,
    );
  }

  it("fills to what is used and says what is left, without the currency", async () => {
    const view = await renderSpent(384.3);

    const fill = view.getByTestId("budget-row-meter")
      .children[0] as unknown as {
      props: { style: { width: string; backgroundColor: string } };
    };
    expect(parseFloat(fill.props.style.width)).toBeCloseTo(64.05);
    expect(fill.props.style.backgroundColor).not.toBe(
      FINANCIAL_COLORS.light.overBudget,
    );
    expect(view.getByText("215.70 left")).toBeOnTheScreen();
    expect(view.queryByText(/CHF/)).toBeNull();
  });

  it("goes full and ochre past the plan, the amount staying in ink", async () => {
    const view = await renderSpent(664.2);

    const fill = view.getByTestId("budget-row-meter")
      .children[0] as unknown as {
      props: { style: { width: string; backgroundColor: string } };
    };
    expect(fill.props.style).toMatchObject({
      width: "100%",
      backgroundColor: FINANCIAL_COLORS.light.overBudget,
    });
    expect(
      StyleSheet.flatten(view.getByText(/^64\.20 /).props.style),
    ).toMatchObject({
      color: FINANCIAL_COLORS.light.overBudget,
      fontWeight: "700",
    });
    expect(
      StyleSheet.flatten(view.getByText("600").props.style).color,
    ).not.toBe(FINANCIAL_COLORS.light.overBudget);
  });

  it.each([
    { kind: "income" as const, printed: "+650" },
    { kind: "saving" as const, printed: "650" },
  ])(
    "prints and reads what a $kind received past its plan, as its section counts it",
    async ({ kind, printed }) => {
      const view = await renderSpent(650, false, kind);

      expect(view.getByText(printed)).toBeOnTheScreen();
      expect(view.getByRole("button", { name: /650 CHF$/ })).toBeOnTheScreen();
    },
  );

  it("draws no meter on an envelope nothing was spent in", async () => {
    const view = await renderRow();

    expect(view.view.queryByTestId("budget-row-meter")).toBeNull();
  });

  it("carries a chevron only when asked", async () => {
    const plain = await renderSpent(0);
    const month = await renderSpent(0, true);

    expect(plain.queryByTestId("budget-row-chevron")).toBeNull();
    expect(month.getByTestId("budget-row-chevron")).toBeTruthy();
  });
});

describe("linked account", () => {
  async function renderLinked(overrides: Partial<BudgetLine> = {}) {
    const line = {
      id: "line-1",
      budgetId: "budget-1",
      templateLineId: null,
      savingsGoalId: null,
      assetId: "asset-1",
      name: "Versement",
      amount: 100,
      kind: "saving",
      recurrence: "fixed",
      isManuallyAdjusted: false,
      checkedAt: null,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
      ...overrides,
    } as BudgetLine;
    const [section] = detailsSections([line], [], DEFAULT_FILTERS);
    return render(
      <BudgetLineRow
        item={section.items[0]}
        currency="CHF"
        isSyncing={false}
        tagSummary={null}
        counterpart={{ labelKey: "netWorth.link.ownLabel", name: "Pilier 3a" }}
        onPress={jest.fn()}
        onToggle={jest.fn()}
      />,
    );
  }

  it("names the account on the row and keeps its icon out of TalkBack", async () => {
    const view = await renderLinked();
    expect(view.getByText("Paid into · Pilier 3a")).toBeTruthy();
    expect(
      view.getByRole("button", { name: /Paid into · Pilier 3a/ }),
    ).toBeTruthy();
    expect(
      view.getByText("Paid into · Pilier 3a").parent?.children[0],
    ).toHaveProp("importantForAccessibility", "no-hide-descendants");
  });

  it("leaves the account to the goal when the line follows one", async () => {
    const view = await renderLinked({ savingsGoalId: "goal-1" });
    expect(view.queryByText(/Pilier 3a/)).toBeNull();
  });
});

it("names the goal of a saving spread over months, not its spreading", async () => {
  const spread = { spreadGroupId: "group-1" };
  const { view: goal } = await renderRow(undefined, null, {
    ...spread,
    savingsGoalId: "goal-1",
  });
  expect(goal.getByText(/Goal/)).toBeTruthy();
  expect(goal.queryByText(/Spread/)).toBeNull();

  const { view: plain } = await renderRow(undefined, null, spread);
  expect(plain.getByText(/Spread/)).toBeTruthy();
});
