import { fireEvent, render } from "@testing-library/react-native";
import type { BudgetLine } from "pulpe-shared";
import { StyleSheet, type TextStyle } from "react-native";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  DUPONT,
  LYON,
  REVOLUT,
  separatedAccounts,
} from "@/core/testing/net-worth-accounts";
import { FINANCIAL_COLORS } from "@/core/ui/theme";

import {
  effectOf,
  type EffectContext,
  lineItem,
  type MonthLedger,
} from "../month-impact";
import {
  effectBlockFor,
  type ImpactAccountLine,
  impactBlockFor,
  ImpactBlock,
  ImpactConfirmSheet,
} from "./impact-confirm-sheet";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));

const t = (key: string, options?: Record<string, unknown>) =>
  jest.requireActual("@/core/i18n/i18n").translateForLocale("fr", key, options);

async function renderBlock(accounts: ImpactAccountLine[]) {
  return render(
    <PaperProvider>
      <ImpactBlock
        title="Ton disponible ne bouge pas"
        tone="neutral"
        currency="CHF"
        accounts={accounts}
      />
    </PaperProvider>,
  );
}

const inkOf = (element: { props: { style?: unknown } }) =>
  (StyleSheet.flatten(element.props.style as TextStyle) ?? {}).color;

describe("the account lines of the impact block", () => {
  it("CA26 turns ochre with a minus below zero", async () => {
    const view = await renderBlock([
      {
        accountId: DUPONT,
        label: "Chantier Dupont",
        before: 20_000,
        after: -5000,
        currency: "CHF",
      },
    ]);

    const line = view.getByText("Chantier Dupont : 20’000.00 → -5’000.00");
    expect(inkOf(line)).toBe(FINANCIAL_COLORS.light.overBudget);
  });

  it("CA26 keeps the ink plain while the account stays positive", async () => {
    const view = await renderBlock([
      {
        accountId: DUPONT,
        label: "Chantier Dupont",
        before: 20_000,
        after: 19_920,
        currency: "CHF",
      },
    ]);

    const line = view.getByText("Chantier Dupont : 20’000.00 → 19’920.00");
    expect(inkOf(line)).toBeUndefined();
  });

  it("CA26 reads an account in another currency in its own", async () => {
    const view = await renderBlock([
      {
        accountId: LYON,
        label: "Chantier Lyon",
        before: 1000,
        after: 790,
        currency: "EUR",
      },
    ]);

    expect(
      view.getByText(/^Chantier Lyon : 1\s000,00\s€ → 790,00\s€$/),
    ).toBeTruthy();
  });

  it("CA26 says what is left owed on a debt", async () => {
    const view = await renderBlock([
      {
        accountId: COMPTE_COURANT,
        label: "Reste dû sur Carte pro",
        before: 0,
        after: 300,
        currency: "CHF",
      },
    ]);

    expect(
      view.getByText("Reste dû sur Carte pro : 0.00 → 300.00"),
    ).toBeTruthy();
  });

  it("CA28 is read by the screen reader as one label", async () => {
    const view = await renderBlock([
      {
        accountId: DUPONT,
        label: "Chantier Dupont",
        before: 20_000,
        after: 19_920,
        currency: "CHF",
      },
    ]);

    expect(
      view.getByLabelText(
        "Ton disponible ne bouge pas. Chantier Dupont, avant 20’000.00, après 19’920.00.",
      ).props.accessible,
    ).toBe(true);
  });

  it("PUL-396: renders eyebrow and separatedNote visually and inside accessibilityLabel", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          eyebrow="Budget · novembre 2026"
          title="Ton disponible ne bouge pas"
          tone="neutral"
          separatedNote="3ème pilier est séparé de ton budget — ce mouvement reste hors budget."
          currency="CHF"
        />
      </PaperProvider>,
    );

    expect(view.getByText("Budget · novembre 2026")).toBeTruthy();
    expect(
      view.getByText(
        "3ème pilier est séparé de ton budget — ce mouvement reste hors budget.",
      ),
    ).toBeTruthy();
    expect(
      view.getByLabelText(
        "Budget · novembre 2026, Ton disponible ne bouge pas, 3ème pilier est séparé de ton budget — ce mouvement reste hors budget.",
      ),
    ).toBeTruthy();
  });
});

describe("the account lines of a transfer (PUL-393 CA10)", () => {
  it("says which entry already holds the transfer, without a figure", async () => {
    const view = await renderBlock([
      {
        accountId: REVOLUT,
        label: "Revolut",
        before: 200,
        after: 200,
        currency: "CHF",
        includedIn: new Date(2026, 10, 11, 10).toISOString(),
      },
    ]);

    expect(
      view.getByText(
        "Revolut : déjà compris dans ta saisie du 11\u00a0novembre",
      ),
    ).toBeTruthy();
    expect(view.queryByText(/→/)).toBeNull();
  });

  it("keeps two accounts of the same name apart", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const view = await renderBlock([
      {
        accountId: COMPTE_COURANT,
        label: "Épargne",
        before: 100,
        after: 50,
        currency: "CHF",
      },
      {
        accountId: REVOLUT,
        label: "Épargne",
        before: 10,
        after: 60,
        currency: "CHF",
      },
    ]);

    expect(view.getAllByText(/^Épargne : /)).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("shows no disponible figure when it does not move", () => {
    expect(
      impactBlockFor(
        { before: 0, after: 0, delta: 0, tone: "neutral" },
        "Ton disponible ne bouge pas",
      ),
    ).toEqual({
      title: "Ton disponible ne bouge pas",
      tone: "neutral",
      note: undefined,
    });
  });
});

describe("deleting « Carreleur » once pointed (CA29)", () => {
  it("CA29 gives Chantier Dupont back its 3 000 and leaves the disponible alone", () => {
    const carreleur = {
      id: "carreleur",
      name: "Carreleur",
      kind: "expense",
      amount: 3000,
      accountId: DUPONT,
      checkedAt: "2026-11-10T08:00:00.000Z",
    } as BudgetLine;
    const assets = separatedAccounts([{}, { latestValue: 17_000 }]);
    const context: EffectContext = {
      accounts: assets,
      rates: {},
      baseCurrency: "CHF",
      separatedIds: new Set([DUPONT]),
      accountNames: new Map(assets.map((asset) => [asset.id, asset.name])),
    };
    const ledger: MonthLedger = {
      lines: [carreleur],
      transactions: [],
      rollover: 0,
    };

    const effect = effectOf(ledger, context, lineItem(carreleur), null);
    if (effect === null) throw new Error("expected an effect");
    const block = effectBlockFor(t, effect, "CHF", "expense");

    expect(block.title).toBe("Ton disponible ne bouge pas");
    expect(block.accounts).toEqual([
      {
        accountId: DUPONT,
        label: "Chantier Dupont",
        before: 17_000,
        after: 20_000,
        currency: "CHF",
      },
    ]);
  });
});

describe("the optional secondary choice of the confirmation sheet (PUL-390)", () => {
  jest.mock("react-native-safe-area-context", () => ({
    ...jest.requireActual("react-native-safe-area-context"),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  }));

  async function renderSheet(
    secondary: { secondaryLabel?: string; onSecondary?: () => void } = {},
  ) {
    return render(
      <PaperProvider>
        <ImpactConfirmSheet
          isVisible
          onDismiss={jest.fn()}
          title="Supprimer ?"
          currency="CHF"
          confirmLabel="Supprimer"
          onConfirm={jest.fn()}
          {...secondary}
        />
      </PaperProvider>,
    );
  }

  it("shows the choice and calls it", async () => {
    const onSecondary = jest.fn();
    const view = await renderSheet({
      secondaryLabel: "Archiver plutôt",
      onSecondary,
    });

    await fireEvent.press(view.getByText("Archiver plutôt"));

    expect(onSecondary).toHaveBeenCalledTimes(1);
  });

  it("shows no extra button without a label", async () => {
    const view = await renderSheet();

    expect(view.queryByText("Archiver plutôt")).toBeNull();
  });
});
