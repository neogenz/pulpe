import { fireEvent, render, within } from "@testing-library/react-native";
import type { BudgetLine } from "pulpe-shared";
import { StyleSheet, type TextStyle } from "react-native";
import { MD3LightTheme, PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  DUPONT,
  LYON,
  REVOLUT,
  separatedAccounts,
} from "@/core/testing/net-worth-accounts";
import { expectAccountLine } from "@/core/testing/account-line";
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
  TREND_ICONS,
} from "./impact-confirm-sheet";

jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => {
  const { createElement } = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return ({ name }: { name: string }) =>
    createElement(View, { testID: `icon-${name}` });
});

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

describe("the verdict of the impact block", () => {
  it.each([
    ["over", 4000, 3400, "trending-down"],
    ["ok", 4000, 4600, "trending-up"],
    ["neutral", undefined, undefined, "trending-neutral"],
    // The same amount to the centime, whatever the float sums leave.
    ["neutral", 0.1 + 0.2, 0.3, "trending-neutral"],
  ] as const)(
    "PUL-409 shows the web's trend icon for a %s move",
    async (tone, before, after, icon) => {
      const view = await render(
        <PaperProvider>
          <ImpactBlock
            title="Ton disponible"
            tone={tone}
            before={before}
            after={after}
            currency="CHF"
          />
        </PaperProvider>,
      );

      expect(TREND_ICONS[tone]).toBe(icon);
      expect(view.getByTestId(`icon-${icon}`)).toBeTruthy();
    },
  );

  it("PUL-409 keeps the sentence and the old figure plain, and reads before then after", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible baisse de 600"
          tone="over"
          before={4000}
          after={3400}
          currency="CHF"
        />
      </PaperProvider>,
    );

    expect(inkOf(view.getByText("Ton disponible baisse de 600"))).not.toBe(
      FINANCIAL_COLORS.light.overBudget,
    );
    expect(
      StyleSheet.flatten(view.getByText("4’000").props.style as TextStyle)
        .textDecorationLine,
    ).toBeUndefined();
    expect(
      view.getByLabelText(
        "Ton disponible baisse de 600, avant 4’000, après 3’400",
      ),
    ).toBeTruthy();
  });

  const sizeOf = (element: { props: { style?: unknown } }) =>
    StyleSheet.flatten(element.props.style as TextStyle).fontSize;

  it("PUL-409 keeps the figures small under a sentence that states the move", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible baisse de 600"
          tone="over"
          before={4000}
          after={3400}
          currency="CHF"
        />
      </PaperProvider>,
    );

    expect(sizeOf(view.getByText("3’400"))).toBeLessThan(
      sizeOf(view.getByText("Ton disponible baisse de 600")) ?? 0,
    );
  });

  it("PUL-409 keeps the figures at the title's size under a title that only names them", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible de décembre"
          hasLabelTitle
          tone="over"
          before={4000}
          after={3400}
          note="Courses passe de 400 à 1’000 en décembre"
          currency="CHF"
        />
      </PaperProvider>,
    );

    const titleSize = sizeOf(view.getByText("Ton disponible de décembre"));
    expect(sizeOf(view.getByText("4’000"))).toBe(titleSize);
    expect(sizeOf(view.getByText("3’400"))).toBe(titleSize);
  });
});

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

    expectAccountLine(view, DUPONT, "20’000", "−5’000", "−25’000");
    expect(inkOf(view.getByText("−5’000"))).toBe(
      FINANCIAL_COLORS.light.overBudget,
    );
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

    expectAccountLine(view, DUPONT, "20’000", "19’920", "−80");
    expect(inkOf(view.getByText("19’920"))).toBe(
      MD3LightTheme.colors.onSurface,
    );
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

    expectAccountLine(view, LYON, /^1\s000\s€$/, /^790\s€$/, /^−210\s€$/);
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

    expect(view.getByText("Reste dû sur Carte pro")).toBeTruthy();
    expectAccountLine(view, COMPTE_COURANT, "0", "300", "+300");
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
        "Ton disponible ne bouge pas. Chantier Dupont, avant 20’000, après 19’920.",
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

describe("the account part of the block (PUL-409)", () => {
  const line = {
    accountId: DUPONT,
    label: "Chantier Dupont",
    before: 20_000,
    after: 19_920,
    currency: "CHF",
  } as const;

  it("separates the accounts from the budget part with a divider, only when there are accounts", async () => {
    const withAccounts = await renderBlock([line]);
    expect(withAccounts.getByTestId("impact-divider")).toBeTruthy();
    const without = await renderBlock([]);
    expect(without.queryByTestId("impact-divider")).toBeNull();
  });

  it("shows the variation under the name, signed, and nothing when the account does not move", async () => {
    const view = await renderBlock([
      { ...line, after: 25_000 },
      { ...line, accountId: LYON, label: "Chantier Lyon", after: 20_000 },
    ]);

    expectAccountLine(view, DUPONT, "20’000", "25’000", "+5’000");
    const stillRow = within(view.getByTestId(`impact-account-${LYON}`));
    expect(stillRow.queryByText(/^[+−]/)).toBeNull();
  });

  it("keeps the one-reading label and says what the block counts as", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible ne bouge pas"
          tone="neutral"
          currency="CHF"
          countedAs="Compté dans tes dépenses du mois"
          pendingLabel="Une fois pointée :"
          accounts={[line]}
        />
      </PaperProvider>,
    );

    expect(view.getByText("Compté dans tes dépenses du mois")).toBeTruthy();
    expect(
      view.getByLabelText(
        "Ton disponible ne bouge pas, Compté dans tes dépenses du mois. Une fois pointée :. Chantier Dupont, avant 20’000, après 19’920.",
      ),
    ).toBeTruthy();
  });

  it("keeps the notes with the budget part, above the divider", async () => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible baisse de 80"
          tone="neutral"
          currency="CHF"
          note="C'était prévu dans Courses"
          separatedNote="Hors budget"
          accounts={[line]}
        />
      </PaperProvider>,
    );

    const tree = JSON.stringify(view.toJSON());
    expect(tree.indexOf("C'était prévu dans Courses")).toBeLessThan(
      tree.indexOf("impact-divider"),
    );
    expect(tree.indexOf("Hors budget")).toBeLessThan(
      tree.indexOf("impact-divider"),
    );
  });

  // The test window reports a font scale of 2.
  it("puts an account's figures under its name at a large text size", async () => {
    const view = await renderBlock([line]);
    const row = view.getByTestId(`impact-account-${DUPONT}`);

    expect(row).not.toHaveStyle({ flexDirection: "row" });
    expect(within(row).getByText("→").parent).toHaveStyle({
      flexWrap: "wrap",
    });
  });

  it("lines the balances up in columns, each as wide as its widest figure", async () => {
    const view = await renderBlock([
      line,
      { ...line, accountId: LYON, label: "Chantier Lyon", before: 200 },
    ]);
    const cells = (accountId: string) =>
      within(view.getByTestId(`impact-account-${accountId}`));
    const lyonBefore = cells(LYON).getByText("200");
    const dupontBefore = cells(DUPONT).getByText("20’000");

    await fireEvent(lyonBefore, "layout", {
      nativeEvent: { layout: { width: 24 } },
    });
    await fireEvent(dupontBefore, "layout", {
      nativeEvent: { layout: { width: 48 } },
    });

    expect(cells(LYON).getByText("200")).toHaveStyle({ minWidth: 48 });
    expect(cells(DUPONT).getByText("20’000")).toHaveStyle({ minWidth: 48 });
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

    expect(view.getAllByText("Épargne")).toHaveLength(2);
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

it.each([
  [1000, 1500, "ok"],
  [1000, 200, "over"],
  [1000, 1000, "neutral"],
] as const)(
  "draws the way the figure goes from %d to %d, whatever the tone it is given",
  async (before, after, trend) => {
    const view = await render(
      <PaperProvider>
        <ImpactBlock
          title="Ton disponible de mai"
          tone="neutral"
          currency="CHF"
          before={before}
          after={after}
        />
      </PaperProvider>,
    );

    expect(view.getByTestId(`icon-${TREND_ICONS[trend]}`)).toBeTruthy();
  },
);
