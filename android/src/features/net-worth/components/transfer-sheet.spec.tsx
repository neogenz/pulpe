import { fireEvent, render, waitFor } from "@testing-library/react-native";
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

import { TransferSheet } from "./transfer-sheet";

// Dates are read in the zone of the ticket's jeu d'essai.
process.env.TZ = "Europe/Zurich";

const mockCreate = { mutateAsync: jest.fn() };
const mockUpdate = { mutateAsync: jest.fn() };
const mockDelete = { mutateAsync: jest.fn() };
jest.mock("../net-worth-queries", () => ({
  useCreateTransfer: () => mockCreate,
  useUpdateTransfer: () => mockUpdate,
  useDeleteTransfer: () => mockDelete,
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

const NOW = new Date("2026-11-12T09:00:00.000Z");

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

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  mockCreate.mutateAsync.mockReset().mockResolvedValue({});
  mockUpdate.mutateAsync.mockReset().mockResolvedValue({});
  mockDelete.mutateAsync.mockReset().mockResolvedValue({});
});
afterEach(() => jest.useRealTimers());

describe("noting a transfer (CA2)", () => {
  it("starts on the account it was noted from, with Revolut as Vers", async () => {
    const { view } = await open();

    expect(view.getAllByText("Noter un virement").length).toBeGreaterThan(0);
    expect(
      view.getByRole("button", { name: "De, Compte courant" }),
    ).toBeTruthy();
    expect(view.getByRole("button", { name: "Vers, Revolut" })).toBeTruthy();
    expect(view.getByText("Noter le virement")).toBeTruthy();
  });

  it("announces the two accounts and leaves the disponible alone, then sends no instant", async () => {
    const { view, onDismiss } = await open();

    await fireEvent.changeText(amountField(view), "600");

    expect(view.getByText("Ton disponible ne bouge pas")).toBeTruthy();
    expect(view.getByText("Compte courant : 5’000.00 → 4’400.00")).toBeTruthy();
    expect(view.getByText("Revolut : 200.00 → 800.00")).toBeTruthy();

    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockCreate.mutateAsync).toHaveBeenCalledWith({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
    });
  });

  it("cannot be saved without an amount", async () => {
    const { view } = await open();

    await fireEvent.press(view.getByText("Noter le virement"));

    expect(mockCreate.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("the lists and their sentences (CA4 to CA7)", () => {
  it("CA4 swaps the two accounts when De takes the Vers, and says why the others are missing", async () => {
    const { view } = await open();
    expect(
      view.getByText(/Les comptes séparés du budget ne sont pas proposés/),
    ).toBeTruthy();

    await fireEvent.press(
      view.getByRole("button", { name: "De, Compte courant" }),
    );
    await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));

    expect(view.getByRole("button", { name: "De, Revolut" })).toBeTruthy();
    expect(
      view.getByRole("button", { name: "Vers, Compte courant" }),
    ).toBeTruthy();
  });

  it("CA5 offers no account and no way to save when nothing else shares the side", async () => {
    const alone = transferAccounts().filter(
      (account) => ![REVOLUT, MARTIN].includes(account.id),
    );
    const { view } = await open({ netWorth: netWorth(alone) });
    await fireEvent.changeText(amountField(view), "600");

    const field = view.getByRole("button", {
      name: "Vers, Aucun compte possible",
    });
    expect(field.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByText("Noter le virement"));
    expect(mockCreate.mutateAsync).not.toHaveBeenCalled();
  });

  it("CA6 names the account to draw an income from, and offers Chantier Martin", async () => {
    const { view } = await open({ fromId: DUPONT });

    expect(
      view.getByRole("button", { name: "Vers, Chantier Martin" }),
    ).toBeTruthy();
    expect(
      view.getByText(
        "Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, ajoute un revenu tiré de Chantier Dupont.",
      ),
    ).toBeTruthy();
  });

  it("CA7 says there is no other account in the currency", async () => {
    const { view } = await open({ fromId: LYON });

    expect(view.getByText("Aucun autre compte en EUR.")).toBeTruthy();
    expect(
      view.getByRole("button", { name: "Vers, Aucun compte possible" }),
    ).toBeTruthy();
  });
});

describe("the day (CA10)", () => {
  it("cannot go past today", async () => {
    const { view } = await open();

    await fireEvent.press(view.getByLabelText(/^Date, /));

    expect(view.getByText(`max:${NOW.toISOString()}`)).toBeTruthy();
  });

  it("sends the start of the 10 November and says Revolut's entry already holds it", async () => {
    const { view } = await open();
    await fireEvent.changeText(amountField(view), "600");
    await fireEvent.press(view.getByLabelText(/^Date, /));
    await fireEvent.press(view.getByText("select-10-november"));

    expect(
      view.getByText("Revolut : déjà compris dans ta saisie du 11 novembre"),
    ).toBeTruthy();
    expect(view.getByText("Compte courant : 5’000.00 → 4’400.00")).toBeTruthy();

    await fireEvent.press(view.getByText("Noter le virement"));

    await waitFor(() => expect(mockCreate.mutateAsync).toHaveBeenCalled());
    expect(mockCreate.mutateAsync).toHaveBeenCalledWith({
      fromAssetId: COMPTE_COURANT,
      toAssetId: REVOLUT,
      amount: 600,
      transferredAt: "2026-11-09T23:00:00.000Z",
    });
  });
});

describe("editing and deleting a transfer (CA8, CA9)", () => {
  it("elides the name of a separated account that starts with a vowel, never before a y", async () => {
    const renamed = (name: string) =>
      netWorth(
        transferAccounts().map((a) => (a.id === DUPONT ? { ...a, name } : a)),
      );
    const text = (name: string) =>
      `Les comptes de ton budget ne sont pas proposés. Pour ramener cet argent dans ton budget, ajoute un revenu tiré ${name}.`;

    const first = await open({
      fromId: DUPONT,
      netWorth: renamed("Épargne projet"),
    });
    expect(first.view.getByText(text("d'Épargne projet"))).toBeTruthy();
    const second = await open({ fromId: DUPONT, netWorth: renamed("Yuh") });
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

    expect(view.getByText("Compte courant : 4’400.00 → 4’300.00")).toBeTruthy();
    expect(view.getByText("Revolut : 800.00 → 900.00")).toBeTruthy();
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
    expect(view.getByText("Compte courant : 4’300.00 → 5’000.00")).toBeTruthy();
    expect(view.getByText("Revolut : 900.00 → 200.00")).toBeTruthy();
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
    transferredAt: "2026-11-12T08:30:00.000Z",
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
    expect(view.getByText("Compte courant : 2’000.00 → 1’500.00")).toBeTruthy();
    expect(
      view.getByText("Chantier Martin : 3’000.00 → 3’500.00"),
    ).toBeTruthy();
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
    expect(view.getByText("Compte courant : 2’000.00 → 5’000.00")).toBeTruthy();
    expect(view.getByText("Chantier Martin : 3’000.00 → 0.00")).toBeTruthy();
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
