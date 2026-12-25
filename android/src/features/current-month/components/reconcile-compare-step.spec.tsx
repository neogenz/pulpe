import { fireEvent, render } from "@testing-library/react-native";
import type { BudgetLine, Transaction } from "pulpe-shared";
import { AccessibilityInfo, Text } from "react-native";

import { contractAssets } from "@/core/testing/net-worth-accounts";

import { buildComparison } from "../reconciliation";
import {
  arrowed,
  money,
  ReconcileCompareActions,
  ReconcileCompareStep,
} from "./reconcile-compare-step";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr-CH",
    t: (key: string, params?: Record<string, unknown>) =>
      params === undefined ? key : `${key}:${Object.values(params).join("|")}`,
  }),
}));
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ fontScale: mockFontScale, width: 393, height: 852 }),
}));
let mockAmountsHidden = false;
jest.mock("@/core/ui/amount-visibility", () => ({
  areAmountsHidden: () => mockAmountsHidden,
}));
const mockTick = jest.fn((_props: { isTraced?: boolean }) => null);
jest.mock("@/core/ui/hand-marks", () => ({
  HandTick: (props: { isTraced?: boolean }) => mockTick(props),
}));

const STAMP = "2026-11-18T10:00:00.000Z";
const assurance: BudgetLine = {
  id: "l-assurance",
  budgetId: "budget-1",
  templateLineId: null,
  savingsGoalId: null,
  assetId: null,
  name: "Assurance",
  amount: 100,
  kind: "expense",
  recurrence: "fixed",
  isManuallyAdjusted: false,
  checkedAt: null,
  createdAt: STAMP,
  updatedAt: STAMP,
};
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
// Type 950 against 1 050 checked in Pulpe (spec phase 15, happy path).
const happyPath = {
  onAccountsCents: 95_000,
  realizedBalance: 1050,
  available: 900,
  budgetLines: [assurance],
  transactions: [essence],
  chosen: [],
  separatedAccounts: [],
  currency: "CHF" as const,
  comparedBefore: null,
  realizedBefore: null,
  isDismissed: false,
  payDayOfMonth: null,
  today: new Date(2026, 10, 18),
};

function renderStep(
  comparison: ReturnType<typeof buildComparison>,
  overrides: Partial<Parameters<typeof ReconcileCompareStep>[0]> = {},
) {
  const props = {
    comparison,
    currency: "CHF" as const,
    hasOwe: false,
    oweTotal: null,
    checkingId: null,
    isBusy: false,
    isRereadFailed: false,
    onRetryReread: jest.fn(),
    hasSeveralBalances: false,
    onTakeGapMatch: jest.fn(),
    onCheck: jest.fn(),
    onRemoveOwe: jest.fn(),
    onViewOthers: jest.fn(),
    isShowingOthers: false,
    onAddOwe: jest.fn(),
    ...overrides,
  };
  return { props, view: render(<ReconcileCompareStep {...props} />) };
}

beforeEach(() => {
  mockAmountsHidden = false;
  mockFontScale = 1;
});

it("lists the happy path's suggestions in order, each with where it comes from", async () => {
  const { props, view: pending } = renderStep(buildComparison(happyPath));
  const view = await pending;

  expect(view.getByTestId("reconcile-step-heading")).toHaveTextContent(
    "home.reconcile.compare.less:100 CHF",
  );
  const rows = view.getAllByTestId("reconcile-suggestion");
  expect(rows).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(
    /Assurance.*home\.reconcile\.compare\.plannedThisMonth.*100/,
  );
  expect(rows[1]).toHaveTextContent(/Essence.*18 novembre.*60/);
  expect(view.queryByTestId("reconcile-found")).toBeNull();

  await fireEvent.press(rows[1]);
  expect(props.onCheck).toHaveBeenCalledWith(
    expect.objectContaining({ id: "t-essence", source: "transaction" }),
    1,
  );
});

it("draws the tick of a row tapped here, and only shows one ticked before the list came back", async () => {
  const listed = buildComparison(happyPath);
  const ticked = {
    ...listed,
    suggestions: listed.suggestions.map((row) => ({ ...row, isChecked: true })),
  };
  const { props, view: pending } = renderStep(listed);
  const view = await pending;
  await fireEvent.press(view.getAllByTestId("reconcile-suggestion")[1]);
  mockTick.mockClear();
  await view.rerender(<ReconcileCompareStep {...props} comparison={ticked} />);

  expect(mockTick.mock.calls.map(([tick]) => tick.isTraced)).toEqual([
    false,
    true,
  ]);
});

it("announces the stale-values warning to a screen reader", async () => {
  const view = await renderStep(buildComparison(happyPath), {
    isRereadFailed: true,
  }).view;

  expect(view.getByTestId("reconcile-stale")).toHaveProp(
    "accessibilityLiveRegion",
    "polite",
  );
});

it("puts each amount under its words at a large font, and lets « Voir les autres » wrap", async () => {
  // A refund cannot explain money missing: it stays for « Voir les autres ».
  const refund = {
    ...essence,
    id: "t-refund",
    name: "Remboursement",
    kind: "income" as const,
  };
  const comparison = buildComparison({
    ...happyPath,
    transactions: [essence, refund],
  });
  const atNormalSize = await renderStep(comparison).view;
  expect(
    atNormalSize.getByText("home.reconcile.compare.onAccounts").parent,
  ).toHaveStyle({ flexDirection: "row" });
  expect(atNormalSize.getByText("Essence").props.numberOfLines).toBe(2);

  mockFontScale = 2;
  const larger = await renderStep(comparison).view;
  expect(
    larger.getByText("home.reconcile.compare.onAccounts").parent,
  ).not.toHaveStyle({ flexDirection: "row" });
  // The name wraps instead of « Épa… », its amount on a line of its own.
  expect(larger.getByText("Essence").props.numberOfLines).toBeUndefined();
  // Assurance, Essence: the amount stays in Essence's row.
  expect(larger.getAllByTestId("reconcile-suggestion")[1]).toHaveTextContent(
    /Essence.*60\sCHF/,
  );
  // Not Paper's one-line button label: « Voir les 11 autres à poi… ».
  expect(
    larger.getByText("home.reconcile.compare.othersOne:1").props.numberOfLines,
  ).toBeUndefined();
});

it("strikes the old figure through and shows what was found after a partial check", async () => {
  const view = await renderStep(
    buildComparison({
      ...happyPath,
      realizedBalance: 990,
      transactions: [{ ...essence, checkedAt: STAMP }],
      comparedBefore: 1050,
      realizedBefore: 1050,
    }),
  ).view;

  expect(view.getByTestId("reconcile-step-heading")).toHaveTextContent(
    "home.reconcile.compare.less:40 CHF",
  );
  expect(view.getByTestId("reconcile-compared-before")).toHaveTextContent(
    "1’050 CHF",
  );
  expect(view.getByTestId("reconcile-found")).toHaveTextContent(
    "home.reconcile.compare.found:60 CHF",
  );
});

it("keeps a checked row in its place, announced as checked, and takes no focus away from it", async () => {
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
  const comparison = buildComparison(happyPath);
  const { props, view: pending } = renderStep(comparison);
  const view = await pending;
  await fireEvent.press(view.getAllByTestId("reconcile-suggestion")[1]);
  const touched = buildComparison({
    ...happyPath,
    transactions: [{ ...essence, checkedAt: STAMP }],
    touched: [{ row: comparison.suggestions[1], index: 1, isChecked: true }],
    onList: true,
  });
  await view.rerender(
    <ReconcileCompareStep
      {...props}
      comparison={touched}
      checkingId="t-essence"
    />,
  );
  focus.mockClear();

  await view.rerender(
    <ReconcileCompareStep {...props} comparison={touched} checkingId={null} />,
  );

  const rows = view.getAllByTestId("reconcile-suggestion");
  expect(rows).toHaveLength(2);
  expect(rows[1]).toHaveTextContent(/Essence/);
  expect(rows[1]).toHaveProp(
    "accessibilityState",
    expect.objectContaining({ checked: true }),
  );
  // The row stays under TalkBack's finger: no jump to another row.
  expect(focus).not.toHaveBeenCalled();
  focus.mockRestore();
});

it("drops the lead once the gap is closed on the list, and once the others are listed", async () => {
  const comparison = buildComparison(happyPath);
  const closed = buildComparison({
    ...happyPath,
    realizedBalance: 950,
    transactions: [{ ...essence, checkedAt: STAMP }],
    touched: [{ row: comparison.suggestions[1], index: 1, isChecked: true }],
    onList: true,
  });
  expect(closed.gap).toBe(0);
  expect(closed.screen).toBe("suggestions");
  const atZero = await renderStep(closed).view;
  expect(atZero.queryByText("home.reconcile.compare.leadExpense")).toBeNull();

  const others = await renderStep(comparison, { isShowingOthers: true }).view;
  expect(others.queryByText("home.reconcile.compare.leadExpense")).toBeNull();
});

it("masks the amounts alone, the words and the screen reader's « instead of » included", async () => {
  mockAmountsHidden = true;
  const view = await renderStep(
    buildComparison({
      ...happyPath,
      realizedBalance: 990,
      comparedBefore: 1050,
      realizedBefore: 1050,
    }),
  ).view;

  expect(view.getByTestId("reconcile-step-heading")).toHaveTextContent(
    "home.reconcile.compare.less:•••",
  );
  expect(view.getByTestId("reconcile-in-pulpe").props).toMatchObject({
    accessibilityLabel:
      "home.reconcile.compare.inPulpe, •••, home.reconcile.compare.instead:•••",
  });
  expect(view.queryByText(/\d\.\d\d/)).toBeNull();
});

it("writes an amount below zero with a true minus, as on web and iOS", () => {
  expect(money(-1234.56, "CHF")).toBe("−1’234.56 CHF");
});

it("draws the note's arrow in the icon font, which Roboto lacks", async () => {
  const note = await render(
    <Text testID="note">{arrowed("Disponible : 9 → 5", 12)}</Text>,
  );
  expect(note.getByTestId("note")).toHaveTextContent(
    "Disponible : 9 \u{F0054} 5",
  );
  expect(arrowed("Pas de flèche", 12)).toBe("Pas de flèche");
});

describe("more on the accounts", () => {
  // 6 000 more on the accounts than the 1 050 checked, nothing to check.
  const more = {
    ...happyPath,
    onAccountsCents: 705_000,
    budgetLines: [],
    transactions: [],
  };

  it("asks about the salary only with a pay day five days away or less", async () => {
    const early = await renderStep(
      buildComparison({
        ...more,
        payDayOfMonth: 25,
        today: new Date(2026, 10, 23),
      }),
    ).view;
    expect(early.getByTestId("reconcile-salary-early")).toHaveTextContent(
      /home\.reconcile\.compare\.salaryComeBack:25/,
    );

    const later = await renderStep(
      buildComparison({
        ...more,
        payDayOfMonth: 25,
        today: new Date(2026, 10, 10),
      }),
    ).view;
    expect(later.queryByTestId("reconcile-salary-early")).toBeNull();
    expect(later.getByTestId("reconcile-large-gap")).toBeTruthy();
  });

  it("asks about a card only when no « Je dois » row was typed", async () => {
    const { props, view: pending } = renderStep(buildComparison(more));
    const view = await pending;
    await fireEvent.press(view.getByText("home.reconcile.accounts.addOwe"));
    expect(props.onAddOwe).toHaveBeenCalledTimes(1);

    const withOwe = await renderStep(buildComparison(more), { hasOwe: true })
      .view;
    expect(withOwe.queryByTestId("reconcile-card-question")).toBeNull();
    expect(withOwe.getByTestId("reconcile-large-gap")).toBeTruthy();
  });

  it("starts the matched card from the accounts figure, so the sum adds up", async () => {
    const view = await renderStep(
      buildComparison({
        ...more,
        onAccountsCents: 102_000,
        realizedBalance: 1020,
        available: 700,
      }),
    ).view;

    expect(view.getByTestId("reconcile-matched")).toHaveTextContent(
      /^home\.reconcile\.compare\.onAccounts1’020 CHF.*stillPlanned−320 CHF.*toSpend700 CHF$/,
    );
  });
});

describe("a saving among the suggestions", () => {
  // A prévision whose money is a saving.
  const vacances: BudgetLine = {
    ...assurance,
    id: "l-vacances",
    name: "Vacances",
    amount: 40,
    kind: "saving",
  };
  const withSaving = buildComparison({
    ...happyPath,
    budgetLines: [assurance, vacances],
  });

  function renderActions(comparison: ReturnType<typeof buildComparison>) {
    return render(
      <ReconcileCompareActions
        comparison={comparison}
        currency="CHF"
        isBusy={false}
        isRecordBlocked={false}
        isRecording={false}
        onLeave={jest.fn()}
        onDismiss={jest.fn()}
        onRecord={jest.fn()}
        onShowReasons={jest.fn()}
        hasTouched={false}
      />,
    );
  }

  it("names the savings in the lead and lets nothing match", async () => {
    const view = await renderStep(withSaving).view;
    expect(view.getAllByTestId("reconcile-suggestion")[2]).toHaveTextContent(
      /Vacances/,
    );
    expect(
      view.getByText("home.reconcile.compare.leadExpenseSaving"),
    ).toBeTruthy();
    const actions = await renderActions(withSaving);
    expect(
      actions.getByText("home.reconcile.compare.nothingMatches"),
    ).toBeTruthy();
  });

  it("keeps the card's lead with a « Je dois » row", async () => {
    const view = await renderStep(withSaving, { hasOwe: true }).view;
    expect(view.getByText("home.reconcile.compare.leadCard")).toBeTruthy();
  });

  it("keeps « Aucune dépense ne correspond » when the saving comes from « Voir les autres », as on the web", async () => {
    const pilier: BudgetLine = {
      ...vacances,
      id: "l-pilier",
      name: "3e pilier",
      amount: 5000,
    };
    const input = { ...happyPath, budgetLines: [assurance, pilier] };
    expect(buildComparison(input).others.map(({ id }) => id)).toContain(
      "l-pilier",
    );
    const shown = buildComparison({ ...input, showOthers: true });
    expect(shown.suggestions.map(({ id }) => id)).toContain("l-pilier");

    const actions = await renderActions(shown);
    expect(
      actions.getByText("home.reconcile.compare.noExpenseMatches"),
    ).toBeTruthy();
  });

  it("keeps the expense texts without a saving", async () => {
    const comparison = buildComparison(happyPath);
    const view = await renderStep(comparison).view;
    expect(view.getByText("home.reconcile.compare.leadExpense")).toBeTruthy();
    const actions = await renderActions(comparison);
    expect(
      actions.getByText("home.reconcile.compare.noExpenseMatches"),
    ).toBeTruthy();
  });
});

it("asks about less on the accounts with a true minus, as on web and iOS", async () => {
  const view = await renderStep(
    buildComparison({
      ...happyPath,
      onAccountsCents: 50_000,
      budgetLines: [],
      transactions: [],
    }),
  ).view;

  expect(view.getByTestId("reconcile-large-gap")).toHaveTextContent(
    "home.reconcile.compare.largeGapQuestion:−550 CHF",
  );
});

describe("with a separated account chosen", () => {
  const chantier = {
    ...contractAssets()[0],
    id: "chantier",
    name: "Chantier Dupont",
    separatedFromBudget: true,
    latestValue: 20_000,
  };
  const onBank = {
    ...happyPath,
    budgetLines: [],
    transactions: [],
    realizedBalance: 5000,
    onAccountsCents: 2_500_000,
    chosen: [chantier],
  };

  it("replaces « Sur tes comptes » by the bank, what the account holds and the budget's share (CA3)", async () => {
    const view = await renderStep(buildComparison(onBank)).view;

    expect(view.getByTestId("reconcile-matched")).toHaveTextContent(
      /^home\.reconcile\.compare\.atBank25’000 CHF.*deduction:Chantier Dupont−20’000 CHF.*forBudget5’000 CHF.*toSpend/,
    );
    expect(view.queryByText("home.reconcile.compare.onAccounts")).toBeNull();
  });

  it("keeps the breakdown above « Dans Pulpe, déjà coché » while a gap remains", async () => {
    const view = await renderStep(
      buildComparison({ ...onBank, onAccountsCents: 2_200_000 }),
    ).view;

    expect(view.getByTestId("reconcile-figures")).toHaveTextContent(
      /atBank22’000 CHF.*−20’000 CHF.*forBudget2’000 CHF.*inPulpe5’000 CHF/,
    );
  });

  it("shows an overdrawn account with a plus (CA7)", async () => {
    const view = await renderStep(
      buildComparison({
        ...onBank,
        onAccountsCents: 2_500_000,
        chosen: [{ ...chantier, latestValue: -500 }],
      }),
    ).view;

    expect(view.getByTestId("reconcile-figures")).toHaveTextContent(
      /deduction:Chantier Dupont\+500 CHF.*forBudget25’500 CHF/,
    );
  });
});

describe("the account worth the gap and the earlier rows (PUL-388)", () => {
  const dupont = {
    ...contractAssets()[0],
    id: "dupont",
    name: "Chantier Dupont",
    separatedFromBudget: true,
    latestValue: 20_000,
  };
  const carreleur: Transaction = {
    ...essence,
    id: "t-carreleur",
    name: "Carreleur",
    amount: 3000,
    accountId: "dupont",
  };
  const unchosen = buildComparison({
    ...happyPath,
    budgetLines: [],
    transactions: [],
    realizedBalance: 5000,
    onAccountsCents: 2_500_000,
    offered: [dupont],
  });

  it("asks under the gap, in the one-line wording, and hands the account to « Oui, le retirer »", async () => {
    const { props, view: pending } = renderStep(unchosen);
    const view = await pending;

    expect(view.getByTestId("reconcile-gap-match")).toHaveTextContent(
      /gapMatchesOne:Chantier Dupont\|20’000\sCHF/,
    );
    await fireEvent.press(
      view.getByText("home.reconcile.compare.gapMatchesTake"),
    );
    expect(props.onTakeGapMatch).toHaveBeenCalledWith("dupont");
  });

  it("names the account in the accessible name of « Oui, le retirer »", async () => {
    const view = await renderStep(unchosen).view;

    expect(
      view.getByLabelText(
        "home.reconcile.compare.gapMatchesTake, Chantier Dupont",
      ),
    ).toBeTruthy();
  });

  it("words it for several balance lines, and says nothing without a match", async () => {
    const several = await renderStep(unchosen, { hasSeveralBalances: true })
      .view;
    expect(several.getByTestId("reconcile-gap-match")).toHaveTextContent(
      /gapMatchesMany/,
    );

    const none = await renderStep(buildComparison(happyPath)).view;
    expect(none.queryByTestId("reconcile-gap-match")).toBeNull();
  });

  it("names the month of an earlier row, and leaves its prévision's line empty", async () => {
    const comparison = buildComparison({
      ...happyPath,
      budgetLines: [],
      transactions: [],
      realizedBalance: 5000,
      onAccountsCents: 2_200_000,
      chosen: [dupont],
      offered: [dupont],
      earlier: {
        months: [
          {
            budgetId: "00000000-0000-4000-8000-0000000000b0",
            month: 10,
            year: 2025,
            separatedAccounts: [
              {
                accountId: "dupont",
                accountName: "",
                budgetLines: [],
                transactions: [carreleur],
              },
            ],
          },
        ],
        period: { month: 11, year: 2026 },
      },
    });
    const view = await renderStep(comparison).view;

    expect(view.getByTestId("reconcile-suggestion")).toHaveTextContent(
      /earlierRow:Carreleur\|octobre 2025/,
    );
  });

  it("keeps an earlier month's row checked while its write is still in flight", async () => {
    const earlier = (checkedAt: string | null, touched = {}) =>
      buildComparison({
        ...touched,
        ...happyPath,
        budgetLines: [],
        transactions: [],
        realizedBalance: 5000,
        onAccountsCents: 2_200_000,
        chosen: [dupont],
        offered: [dupont],
        earlier: {
          months: [
            {
              budgetId: "00000000-0000-4000-8000-0000000000b0",
              month: 10,
              year: 2025,
              separatedAccounts: [
                {
                  accountId: "dupont",
                  accountName: "",
                  budgetLines: [],
                  transactions: [{ ...carreleur, checkedAt }],
                },
              ],
            },
          ],
          period: { month: 11, year: 2026 },
        },
      });
    const before = earlier(null);
    const { props, view: pending } = renderStep(before);
    const view = await pending;
    const after = earlier(STAMP, {
      touched: [{ row: before.suggestions[0], index: 0, isChecked: true }],
      onList: true,
    });
    const checked = (value: boolean) =>
      expect(view.getByTestId("reconcile-suggestion")).toHaveProp(
        "accessibilityState",
        expect.objectContaining({ checked: value }),
      );
    checked(false);

    await view.rerender(
      <ReconcileCompareStep
        {...props}
        comparison={after}
        checkingId="t-carreleur"
      />,
    );
    checked(true);
    await view.rerender(
      <ReconcileCompareStep {...props} comparison={after} checkingId={null} />,
    );
    checked(true);
  });
});

describe("the footer once a row was checked (PUL-398 CA9)", () => {
  const first = buildComparison(happyPath);
  const touchedRow = [{ row: first.suggestions[1], index: 1, isChecked: true }];
  const renderActions = (
    comparison: ReturnType<typeof buildComparison>,
    hasTouched: boolean,
  ) => {
    const onDismiss = jest.fn();
    const view = render(
      <ReconcileCompareActions
        comparison={comparison}
        currency="CHF"
        isBusy={false}
        isRecordBlocked={false}
        isRecording={false}
        onLeave={jest.fn()}
        onDismiss={onDismiss}
        onRecord={jest.fn()}
        onShowReasons={jest.fn()}
        hasTouched={hasTouched}
      />,
    );
    return { view, onDismiss };
  };

  it("offers « Continuer » beside « Aucune dépense ne correspond » while a gap remains", async () => {
    const remaining = buildComparison({
      ...happyPath,
      touched: touchedRow,
      onList: true,
    });
    expect(remaining.screen).toBe("suggestions");
    expect(remaining.gap).not.toBe(0);
    const { view, onDismiss } = renderActions(remaining, true);
    const actions = await view;

    expect(
      actions.getByText("home.reconcile.compare.noExpenseMatches"),
    ).toBeTruthy();
    expect(actions.getByText("home.reconcile.compare.leaveAsIs")).toBeTruthy();
    expect(
      actions.queryByText("home.reconcile.compare.matchedContinue"),
    ).toBeNull();
    await fireEvent.press(actions.getByText("home.reconcile.compare.continue"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps the first buttons before any check, and shows only « C'est bon » at gap zero", async () => {
    const untouched = await renderActions(first, false).view;
    expect(untouched.queryByText("home.reconcile.compare.continue")).toBeNull();
    expect(
      untouched.getByText("home.reconcile.compare.noExpenseMatches"),
    ).toBeTruthy();

    const closed = await renderActions(
      buildComparison({
        ...happyPath,
        realizedBalance: 950,
        transactions: [{ ...essence, checkedAt: STAMP }],
        touched: touchedRow,
        onList: true,
      }),
      true,
    ).view;
    expect(
      closed.getByText("home.reconcile.compare.matchedContinue"),
    ).toBeTruthy();
    expect(
      closed.queryByText("home.reconcile.compare.noExpenseMatches"),
    ).toBeNull();
    expect(closed.queryByText("home.reconcile.compare.continue")).toBeNull();
  });
});
