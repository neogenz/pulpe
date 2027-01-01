import { fireEvent, render } from "@testing-library/react-native";
import type { AssetHistoryEntry } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { AssetHistoryRow } from "./asset-history-row";

let mockLocale = "fr";
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: mockLocale,
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale(mockLocale, key, options),
  }),
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));

const TRANSFER_ID = "00000000-0000-4000-8000-0000000000f1";
const entry = (
  label: { kind: "to" | "from" | "creation"; name: string | null },
  nameStartsWithVowel = false,
  supersededAt: string | null = null,
): AssetHistoryEntry => ({
  type: "movement",
  id: TRANSFER_ID,
  at: new Date(2026, 10, 12, 10).toISOString(),
  // The French name for installed apps: never what a new app shows.
  name: "Virement vers Revolut (serveur)",
  effect: -600,
  supersededAt,
  transfer: {
    id: TRANSFER_ID,
    fromAssetId: "00000000-0000-4000-8000-0000000000c1",
    toAssetId: "00000000-0000-4000-8000-0000000000c2",
    amount: 600,
    transferredAt: new Date(2026, 10, 12, 10).toISOString(),
    isCreation: label.kind === "creation",
    label: { ...label, nameStartsWithVowel },
  },
});

async function row(
  value: AssetHistoryEntry,
  onOpenTransfer = jest.fn(),
  currency: "CHF" | "EUR" = "CHF",
) {
  const view = await render(
    <PaperProvider>
      <AssetHistoryRow
        entry={value}
        currency={currency}
        onOpenTransfer={onOpenTransfer}
      />
    </PaperProvider>,
  );
  return { view, onOpenTransfer };
}

beforeEach(() => {
  mockLocale = "fr";
});

describe("a transfer line in the history", () => {
  it("is named from its label, never from the server's name, and opens on a tap", async () => {
    const { view, onOpenTransfer } = await row(
      entry({ kind: "to", name: "Revolut" }),
    );

    expect(view.getByText("Virement vers Revolut")).toBeTruthy();
    expect(view.queryByText(/serveur/)).toBeNull();
    expect(view.getByLabelText("Virement")).toBeTruthy();
    await fireEvent.press(
      view.getByRole("button", { name: /^Virement vers Revolut, / }),
    );

    expect(onOpenTransfer).toHaveBeenCalledWith(
      expect.objectContaining({ id: TRANSFER_ID }),
    );
  });

  it("reads « Virement de Compte courant » from the other account", async () => {
    const { view } = await row(entry({ kind: "from", name: "Compte courant" }));

    expect(view.getByText("Virement de Compte courant")).toBeTruthy();
  });

  it.each([
    ["from", "Virement d'Épargne"],
    ["creation", "Création d'Épargne"],
  ] as const)(
    "elides before a vowel from the server's flag (%s)",
    async (kind, text) => {
      const { view } = await row(entry({ kind, name: "Épargne" }, true));

      expect(view.getByText(text)).toBeTruthy();
    },
  );

  it("does not elide « Création de Chantier Martin »", async () => {
    const { view } = await row(
      entry({ kind: "creation", name: "Chantier Martin" }),
    );

    expect(view.getByText("Création de Chantier Martin")).toBeTruthy();
  });

  it("says a deleted account in its own words", async () => {
    const { view } = await row(entry({ kind: "to", name: null }));

    expect(view.getByText("Virement vers un compte supprimé")).toBeTruthy();
  });

  it("reads in English without any elision", async () => {
    mockLocale = "en";
    const { view } = await row(entry({ kind: "from", name: "Épargne" }, true));

    expect(view.getByText("Transfer from Épargne")).toBeTruthy();
  });

  it("keeps its legend when a later entry already holds it", async () => {
    // The year only shows outside the current one.
    jest.useFakeTimers({ now: new Date(2026, 10, 20), advanceTimers: true });
    const { view } = await row(
      entry(
        { kind: "to", name: "Revolut" },
        false,
        new Date(2026, 10, 13, 10).toISOString(),
      ),
    );
    jest.useRealTimers();

    expect(
      view.getByText("Déjà compris dans ta saisie du 13 novembre"),
    ).toBeTruthy();
  });
});

describe("a line that is not a transfer", () => {
  it("stays inert", async () => {
    const plain: AssetHistoryEntry = {
      type: "movement",
      id: TRANSFER_ID,
      at: new Date(2026, 10, 10, 10).toISOString(),
      name: "Salaire",
      effect: 6000,
      supersededAt: null,
    };
    const { view, onOpenTransfer } = await row(plain);

    expect(view.getByText("Salaire")).toBeTruthy();
    expect(view.queryByRole("button")).toBeNull();
    expect(view.queryByLabelText("Virement")).toBeNull();
    expect(onOpenTransfer).not.toHaveBeenCalled();
  });
});
