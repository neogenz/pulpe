import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { Asset, AssetHistoryTransfer, NetWorth } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  ANCIEN,
  COMPTE_COURANT,
  DUPONT,
  LYON,
  MARTIN,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";
import { expectAccountLine } from "@/core/testing/account-line";

import { TransferSheet } from "./transfer-sheet";

const mockCreate = { mutateAsync: jest.fn() };
const mockCreateCrossSide = { mutateAsync: jest.fn() };
const mockUpdate = { mutateAsync: jest.fn() };
const mockDelete = { mutateAsync: jest.fn() };
interface MockRead<T> {
  isSuccess?: boolean;
  isError?: boolean;
  data: T | undefined;
  refetch?: () => Promise<unknown>;
}
let mockPeriods: MockRead<{ id: string; month: number; year: number }[]> = {
  isSuccess: true,
  data: [{ id: "budget-nov", month: 11, year: 2026 }],
};
let mockSettings: MockRead<{ payDayOfMonth: number | null }> = {
  data: { payDayOfMonth: 1 },
};
const CROSS_SIDE_ID = "00000000-0000-4000-8000-0000000000aa";
let mockBudgetDetails = {
  data: {
    budget: { id: "budget-nov", rollover: 0 },
    budgetLines: [
      {
        id: "line-salary",
        budgetId: "budget-nov",
        name: "Salaire",
        amount: 6000,
        kind: "income",
        recurrence: "fixed",
        isManuallyAdjusted: false,
        checkedAt: null,
        accountId: COMPTE_COURANT,
        assetId: null,
      },
    ],
    transactions: [],
    separatedAccounts: [],
  },
};
let mockRate: { data?: { rate: number }; isError: boolean } = {
  data: { rate: 0.94 },
  isError: false,
};

jest.mock("../net-worth-queries", () => ({
  useCreateTransfer: () => mockCreate,
  useCreateCrossSideTransfer: () => mockCreateCrossSide,
  useUpdateTransfer: () => mockUpdate,
  useDeleteTransfer: () => mockDelete,
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => mockSettings,
}));
const mockRandomUUID = jest.fn(() => CROSS_SIDE_ID);
jest.mock("react-native-quick-crypto", () => ({
  randomUUID: () => mockRandomUUID(),
}));
const mockIsUnsavedCreate = jest.fn((_error: unknown) => false);
jest.mock("@/features/transactions/transaction-mutations", () => ({
  isUnsavedCreate: (error: unknown) => mockIsUnsavedCreate(error),
}));
jest.mock("@/features/budgets/budget-queries", () => ({
  // Like the API, a year's read holds only that year's budgets.
  useBudgetPeriods: (year: number | null) => ({
    ...mockPeriods,
    data: mockPeriods.data?.filter((budget) => budget.year === year),
  }),
  useBudgetDetails: () => mockBudgetDetails,
}));
jest.mock("@/features/account/currency-queries", () => ({
  useCurrencyRate: () => mockRate,
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@react-native-community/datetimepicker", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  return function DateTimePickerMock({
    onChange,
    maximumDate,
  }: {
    onChange: (event: { type: string }, date: Date) => void;
    maximumDate?: Date;
  }) {
    return (
      <Pressable
        onPress={() => onChange({ type: "set" }, new Date(2026, 10, 10, 15))}
      >
        <Text>select-10-november</Text>
        <Text>{`max:${maximumDate?.toISOString()}`}</Text>
      </Pressable>
    );
  };
});

const NOW = new Date(2026, 10, 12, 10);

function netWorth(assets: Asset[] = transferAccounts()): NetWorth {
  return {
    totals: { baseCurrency: "CHF" },
    categories: [],
    assets,
    rates: { EUR: 0.94 },
  } as unknown as NetWorth;
}

function withValues(values: Record<string, number>) {
  return transferAccounts().map((account) => ({
    ...account,
    latestValue: values[account.id] ?? account.latestValue,
  }));
}

function storedTransfer(
  overrides: Partial<AssetHistoryTransfer> = {},
): AssetHistoryTransfer {
  return {
    id: "00000000-0000-4000-8000-0000000000f1",
    fromAssetId: COMPTE_COURANT,
    toAssetId: REVOLUT,
    amount: 600,
    transferredAt: NOW.toISOString(),
    isCreation: false,
    label: { kind: "to", name: "Revolut", nameStartsWithVowel: false },
    ...overrides,
  };
}

async function open(props: Partial<Parameters<typeof TransferSheet>[0]> = {}) {
  const onDismiss = jest.fn();
  const view = await render(
    <PaperProvider>
      <TransferSheet
        netWorth={netWorth()}
        fromId={COMPTE_COURANT}
        onDismiss={onDismiss}
        {...props}
      />
    </PaperProvider>,
  );
  return { view, onDismiss };
}

const amountField = (view: Awaited<ReturnType<typeof open>>["view"]) =>
  view.getByLabelText(/^Montant/);

const twoBudgetChf = () =>
  netWorth(
    transferAccounts().filter(
      (a) => a.id === COMPTE_COURANT || a.id === REVOLUT,
    ),
  );

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  mockCreate.mutateAsync.mockReset().mockResolvedValue({});
  mockCreateCrossSide.mutateAsync.mockReset().mockResolvedValue({});
  mockRandomUUID.mockReset().mockReturnValue(CROSS_SIDE_ID);
  mockUpdate.mutateAsync.mockReset().mockResolvedValue({});
  mockDelete.mutateAsync.mockReset().mockResolvedValue({});
  mockPeriods = {
    isSuccess: true,
    data: [{ id: "budget-nov", month: 11, year: 2026 }],
  };
  mockSettings = { data: { payDayOfMonth: 1 } };
  mockIsUnsavedCreate.mockReset().mockReturnValue(false);
  mockRate = { data: { rate: 0.94 }, isError: false };
});
afterEach(() => jest.useRealTimers());

describe("noting a transfer (CA2)", () => {
  it("starts on the account it was noted from, with Revolut as Vers when it is the only other CHF account", async () => {
    const { view } = await open({ netWorth: twoBudgetChf() });

    expect(view.getAllByText("Noter un virement").length).toBeGreaterThan(0);
    expect(
      view.getByRole("button", { name: "De, Compte courant" }),
    ).toBeTruthy();
    expect(view.getByRole("button", { name: "Vers, Revolut" })).toBeTruthy();
    expect(view.getByText("Noter le virement")).toBeTruthy();
  });

  it("announces the two accounts and leaves the disponible alone, then sends no instant", async () => {
    const { view, onDismiss } = await open({ netWorth: twoBudgetChf() });

    await fireEvent.changeText(amountField(view), "600");

    expect(view.getByText("Ton disponible ne bouge pas")).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "5’000", "4’400");
    expectAccountLine(view, REVOLUT, "200", "800");

    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreate.mutateAsync).toHaveBeenCalledWith({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
    });
  });

  it("cannot be saved without an amount", async () => {
    const { view } = await open({ netWorth: twoBudgetChf() });

    await fireEvent.press(view.getByText("Noter le virement"));

    expect(mockCreate.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("the lists and their sentences (CA4 to CA7)", () => {
  it("CA4 offers both sides on creation with no side-restriction hint, and swaps when De takes Vers", async () => {
    const { view } = await open();
    expect(
      view.queryByText(/Les comptes séparés du budget ne sont pas proposés/),
    ).toBeNull();
    expect(view.getByRole("button", { name: "Vers, Choisir" })).toBeTruthy();
    expect(view.queryByText("Compte supprimé")).toBeNull();

    await fireEvent.changeText(amountField(view), "600");
    expect(view.queryByText("Ton disponible ne bouge pas")).toBeNull();

    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));
    await fireEvent.press(
      view.getByRole("button", { name: "De, Compte courant" }),
    );
    await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));

    expect(view.getByRole("button", { name: "De, Revolut" })).toBeTruthy();
    expect(
      view.getByRole("button", { name: "Vers, Compte courant" }),
    ).toBeTruthy();
  });

  it("CA5 offers no account and no way to save when nothing else shares the currency", async () => {
    const alone = transferAccounts().filter(
      (account) => account.id === COMPTE_COURANT || account.id === LYON,
    );
    const { view } = await open({ netWorth: netWorth(alone) });
    await fireEvent.changeText(amountField(view), "600");

    const field = view.getByRole("button", {
      name: "Vers, Aucun compte possible",
    });
    expect(field.props.accessibilityState).toMatchObject({ disabled: true });
    expect(view.getByText("Aucun autre compte en CHF.")).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreate.mutateAsync).not.toHaveBeenCalled();
  });

  it("CA7 says there is no other account in the currency", async () => {
    const { view } = await open({ fromId: LYON });

    expect(view.getByText("Aucun autre compte en EUR.")).toBeTruthy();
    expect(
      view.getByRole("button", { name: "Vers, Aucun compte possible" }),
    ).toBeTruthy();
  });
});

describe("swapping De and Vers (PUL-409)", () => {
  const swap = (view: Awaited<ReturnType<typeof open>>["view"]) =>
    view.getByRole("button", { name: "Inverser De et Vers" });

  it("exchanges the two accounts and the summary follows", async () => {
    const { view } = await open({ netWorth: twoBudgetChf() });
    await fireEvent.changeText(amountField(view), "600");

    await fireEvent.press(swap(view));

    expect(view.getByRole("button", { name: "De, Revolut" })).toBeTruthy();
    expect(
      view.getByRole("button", { name: "Vers, Compte courant" }),
    ).toBeTruthy();
    expectAccountLine(view, REVOLUT, "200", "−400");
    expectAccountLine(view, COMPTE_COURANT, "5’000", "5’600");
  });

  it("is disabled while Vers is empty", async () => {
    const { view } = await open({
      netWorth: netWorth(
        transferAccounts().filter((a) => a.id === COMPTE_COURANT),
      ),
    });

    expect(swap(view).props.accessibilityState?.disabled).toBe(true);
  });

  it("is disabled when the stored Vers is archived, since De cannot offer it", async () => {
    const { view } = await open({
      fromId: undefined,
      transfer: storedTransfer({ toAssetId: ANCIEN }),
    });

    expect(view.getByRole("button", { name: "Vers, Ancien" })).toBeTruthy();
    expect(swap(view).props.accessibilityState?.disabled).toBe(true);
  });

  it("is absent when the accounts are locked", async () => {
    const { view } = await open({
      netWorth: twoBudgetChf(),
      transfer: storedTransfer({ isCreation: true }),
    });

    expect(view.queryByLabelText("Inverser De et Vers")).toBeNull();
  });

  it("turns Budget to Separated into Separated to Budget: no kind choice, no counted-as line, typed description kept", async () => {
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "4500");

    expect(view.getByText("Compté dans ce que tu mets de côté")).toBeTruthy();
    await fireEvent.press(view.getByText("Dépense"));
    expect(view.getByText("Compté dans tes dépenses du mois")).toBeTruthy();
    expect(view.queryByText("Compté dans ce que tu mets de côté")).toBeNull();
    await fireEvent.changeText(
      view.getByTestId("transfer-description"),
      "Mon texte",
    );

    await fireEvent.press(swap(view));

    expect(
      view.getByRole("button", { name: "De, Chantier Dupont" }),
    ).toBeTruthy();
    expect(view.queryByText("Compté comme")).toBeNull();
    expect(view.queryByText(/^Compté dans/)).toBeNull();
    expect(view.getByDisplayValue("Mon texte")).toBeTruthy();
  });

  it("gives the prefilled description of the new direction when none was typed", async () => {
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    expect(
      view.getByDisplayValue("Virement vers Chantier Dupont"),
    ).toBeTruthy();

    await fireEvent.press(swap(view));

    expect(
      view.getByRole("button", { name: "Vers, Compte courant" }),
    ).toBeTruthy();
    expect(view.getByDisplayValue("Virement de Chantier Dupont")).toBeTruthy();
  });
});

describe("noting a cross-side transfer (Budget ↔ Separated, PUL-396)", () => {
  it("Budget → Separated: defaults to saving, switches to expense, previews month impact and creates a checked transaction", async () => {
    const { view, onDismiss } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "4500");

    expect(view.getByText("Compté comme")).toBeTruthy();
    expect(
      view.getByDisplayValue("Virement vers Chantier Dupont"),
    ).toBeTruthy();
    expect(view.getByText("Budget · novembre 2026")).toBeTruthy();
    expect(view.getByText("Ton disponible baisse de 4’500")).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "5’000", "500");
    expectAccountLine(view, DUPONT, "20’000", "24’500");

    await fireEvent.press(view.getByText("Dépense"));
    await fireEvent.changeText(
      view.getByTestId("transfer-description"),
      "Versement 3ème pilier",
    );
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledWith({
      id: CROSS_SIDE_ID,
      budgetId: "budget-nov",
      name: "Versement 3ème pilier",
      amount: 4500,
      kind: "expense",
      accountId: COMPTE_COURANT,
      assetId: DUPONT,
      transactionDate: NOW.toISOString(),
      checkedAt: NOW.toISOString(),
    });
  });

  it("blocks submit with an explicit message when no budget exists for the period", async () => {
    mockPeriods = { isSuccess: true, data: [] };
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    expect(view.getByText(/Aucun budget pour novembre 2026/)).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreateCrossSide.mutateAsync).not.toHaveBeenCalled();
  });

  it("blocks submit with an explicit FX error when rate is unavailable for EUR accounts", async () => {
    mockRate = { data: undefined, isError: true };
    const eurBudget: Asset = {
      ...transferAccounts()[0],
      id: "eur-budget",
      name: "Compte EUR",
      currency: "EUR",
      separatedFromBudget: false,
    };
    const eurSep = transferAccounts().find((a) => a.id === LYON)!;
    const { view } = await open({
      fromId: eurBudget.id,
      netWorth: netWorth([eurBudget, eurSep]),
    });
    await fireEvent.changeText(amountField(view), "100");

    expect(view.getByText(/Taux EUR → CHF indisponible/)).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreateCrossSide.mutateAsync).not.toHaveBeenCalled();
  });

  it("books an EUR transfer in CHF and keeps the typed EUR leg", async () => {
    const eurBudget: Asset = {
      ...transferAccounts()[0],
      id: "00000000-0000-4000-8000-0000000000b1",
      name: "Compte EUR",
      currency: "EUR",
      separatedFromBudget: false,
    };
    const eurSep = transferAccounts().find((a) => a.id === LYON)!;
    const { view, onDismiss } = await open({
      fromId: eurBudget.id,
      netWorth: netWorth([eurBudget, eurSep]),
    });
    await fireEvent.changeText(amountField(view), "100");
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 94,
        originalAmount: 100,
        originalCurrency: "EUR",
        targetCurrency: "CHF",
        exchangeRate: 0.94,
        accountId: eurBudget.id,
        assetId: LYON,
      }),
    );
  });

  it("replays the same transfer, id included, after an answer that never came", async () => {
    let loseAnswer: (error: Error) => void = () => {};
    mockCreateCrossSide.mutateAsync.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          loseAnswer = reject;
        }),
    );
    const { view, onDismiss } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "4500");

    const submit = view.getByText("Noter le virement");
    await fireEvent.press(submit);
    await fireEvent.press(submit);
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledTimes(1);
    await act(async () => loseAnswer(new Error("Network request failed")));

    await waitFor(() => expect(view.getByText("Réessayer")).toBeTruthy());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledTimes(1);
    expect(view.getByText(/a peut-être déjà été enregistré/)).toBeTruthy();
    expect(view.queryByTestId("transfer-description")).toBeNull();

    await fireEvent.press(view.getByText("Réessayer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    const [first, retry] = mockCreateCrossSide.mutateAsync.mock.calls;
    expect(first[0]).toMatchObject({ id: CROSS_SIDE_ID, amount: 4500 });
    expect(retry[0]).toBe(first[0]);
  });

  it("keeps a typed description when « Vers » or « De » changes, while the prefilled or emptied one follows the account", async () => {
    const { view } = await open();
    const description = () =>
      view.getByTestId("transfer-description").props.value as string;

    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${MARTIN}`));
    expect(description()).toBe("Virement vers Chantier Martin");

    await fireEvent.changeText(
      view.getByTestId("transfer-description"),
      "Rachat LPP",
    );
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.press(view.getByTestId("transfer-from"));
    await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));
    expect(description()).toBe("Rachat LPP");

    await fireEvent.changeText(view.getByTestId("transfer-description"), "");
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${MARTIN}`));
    expect(description()).toBe("Virement vers Chantier Martin");
  });

  it("gives two transfers noted one after the other two different ids", async () => {
    mockRandomUUID
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000001")
      .mockReturnValueOnce("00000000-0000-4000-8000-000000000002");
    const onDismiss = jest.fn();
    const sheet = (opening: number) => (
      <PaperProvider>
        <TransferSheet
          key={opening}
          netWorth={netWorth()}
          fromId={COMPTE_COURANT}
          onDismiss={onDismiss}
        />
      </PaperProvider>
    );
    const view = await render(sheet(1));
    for (const opening of [1, 2]) {
      // A new key mounts a fresh sheet, as the parents do on each opening.
      if (opening === 2) await view.rerender(sheet(2));
      await fireEvent.press(view.getByTestId("transfer-to"));
      await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
      await fireEvent.changeText(amountField(view), "4500");
      await fireEvent.press(view.getByText("Noter le virement"));
      await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(opening));
    }

    const [first, second] = mockCreateCrossSide.mutateAsync.mock.calls;
    expect(first[0].id).not.toBe(second[0].id);
  });

  it("opens the form again when the server refused the transfer and holds nothing", async () => {
    mockIsUnsavedCreate.mockReturnValue(true);
    mockCreateCrossSide.mutateAsync.mockRejectedValueOnce(new Error("Refused"));
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "4500");
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() =>
      expect(
        view.getByText("L'enregistrement a échoué. Réessaie."),
      ).toBeTruthy(),
    );
    expect(view.getByTestId("transfer-description")).toBeTruthy();
    expect(view.getByText("Noter le virement")).toBeTruthy();
  });

  it("says the budget could not be loaded and offers to retry", async () => {
    const refetch = jest.fn().mockResolvedValue({});
    mockPeriods = { isError: true, data: undefined, refetch };
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    expect(view.getByText("On n'a pas pu charger ce budget")).toBeTruthy();
    expect(view.queryByText(/Aucun budget pour/)).toBeNull();

    await fireEvent.press(view.getByText("Réessayer"));

    expect(refetch).toHaveBeenCalled();
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreateCrossSide.mutateAsync).not.toHaveBeenCalled();
  });

  it("waits for the pay day before choosing a month", async () => {
    mockSettings = { data: undefined };
    const { view } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    expect(view.queryByText("Budget · novembre 2026")).toBeNull();
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreateCrossSide.mutateAsync).not.toHaveBeenCalled();
  });

  it("writes into the next month's budget on or after a pay day of the 25th", async () => {
    jest.setSystemTime(new Date(2026, 10, 26, 10));
    mockSettings = { data: { payDayOfMonth: 25 } };
    mockPeriods = {
      isSuccess: true,
      data: [
        { id: "budget-nov", month: 11, year: 2026 },
        { id: "budget-dec", month: 12, year: 2026 },
      ],
    };
    const { view, onDismiss } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    expect(view.getByText("Budget · décembre 2026")).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ budgetId: "budget-dec" }),
    );
  });

  it("writes a transfer of the 26 December into January's budget of the next year with a pay day of the 25th", async () => {
    jest.setSystemTime(new Date(2026, 11, 26, 10));
    mockSettings = { data: { payDayOfMonth: 25 } };
    mockPeriods = {
      isSuccess: true,
      data: [
        { id: "budget-dec", month: 12, year: 2026 },
        { id: "budget-jan", month: 1, year: 2027 },
      ],
    };
    const { view, onDismiss } = await open();
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    expect(view.getByText("Budget · janvier 2027")).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ budgetId: "budget-jan" }),
    );
  });

  it("cuts a prefilled description at 100 characters for a 100-character account name", async () => {
    const longName = "N".repeat(100);
    const accounts = transferAccounts().map((account) =>
      account.id === DUPONT ? { ...account, name: longName } : account,
    );
    const { view, onDismiss } = await open({ netWorth: netWorth(accounts) });
    await fireEvent.press(view.getByTestId("transfer-to"));
    await fireEvent.press(view.getByTestId(`account-${DUPONT}`));
    await fireEvent.changeText(amountField(view), "1000");

    const prefilled = `Virement vers ${longName}`.slice(0, 100);
    expect(view.getByDisplayValue(prefilled)).toBeTruthy();
    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreateCrossSide.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ name: prefilled }),
    );
  });
});

describe("the day (CA10)", () => {
  it("cannot go past today", async () => {
    const { view } = await open({ netWorth: twoBudgetChf() });

    await fireEvent.press(view.getByLabelText(/^Date, /));

    expect(view.getByText(`max:${NOW.toISOString()}`)).toBeTruthy();
  });

  it("sends the start of the 10 November and says Revolut's entry already holds it", async () => {
    const { view } = await open({ netWorth: twoBudgetChf() });
    await fireEvent.changeText(amountField(view), "600");
    await fireEvent.press(view.getByLabelText(/^Date, /));
    await fireEvent.press(view.getByText("select-10-november"));

    expect(
      view.getByText("Revolut : déjà compris dans ta saisie du 11 novembre"),
    ).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "5’000", "4’400");

    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(mockCreate.mutateAsync).toHaveBeenCalled());
    expect(mockCreate.mutateAsync).toHaveBeenCalledWith({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
      transferredAt: new Date(2026, 10, 10).toISOString(),
    });
  });
});

describe("editing and deleting a transfer (CA8, CA9)", () => {
  it("keeps same-side hint with elision when editing a separated transfer", async () => {
    const renamed = (name: string) =>
      netWorth(
        transferAccounts().map((a) => (a.id === DUPONT ? { ...a, name } : a)),
      );
    const text = (name: string) =>
      `Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, ajoute un revenu tiré ${name}.`;

    const first = await open({
      fromId: undefined,
      transfer: storedTransfer({ fromAssetId: DUPONT, toAssetId: MARTIN }),
      netWorth: renamed("Épargne projet"),
    });
    expect(first.view.getByText(text("d'Épargne projet"))).toBeTruthy();
    const second = await open({
      fromId: undefined,
      transfer: storedTransfer({ fromAssetId: DUPONT, toAssetId: MARTIN }),
      netWorth: renamed("Yuh"),
    });
    expect(second.view.getByText(text("de Yuh"))).toBeTruthy();
  });

  const accounts = () =>
    netWorth(withValues({ [COMPTE_COURANT]: 4400, [REVOLUT]: 800 }));

  it("opens filled, and sends the amount alone", async () => {
    const { view, onDismiss } = await open({
      netWorth: accounts(),
      fromId: undefined,
      transfer: storedTransfer(),
    });

    expect(view.getByText("Modifier le virement")).toBeTruthy();
    expect(view.getByDisplayValue("600")).toBeTruthy();
    await fireEvent.changeText(amountField(view), "700");

    expectAccountLine(view, COMPTE_COURANT, "4’400", "4’300");
    expectAccountLine(view, REVOLUT, "800", "900");
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockUpdate.mutateAsync).toHaveBeenCalledWith({
      id: storedTransfer().id,
      changes: { amount: 700 },
    });
  });

  it("asks before deleting, with the accounts it gives back", async () => {
    const { view, onDismiss } = await open({
      netWorth: netWorth(
        withValues({ [COMPTE_COURANT]: 4300, [REVOLUT]: 900 }),
      ),
      fromId: undefined,
      transfer: storedTransfer({ amount: 700 }),
    });

    await fireEvent.press(view.getByText("Supprimer le virement"));

    expect(await view.findByText("Supprimer ce virement ?")).toBeTruthy();
    expect(view.getByText("Ton disponible ne bouge pas")).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "4’300", "5’000");
    expectAccountLine(view, REVOLUT, "900", "200");
    expect(mockDelete.mutateAsync).not.toHaveBeenCalled();

    await fireEvent.press(view.getByText("Supprimer le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockDelete.mutateAsync).toHaveBeenCalledWith(storedTransfer().id);
  });
});

describe("a « Création de … » line (CA14, CA15)", () => {
  const line = storedTransfer({
    toAssetId: MARTIN,
    amount: 3000,
    isCreation: true,
    transferredAt: new Date(2026, 10, 12, 9, 30).toISOString(),
    label: {
      kind: "creation",
      name: "Chantier Martin",
      nameStartsWithVowel: false,
    },
  });
  const accounts = () => netWorth(withValues({ [COMPTE_COURANT]: 2000 }));

  it("only lets the amount change", async () => {
    const { view, onDismiss } = await open({
      netWorth: accounts(),
      fromId: undefined,
      transfer: line,
    });

    expect(view.getByText("Création de Chantier Martin")).toBeTruthy();
    for (const name of ["De, Compte courant", "Vers, Chantier Martin"]) {
      expect(
        view.getByRole("button", { name }).props.accessibilityState,
      ).toMatchObject({
        disabled: true,
      });
    }
    expect(
      view.getByLabelText(/^Date, /).props.accessibilityState,
    ).toMatchObject({
      disabled: true,
    });
    await fireEvent.changeText(amountField(view), "3500");
    expectAccountLine(view, COMPTE_COURANT, "2’000", "1’500");
    expectAccountLine(view, MARTIN, "3’000", "3’500");
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockUpdate.mutateAsync).toHaveBeenCalledWith({
      id: line.id,
      changes: { amount: 3500 },
    });
  });

  it("asks to delete the line, not a transfer", async () => {
    const { view } = await open({
      netWorth: accounts(),
      fromId: undefined,
      transfer: line,
    });

    await fireEvent.press(view.getByText("Supprimer la ligne"));

    expect(await view.findByText("Supprimer cette ligne ?")).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "2’000", "5’000");
    expectAccountLine(view, MARTIN, "3’000", "0");
  });
});

describe("a transfer whose account was deleted", () => {
  it("reads « Compte supprimé », keeps the amount and the delete", async () => {
    const { view } = await open({
      fromId: undefined,
      transfer: storedTransfer({
        toAssetId: null,
        label: { kind: "to", name: null, nameStartsWithVowel: false },
      }),
    });

    expect(
      view.getByRole("button", { name: "Vers, Compte supprimé" }).props
        .accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(view.getByText("Supprimer le virement")).toBeTruthy();
  });

  it("saves a new amount while the deleted account stays as it was", async () => {
    const { view, onDismiss } = await open({
      fromId: undefined,
      transfer: storedTransfer({
        toAssetId: null,
        label: { kind: "to", name: null, nameStartsWithVowel: false },
      }),
    });

    await fireEvent.changeText(amountField(view), "650");
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockUpdate.mutateAsync).toHaveBeenCalledWith({
      id: storedTransfer().id,
      changes: { amount: 650 },
    });
  });

  it("an archived end stays editable for the amount", async () => {
    const { view } = await open({
      fromId: undefined,
      transfer: storedTransfer({ toAssetId: ANCIEN }),
    });

    expect(view.getByRole("button", { name: "Vers, Ancien" })).toBeTruthy();
  });
});

describe("what the form says it does (PUL-394 CA9)", () => {
  const SUBTITLE =
    "Note un virement déjà fait à ta banque. Je n'envoie pas d'argent.";

  it("says under the title that no money is sent, when noting a transfer", async () => {
    const { view } = await open();

    expect(view.getByText("Noter un virement")).toBeTruthy();
    expect(view.getByText(SUBTITLE)).toBeTruthy();
  });

  it("says it too when editing a transfer, and not on the delete step", async () => {
    const { view } = await open({
      fromId: undefined,
      transfer: storedTransfer(),
    });
    expect(view.getByText("Modifier le virement")).toBeTruthy();
    expect(view.getByText(SUBTITLE)).toBeTruthy();

    await fireEvent.press(view.getByText("Supprimer le virement"));

    expect(await view.findByText("Supprimer ce virement ?")).toBeTruthy();
    expect(view.queryByText(SUBTITLE)).toBeNull();
  });

  it("says nothing on a « Création de … » line: it is not a bank transfer", async () => {
    const { view } = await open({
      fromId: undefined,
      transfer: storedTransfer({
        toAssetId: MARTIN,
        amount: 3000,
        isCreation: true,
        label: {
          kind: "creation",
          name: "Chantier Martin",
          nameStartsWithVowel: false,
        },
      }),
    });

    expect(view.getByText("Création de Chantier Martin")).toBeTruthy();
    expect(view.queryByText(SUBTITLE)).toBeNull();
  });
});
