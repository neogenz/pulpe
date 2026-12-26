import {
  type BudgetLine,
  templateLinesBulkOperationsSchema,
} from "pulpe-shared";
import { act, fireEvent, render } from "@testing-library/react-native";

import { budgetLine } from "@/core/testing/budget-line";
import {
  COMPTE_COMMUN,
  COMPTE_COURANT,
  contractAssets,
  counterpartAccounts,
  CREDIT_AUTO,
  DUPONT,
  LIVRET,
  REVOLUT,
} from "@/core/testing/net-worth-accounts";

import { BudgetLineSheet } from "./budget-line-sheet";

const mockRefetchStaleNetWorth = jest.fn();
let mockAccounts: {
  isFlagOn: boolean;
  defaultAccountId: string | null;
  assets: ReturnType<typeof contractAssets>;
} = { isFlagOn: false, defaultAccountId: null, assets: contractAssets() };
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => mockAccounts.isFlagOn,
}));
jest.mock("@/features/net-worth/net-worth-queries", () => ({
  useNetWorth: () => ({ data: { assets: mockAccounts.assets } }),
  refetchStaleNetWorth: () => mockRefetchStaleNetWorth(),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { defaultAccountId: mockAccounts.defaultAccountId },
  }),
}));

let mockDetails: unknown;
jest.mock("@/features/budgets/budget-queries", () => ({
  useBudgetDetails: () => ({ data: mockDetails }),
}));

const mockCreate = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};
const mockUpdate = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};
const mockSpread = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};

const mockEveryMonth = {
  mutate: jest.fn(),
  reset: jest.fn(),
  isPending: false,
  isError: false,
};
jest.mock("@/features/templates/template-queries", () => ({
  useBulkTemplateLines: () => mockEveryMonth,
}));
jest.mock("../budget-line-mutations", () => ({
  useCreateBudgetLine: () => mockCreate,
  useUpdateBudgetLine: () => mockUpdate,
}));
jest.mock("../spread/spread-queries", () => ({
  useCreateSpread: () => mockSpread,
}));
jest.mock("react-native-quick-crypto", () => ({
  randomUUID: () => "spread-1",
}));
// Keys by default; the French text of the effect block and the counterpart
// field, where a spec reads them.
let mockIsFrench = false;
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      mockIsFrench && /^(budgets\.impact|netWorth\.link)/.test(key)
        ? jest
            .requireActual("@/core/i18n/i18n")
            .translateForLocale("fr", key, options)
        : key,
  }),
}));
jest.mock("@/core/ui/haptics", () => ({
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("../spread/components/spread-form-section", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    SpreadFormSection: ({
      cells,
      minimumMonths,
      onChangeMode,
      onChangeLength,
    }: {
      cells: unknown[];
      minimumMonths: number;
      onChangeMode?: (mode: string) => void;
      onChangeLength: (length: number) => void;
    }) => (
      <View>
        <Text>{`months:${cells.length}, least:${minimumMonths}`}</Text>
        <Pressable onPress={() => onChangeLength(1)}>
          <Text>one month</Text>
        </Pressable>
        <Pressable onPress={() => onChangeMode?.("perMonth")}>
          <Text>mode:perMonth</Text>
        </Pressable>
      </View>
    ),
  };
});
jest.mock("./savings-goal-links", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    SavingsGoalLinks: ({
      line,
      onNavigate,
    }: {
      line: { savingsGoalId: string | null };
      onNavigate: () => void;
    }) => (
      <Pressable
        accessibilityLabel={`open-goal-${line.savingsGoalId}`}
        onPress={onNavigate}
      >
        <Text>{line.savingsGoalId}</Text>
      </Pressable>
    ),
  };
});

const baseProps = {
  isVisible: true,
  onDismiss: jest.fn(),
  budgetId: "budget-1",
  anchor: { year: 2026, month: 8 },
  currency: "CHF" as const,
  onSaved: jest.fn(),
};
const AMOUNT_LABEL = "common.amountInCurrency";
const emptyMonth = {
  budget: { templateId: "template-1", rollover: 0 },
  budgetLines: [],
  transactions: [],
  separatedAccounts: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDetails = undefined;
  mockIsFrench = false;
  for (const mutation of [mockCreate, mockUpdate, mockSpread, mockEveryMonth])
    Object.assign(mutation, { isPending: false, isError: false });
  mockAccounts = {
    isFlagOn: false,
    defaultAccountId: null,
    assets: contractAssets(),
  };
});

async function fill(
  view: Awaited<ReturnType<typeof render>>,
  amount = 120,
  name = "Loyer",
) {
  await fireEvent.changeText(view.getByLabelText(AMOUNT_LABEL), String(amount));
  await fireEvent.changeText(
    view.getByLabelText("budgets.mutations.name"),
    name,
  );
}

it("rereads the stale accounts each time the sheet opens, so the impact is not computed from an old net worth", async () => {
  const view = await render(
    <BudgetLineSheet {...baseProps} isVisible={false} />,
  );
  expect(mockRefetchStaleNetWorth).not.toHaveBeenCalled();
  await view.rerender(<BudgetLineSheet {...baseProps} isVisible />);
  expect(mockRefetchStaleNetWorth).toHaveBeenCalledTimes(1);
});

it("creates a forecast and clears its amount for the next one", async () => {
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fill(view);
  await fireEvent.press(view.getByText("vocabulary.kind.saving"));
  await fireEvent.press(view.getByText("vocabulary.recurrence.one_off"));
  await fireEvent.press(view.getByText("budgets.mutations.add"));

  expect(mockCreate.mutate).toHaveBeenCalledWith(
    {
      budgetId: "budget-1",
      name: "Loyer",
      amount: 120,
      kind: "saving",
      recurrence: "one_off",
      isManuallyAdjusted: false,
    },
    expect.any(Object),
  );

  await act(() => mockCreate.mutate.mock.calls[0][1].onSuccess());
  expect(view.getByLabelText(AMOUNT_LABEL)).toHaveDisplayValue("");
  await fill(view, 15);
  await fireEvent.press(view.getByText("budgets.mutations.add"));
  expect(mockCreate.mutate).toHaveBeenLastCalledWith(
    expect.objectContaining({ amount: 15 }),
    expect.any(Object),
  );
});

it("updates an existing forecast without echoing untouched fields", async () => {
  const line = {
    id: "line-1",
    budgetId: "budget-1",
    name: "Old",
    amount: 100,
    kind: "expense",
    recurrence: "one_off",
    templateLineId: "template-line-1",
    savingsGoalId: "goal-1",
    assetId: "asset-1",
    sourceSavingsGoalId: null,
  } as BudgetLine;
  const view = await render(<BudgetLineSheet {...baseProps} line={line} />);
  await fill(view, 500, "New");
  // The frequency is told, not asked: it is set in the model, and only this month changes.
  expect(view.queryByText("vocabulary.recurrence.fixed")).toBeNull();
  expect(view.queryByText("budgets.mutations.forecast.when")).toBeNull();
  expect(view.getByText("budgets.mutations.forecast.frequency")).toBeTruthy();
  await fireEvent.press(view.getByText("budgets.mutations.save"));

  expect(mockUpdate.mutate).toHaveBeenCalledWith(
    {
      id: "line-1",
      name: "New",
      amount: 500,
      isManuallyAdjusted: true,
    },
    expect.any(Object),
  );
  expect(mockUpdate.mutate.mock.calls[0][0]).not.toHaveProperty(
    "savingsGoalId",
  );
  expect(mockUpdate.mutate.mock.calls[0][0]).not.toHaveProperty("assetId");
});

it("keeps a withdrawal planned from a goal a Revenu, and its other fields editable", async () => {
  const line = budgetLine({
    name: "Old",
    kind: "income",
    sourceSavingsGoalId: "goal-1",
  });
  const view = await render(<BudgetLineSheet {...baseProps} line={line} />);
  await fill(view, 500, "New");
  await fireEvent.press(view.getByText("vocabulary.kind.expense"));
  await fireEvent.press(view.getByText("budgets.mutations.save"));

  expect(mockUpdate.mutate).toHaveBeenCalledWith(
    {
      id: "line-1",
      name: "New",
      amount: 500,
    },
    expect.any(Object),
  );
});

it("closes the sheet before opening its linked savings goal", async () => {
  const line = {
    id: "line-1",
    budgetId: "budget-1",
    name: "Voyage",
    amount: 100,
    kind: "saving",
    recurrence: "fixed",
    templateLineId: "template-line-1",
    savingsGoalId: "goal-1",
    sourceSavingsGoalId: null,
  } as BudgetLine;
  const view = await render(<BudgetLineSheet {...baseProps} line={line} />);

  await fireEvent.press(view.getByLabelText("open-goal-goal-1"));

  expect(baseProps.onDismiss).toHaveBeenCalledTimes(1);
  expect(mockUpdate.mutate).not.toHaveBeenCalled();
});

it("spreads a total or monthly amount over the selected window", async () => {
  const total = await render(<BudgetLineSheet {...baseProps} />);
  await fill(total);
  await fireEvent.press(total.getByText("budgets.detail.spread"));
  await fireEvent.press(total.getByText("budgets.mutations.forecast.reserve"));
  expect(mockSpread.mutate).toHaveBeenCalledWith(
    expect.objectContaining({
      name: "Loyer",
      mode: "total",
      totalAmount: 120,
      spreadGroupId: "spread-1",
      months: [
        { year: 2026, month: 8 },
        { year: 2026, month: 9 },
        { year: 2026, month: 10 },
        { year: 2026, month: 11 },
        { year: 2026, month: 12 },
        { year: 2027, month: 1 },
      ],
    }),
    expect.any(Object),
  );

  const monthly = await render(<BudgetLineSheet {...baseProps} />);
  await fill(monthly);
  await fireEvent.press(monthly.getByText("budgets.detail.spread"));
  await fireEvent.press(monthly.getByText("mode:perMonth"));
  await fireEvent.press(
    monthly.getByText("budgets.mutations.forecast.reserve"),
  );
  expect(mockSpread.mutate).toHaveBeenLastCalledWith(
    expect.objectContaining({
      mode: "perMonth",
      perMonthAmount: 120,
    }),
    expect.any(Object),
  );
});

it("opens a spread on six months, and never sends fewer than two", async () => {
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fill(view);
  await fireEvent.press(view.getByText("budgets.detail.spread"));
  expect(view.getByText("months:6, least:2")).toBeTruthy();

  await fireEvent.press(view.getByText("one month"));
  const submit = view.getByRole("button", { name: /reserve$/ });
  expect(submit).toBeDisabled();
  await fireEvent.press(submit);
  expect(mockSpread.mutate).not.toHaveBeenCalled();
});

it("asks « Quand ? » once, with the amount captioned by what it covers", async () => {
  mockDetails = emptyMonth;
  const view = await render(<BudgetLineSheet {...baseProps} />);

  // « Une fois » first: « Chaque mois » writes into every month after this one.
  expect(view.getByText("budgets.mutations.forecast.when")).toBeTruthy();
  expect(view.queryByText("budgets.mutations.forecast.perMonth")).toBeNull();

  await fireEvent.press(view.getByText("vocabulary.recurrence.fixed"));
  expect(view.getByText("budgets.mutations.forecast.perMonth")).toBeTruthy();

  await fireEvent.press(view.getByText("budgets.detail.spread"));
  expect(view.getByText("budgets.mutations.forecast.inTotal")).toBeTruthy();
  await fireEvent.press(view.getByText("mode:perMonth"));
  expect(view.getByText("budgets.mutations.forecast.perMonth")).toBeTruthy();
});

it.each([
  ["a closed month", { ...emptyMonth }, true],
  ["a month whose model is not known", undefined, false],
])("keeps « Chaque mois » out of reach of %s", async (_, details, isClosed) => {
  mockDetails = details;
  const view = await render(
    <BudgetLineSheet {...baseProps} isEveryMonthDisabled={isClosed} />,
  );
  await fill(view);

  await fireEvent.press(view.getByText("vocabulary.recurrence.fixed"));
  await fireEvent.press(view.getByText("budgets.mutations.add"));
  expect(mockCreate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ recurrence: "one_off" }),
    expect.any(Object),
  );
});

it("writes « Chaque mois » into the model and the budgets made from it, never in this month alone", async () => {
  mockDetails = emptyMonth;
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fill(view, 50, " Salle de sport ");
  await fireEvent.press(view.getByText("vocabulary.recurrence.fixed"));
  await fireEvent.press(view.getByText("budgets.mutations.add"));

  expect(mockCreate.mutate).not.toHaveBeenCalled();
  const [{ templateId, operations }, { onSuccess }] =
    mockEveryMonth.mutate.mock.calls[0];
  expect(templateId).toBe("template-1");
  expect(operations).toEqual({
    create: [
      {
        name: "Salle de sport",
        amount: 50,
        kind: "expense",
        recurrence: "fixed",
        description: "",
      },
    ],
    update: [],
    delete: [],
    propagateToBudgets: true,
  });
  expect(templateLinesBulkOperationsSchema.safeParse(operations).success).toBe(
    true,
  );

  await act(() => onSuccess());
  expect(baseProps.onSaved).toHaveBeenCalledWith(true);
});

it("keeps the form as typed when the model refuses the line", async () => {
  mockDetails = emptyMonth;
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fill(view, 50, "Salle de sport");
  await fireEvent.press(view.getByText("vocabulary.recurrence.fixed"));
  mockEveryMonth.isError = true;
  await view.rerender(<BudgetLineSheet {...baseProps} />);

  expect(view.getByText("budgets.mutations.forecast.error")).toBeOnTheScreen();
  expect(view.getByLabelText("budgets.mutations.name")).toHaveDisplayValue(
    "Salle de sport",
  );
  expect(baseProps.onSaved).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText("budgets.mutations.add"));
  expect(mockEveryMonth.mutate).toHaveBeenCalledTimes(1);
});

it("opens on the nature of the section that asked for a new forecast", async () => {
  const view = await render(
    <BudgetLineSheet {...baseProps} initialKind="saving" />,
  );
  await fill(view);

  await fireEvent.press(view.getByText("budgets.mutations.add"));

  expect(mockCreate.mutate).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "saving" }),
    expect.any(Object),
  );
});

it("offers no spread to an income", async () => {
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fireEvent.press(view.getByText("vocabulary.kind.income"));

  expect(view.queryByText("budgets.detail.spread")).toBeNull();
});

it("blocks dismissal while pending and keeps a rejected form editable", async () => {
  mockCreate.isPending = true;
  const view = await render(<BudgetLineSheet {...baseProps} />);
  await fill(view, 120, "Retry me");
  const close = view.getByRole("button", { name: "common.close" });
  expect(close).toBeDisabled();
  await fireEvent.press(close);
  expect(baseProps.onDismiss).not.toHaveBeenCalled();

  Object.assign(mockCreate, { isPending: false, isError: true });
  await view.rerender(<BudgetLineSheet {...baseProps} />);
  expect(view.getByText("budgets.mutations.forecast.error")).toBeOnTheScreen();
  expect(close).toBeEnabled();
  expect(view.getByLabelText("budgets.mutations.name")).toHaveDisplayValue(
    "Retry me",
  );
});

describe("« Compte » (PUL-378)", () => {
  const forecast = {
    id: "line-1",
    budgetId: "budget-1",
    name: "Courses",
    amount: 400,
    kind: "expense",
    recurrence: "one_off",
    templateLineId: null,
    savingsGoalId: null,
    assetId: null,
    accountId: COMPTE_COURANT,
    sourceSavingsGoalId: null,
    isManuallyAdjusted: false,
  } as BudgetLine;

  /** « Compte » is one field; its list opens in a sheet over the form. */
  const openAccounts = (view: Awaited<ReturnType<typeof render>>) =>
    fireEvent.press(view.getByTestId("account-field"));

  beforeEach(() => {
    mockAccounts = {
      isFlagOn: true,
      defaultAccountId: null,
      assets: contractAssets(),
    };
  });

  it("CA1 lists the elements, and CA2 hides them with the flag off", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await openAccounts(view);
    for (const name of ["Compte courant", "Revolut", "Livret", "Leasing"]) {
      expect(view.getByText(name)).toBeTruthy();
    }

    mockAccounts = { ...mockAccounts, isFlagOn: false };
    const off = await render(<BudgetLineSheet {...baseProps} />);
    expect(off.queryByTestId("account-field")).toBeNull();
  });

  it("CA2 sends no account with the flag off", async () => {
    mockAccounts = { ...mockAccounts, isFlagOn: false };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view);
    await fireEvent.press(view.getByText("budgets.mutations.add"));

    expect(mockCreate.mutate.mock.calls[0][0]).not.toHaveProperty("accountId");
  });

  it("CA3 creates on « Aucun » by default, and sends null", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view);
    await fireEvent.press(view.getByText("budgets.mutations.add"));

    expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
      accountId: null,
    });
  });

  it("CA29 prefills the default account, and CA23 gives the spread the same one", async () => {
    mockAccounts = { ...mockAccounts, defaultAccountId: COMPTE_COURANT };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    expect(
      view.getByRole("button", {
        name: "netWorth.account.labelExpense, Compte courant",
      }),
    ).toBeTruthy();
    await fill(view);
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
      accountId: COMPTE_COURANT,
    });

    await fireEvent.press(view.getByText("budgets.detail.spread"));
    await fireEvent.press(view.getByText("budgets.mutations.forecast.reserve"));
    expect(mockSpread.mutate.mock.calls[0][0]).toMatchObject({
      accountId: COMPTE_COURANT,
    });
  });

  it("CA26 leaves the account out of an edit that does not touch it", async () => {
    const view = await render(
      <BudgetLineSheet {...baseProps} line={forecast} />,
    );
    await fill(view, 450, "Courses");
    await fireEvent.press(view.getByText("budgets.mutations.save"));

    expect(mockUpdate.mutate.mock.calls[0][0]).not.toHaveProperty("accountId");
  });

  it("sends the account the edit moved to, « Aucun » as null", async () => {
    const view = await render(
      <BudgetLineSheet {...baseProps} line={forecast} />,
    );
    await openAccounts(view);
    await fireEvent.press(view.getByText("Revolut"));
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[0][0]).toMatchObject({
      accountId: REVOLUT,
    });

    await openAccounts(view);
    await fireEvent.press(view.getByTestId("account-none"));
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[1][0]).toMatchObject({
      accountId: null,
    });
  });

  it("PUL-392 CA2 the « Compte » list does not offer the element the line already feeds", async () => {
    const savings = {
      ...forecast,
      kind: "saving",
      assetId: LIVRET,
      accountId: null,
    } as BudgetLine;
    const view = await render(
      <BudgetLineSheet {...baseProps} line={savings} />,
    );
    await openAccounts(view);

    expect(view.queryByTestId(`account-${LIVRET}`)).toBeNull();
    expect(view.getByTestId(`account-${COMPTE_COURANT}`)).toBeTruthy();
  });

  it("CA24 an archived element is no longer offered, a debt still is", async () => {
    mockAccounts = {
      ...mockAccounts,
      assets: contractAssets([{}, { archivedAt: "2026-11-02T00:00:00.000Z" }]),
    };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await openAccounts(view);

    expect(view.queryByText("Revolut")).toBeNull();
    expect(view.getByText("Leasing")).toBeTruthy();
  });
});

describe("Compte d'en face (PUL-392)", () => {
  const FIELD = "counterpart-field";
  const OWN = "netWorth.link.ownLabel";
  const NONE = "netWorth.account.none";
  const forecast = {
    id: "line-1",
    budgetId: "budget-1",
    name: "Ma part",
    amount: 1500,
    kind: "expense",
    recurrence: "fixed",
    templateLineId: null,
    savingsGoalId: null,
    assetId: COMPTE_COMMUN,
    accountId: COMPTE_COURANT,
    sourceSavingsGoalId: null,
    isManuallyAdjusted: false,
  } as BudgetLine;
  type View = Awaited<ReturnType<typeof render>>;
  const press = (view: View, id: string) =>
    fireEvent.press(view.getByTestId(id));
  const pickAccount = async (view: View, id: string | null) => {
    await press(view, "account-field");
    await press(view, `account-${id ?? "none"}`);
  };
  const pickCounterpart = async (view: View, id: string | null) => {
    await press(view, FIELD);
    await press(view, `account-${id ?? "none"}`);
  };
  const kind = (view: View, value: string) =>
    fireEvent.press(view.getByText(`vocabulary.kind.${value}`));

  beforeEach(() => {
    mockAccounts = {
      isFlagOn: true,
      defaultAccountId: null,
      assets: counterpartAccounts(),
    };
  });

  it("CA1 offers « Aucun », the debts, then the separated accounts, never Livret", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await pickAccount(view, COMPTE_COURANT);
    await press(view, FIELD);

    expect(view.getByRole("button", { name: `${OWN}, ${NONE}` })).toBeTruthy();
    expect(view.getByTestId("account-none")).toBeTruthy();
    for (const name of ["Crédit auto", "Chantier Dupont", "Compte commun"]) {
      expect(view.getByText(name)).toBeTruthy();
    }
    expect(view.getByText("netWorth.account.separatedGroup")).toBeTruthy();
    expect(view.getAllByText("netWorth.account.separatedBadge")).toHaveLength(
      2,
    );
    expect(view.queryByText("Livret")).toBeNull();
  });

  it("CA2 an Épargne is paid into, a Revenu is drawn from, and the body carries assetId", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await kind(view, "saving");
    await fill(view);
    await pickCounterpart(view, COMPTE_COMMUN);
    expect(
      view.getByRole("button", { name: `${OWN}, Compte commun` }),
    ).toBeTruthy();
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
      kind: "saving",
      assetId: COMPTE_COMMUN,
    });

    await kind(view, "income");
    expect(
      view.getByRole("button", { name: /^netWorth\.link\.drawnLabel, / }),
    ).toBeTruthy();
    await pickCounterpart(view, DUPONT);
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[1][0]).toMatchObject({
      kind: "income",
      assetId: DUPONT,
    });
  });

  it("CA2 the flag off hides the field and keeps today's body", async () => {
    mockAccounts = { ...mockAccounts, isFlagOn: false };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    expect(view.queryByTestId(FIELD)).toBeNull();
    await fill(view);
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[0][0]).not.toHaveProperty("assetId");
  });

  it("CA3 a separated « Compte » turns a Dépense into « Dette remboursée » and clears the counterpart", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view);
    await pickCounterpart(view, COMPTE_COMMUN);
    await pickAccount(view, DUPONT);

    expect(
      view.getByRole("button", {
        name: "netWorth.link.oweLabel, netWorth.account.none",
      }),
    ).toBeTruthy();
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
      accountId: DUPONT,
    });
    expect(mockCreate.mutate.mock.calls[0][0]).not.toHaveProperty("assetId");
  });

  it("CA3 a separated « Compte » removes the field from an Épargne and a Revenu", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await pickAccount(view, DUPONT);
    for (const value of ["saving", "income"]) {
      await kind(view, value);
      expect(view.queryByTestId(FIELD)).toBeNull();
    }
  });

  it("CA4 CA11 shows the disponible, then each account in the way the money goes", async () => {
    mockIsFrench = true;
    mockDetails = {
      budget: { rollover: 0 },
      budgetLines: [
        {
          id: "salary",
          budgetId: "budget-1",
          name: "Salaire",
          amount: 6000,
          kind: "income",
          recurrence: "fixed",
          accountId: COMPTE_COURANT,
          assetId: null,
          checkedAt: null,
        },
      ],
      transactions: [],
      separatedAccounts: [],
    };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await pickAccount(view, COMPTE_COURANT);
    await fill(view, 1500, "Ma part");
    await pickCounterpart(view, COMPTE_COMMUN);

    const block = view.getByLabelText(/avant 5’000, après 3’500/);
    const reading = block.props.accessibilityLabel as string;
    expect(reading).toMatch(/avant 6’000, après 4’500/);
    expect(reading.indexOf("Compte courant")).toBeLessThan(
      reading.indexOf("Compte commun, avant 4’000, après 5’500"),
    );
  });

  it("PUL-396 says « hors budget » once a separated account is the « Compte »", async () => {
    mockIsFrench = true;
    mockDetails = {
      budget: { rollover: 0 },
      budgetLines: [],
      transactions: [],
      separatedAccounts: [],
    };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view, 300, "Menuisier");
    expect(view.queryByText(/reste hors budget/)).toBeNull();

    await pickAccount(view, DUPONT);

    expect(view.getByText(/^Chantier Dupont .*hors budget/)).toBeTruthy();
    expect(view.getByLabelText(/Chantier Dupont .*hors budget/)).toBeTruthy();
  });

  it("CA9 a change of nature keeps the counterpart from Dépense to Épargne, then clears it for a Revenu", async () => {
    const view = await render(
      <BudgetLineSheet {...baseProps} line={forecast} />,
    );
    await kind(view, "saving");
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[0][0]).toEqual({
      id: "line-1",
      kind: "saving",
      assetId: COMPTE_COMMUN,
    });

    await kind(view, "income");
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[1][0]).toEqual({
      id: "line-1",
      kind: "income",
      assetId: null,
    });
  });

  it("CA14 an edit of the amount alone keeps the field and sends no assetId", async () => {
    const view = await render(
      <BudgetLineSheet {...baseProps} line={forecast} />,
    );
    expect(
      view.getByRole("button", { name: `${OWN}, Compte commun` }),
    ).toBeTruthy();
    await fill(view, 1600, "Ma part");
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[0][0]).toEqual({
      id: "line-1",
      amount: 1600,
    });
  });

  it("CA13 a saved Revenu shows its origin read-only and sends no assetId", async () => {
    const income = {
      ...forecast,
      kind: "income",
      assetId: DUPONT,
    } as BudgetLine;
    const view = await render(<BudgetLineSheet {...baseProps} line={income} />);
    expect(view.getByText("netWorth.link.drawnFrom")).toBeTruthy();
    expect(view.getByText("Chantier Dupont")).toBeTruthy();
    expect(view.queryByTestId(FIELD)).toBeNull();

    await press(view, "account-field");
    expect(view.queryByTestId(`account-${DUPONT}`)).toBeNull();
    await press(view, `account-${COMPTE_COURANT}`);

    await fill(view, 1600, "Ma part");
    await fireEvent.press(view.getByText("budgets.mutations.save"));
    expect(mockUpdate.mutate.mock.calls[0][0]).toEqual({
      id: "line-1",
      amount: 1600,
    });
  });

  it("PUL-392 CA2 the counterpart list never offers the « Compte », and the « Compte » list never offers the counterpart", async () => {
    mockAccounts = { ...mockAccounts, defaultAccountId: COMPTE_COURANT };
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await kind(view, "saving");
    await press(view, FIELD);
    expect(view.queryByTestId(`account-${COMPTE_COURANT}`)).toBeNull();
    expect(view.getByTestId(`account-${LIVRET}`)).toBeTruthy();
    await press(view, `account-${LIVRET}`);

    await press(view, "account-field");
    expect(view.queryByTestId(`account-${LIVRET}`)).toBeNull();
    expect(view.getByTestId(`account-${COMPTE_COURANT}`)).toBeTruthy();
  });

  it("CA10 offers to make a separated Épargne an Expense, and keeps the amount, « Compte » and link", async () => {
    mockIsFrench = true;
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fireEvent.press(view.getByText("vocabulary.kind.saving"));
    await pickAccount(view, COMPTE_COURANT);
    await fill(view, 1500, "Ma part");
    await pickCounterpart(view, COMPTE_COMMUN);
    expect(
      view.getByText(
        "Si ces 1’500 paient un loyer ou des courses, c'est une Dépense.",
      ),
    ).toBeTruthy();

    await fireEvent.press(view.getByText("En faire une Dépense"));
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    expect(mockCreate.mutate.mock.calls[0][0]).toMatchObject({
      kind: "expense",
      amount: 1500,
      accountId: COMPTE_COURANT,
      assetId: COMPTE_COMMUN,
    });
  });

  it("« Chaque mois » carries the separated « Compte » and the counterpart", async () => {
    mockDetails = emptyMonth;
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view);
    await fireEvent.press(view.getByText("vocabulary.recurrence.fixed"));
    await pickCounterpart(view, CREDIT_AUTO);
    await fireEvent.press(view.getByText("budgets.mutations.add"));
    await pickCounterpart(view, null);
    await pickAccount(view, DUPONT);
    await fireEvent.press(view.getByText("budgets.mutations.add"));

    const [linked, separated] = mockEveryMonth.mutate.mock.calls.map(
      ([{ operations }]) => operations.create[0],
    );
    expect(linked).toMatchObject({ assetId: CREDIT_AUTO, accountId: null });
    expect(separated).toMatchObject({ accountId: DUPONT });
    expect(separated).not.toHaveProperty("assetId");
  });

  it("CA16 a spread carries the counterpart", async () => {
    const view = await render(<BudgetLineSheet {...baseProps} />);
    await fill(view);
    await pickCounterpart(view, CREDIT_AUTO);
    await fireEvent.press(view.getByText("budgets.detail.spread"));
    await fireEvent.press(view.getByText("budgets.mutations.forecast.reserve"));

    expect(mockSpread.mutate.mock.calls[0][0]).toMatchObject({
      assetId: CREDIT_AUTO,
    });
  });
});
