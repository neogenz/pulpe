import { fireEvent, render, waitFor } from "@testing-library/react-native";
import {
  API_ERROR_CODES,
  type Asset,
  type AssetBudgetImpact,
  type NetWorth,
} from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  contractAssets,
  DUPONT,
  REVOLUT,
  separatedAccounts,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import { ApiError } from "@/core/api/api-error";

import { fetchAssetBudgetImpact } from "../net-worth-api";
import { AssetFormSheet } from "./asset-form-sheet";

const mockState = {
  isFlagOn: true,
  defaultAccountId: null as string | null,
};
const mockMutation = { mutateAsync: jest.fn(), mutate: jest.fn() };
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => mockState.isFlagOn,
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({
    data: { defaultAccountId: mockState.defaultAccountId },
  }),
}));
jest.mock("../net-worth-api", () => ({ fetchAssetBudgetImpact: jest.fn() }));
jest.mock("../net-worth-queries", () => ({
  useCreateAsset: () => mockMutation,
  useUpdateAsset: () => mockMutation,
  useRecordAssetSnapshots: () => mockMutation,
  useCreateAssetCategory: () => mockMutation,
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
let mockHasSeenGuide = true;
const mockMarkGuideSeen = jest.fn(() => {
  mockHasSeenGuide = true;
});
jest.mock("../separated-guide-gate", () => ({
  hasSeenSeparatedGuide: () => mockHasSeenGuide,
  markSeparatedGuideSeen: () => mockMarkGuideSeen(),
}));
// The guide's own behavior is its sheet's spec; here it only has to open and end.
jest.mock("./separated-guide-sheet", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  return {
    SeparatedGuideSheet: ({
      source,
      onFinish,
    }: {
      source: string;
      onFinish: () => void;
    }) => (
      <View>
        <Text>{`guide:${source}`}</Text>
        <Pressable accessibilityLabel="guide-finish" onPress={onFinish} />
      </View>
    ),
  };
});
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

function edit(overrides: Parameters<typeof contractAssets>[0]) {
  const [asset] = contractAssets(overrides);
  return render(
    <PaperProvider>
      <AssetFormSheet
        asset={asset}
        netWorth={undefined}
        baseCurrency="CHF"
        onDismiss={jest.fn()}
        onToggleArchive={jest.fn()}
        onDelete={jest.fn()}
      />
    </PaperProvider>,
  );
}

describe("editing an element after checked lines moved it (PUL-377 CA10)", () => {
  const moved = {
    recordedValue: 5000,
    latestValue: 4920,
    latestRecordedAt: "2020-11-03T10:00:00.000Z",
  };

  it("reminds my last entry, not the value today", async () => {
    const view = await edit([moved]);

    expect(
      view.getByText(
        "Ta dernière saisie : 5’000.00 CHF, le 3\u00a0novembre\u00a02020",
      ),
    ).toBeTruthy();
  });

  it("keeps the entry's sign when it was an overdraft", async () => {
    const view = await edit([
      {
        recordedValue: -250,
        latestValue: 100,
        latestRecordedAt: moved.latestRecordedAt,
      },
    ]);

    expect(
      view.getByText("Ta dernière saisie : −250.00 CHF, le 3 novembre 2020"),
    ).toBeTruthy();
  });
});

describe("« Compter dans mon budget du mois » (CA1, CA4, CA6)", () => {
  const hint =
    "Les mouvements de ce compte restent visibles dans ton budget, mais ne changent ni Disponible à dépenser ni ce qui passe au mois suivant. Seule la valeur de ce compte bouge.";

  beforeEach(() => {
    mockState.isFlagOn = true;
    mockState.defaultAccountId = null;
    mockMutation.mutateAsync.mockReset();
  });

  it("is on for an account in the budget and says nothing", async () => {
    const view = await edit([{}]);

    expect(view.getByLabelText("Compter dans mon budget du mois")).toBeTruthy();
    expect(view.queryByText(hint)).toBeNull();
  });

  it("says what the setting does once set to no", async () => {
    const view = await edit([{}]);

    await fireEvent(
      view.getByLabelText("Compter dans mon budget du mois"),
      "valueChange",
      false,
    );

    expect(view.getByText(hint)).toBeTruthy();
  });

  it("warns that the default account stops being it (CA6)", async () => {
    mockState.defaultAccountId = REVOLUT;
    const [, revolut] = contractAssets();
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          asset={revolut}
          netWorth={undefined}
          baseCurrency="CHF"
          onDismiss={jest.fn()}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );
    expect(
      view.queryByText("Revolut ne sera plus ton compte par défaut"),
    ).toBeNull();

    await fireEvent(
      view.getByLabelText("Compter dans mon budget du mois"),
      "valueChange",
      false,
    );

    expect(
      view.getByText("Revolut ne sera plus ton compte par défaut"),
    ).toBeTruthy();
  });

  it("is absent with the flag off", async () => {
    mockState.isFlagOn = false;
    const view = await edit([{}]);

    expect(view.queryByLabelText("Compter dans mon budget du mois")).toBeNull();
  });
});

describe("the announcement before saving a side change (PUL-390)", () => {
  const november = { month: 11, year: 2026 };
  const impact: AssetBudgetImpact = {
    movementCount: 3,
    firstMonth: { month: 10, year: 2026 },
    lastMonth: november,
    currentMonth: november,
    available: { before: 11_000, after: 6_000 },
  };
  const countsLabel = "Compter dans mon budget du mois";

  beforeEach(() => {
    mockState.isFlagOn = true;
    mockState.defaultAccountId = null;
    mockMutation.mutateAsync.mockReset();
    jest.mocked(fetchAssetBudgetImpact).mockReset();
  });

  async function editAccount(asset: Asset) {
    const onDismiss = jest.fn();
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          asset={asset}
          netWorth={undefined}
          baseCurrency="CHF"
          onDismiss={onDismiss}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );
    return { view, onDismiss };
  }
  const [courant] = separatedAccounts();
  const [, dupont] = separatedAccounts();

  async function separateCourant(defaultAccount = false) {
    mockState.defaultAccountId = defaultAccount ? COMPTE_COURANT : null;
    jest.mocked(fetchAssetBudgetImpact).mockResolvedValue(impact);
    const shown = await editAccount(courant);
    await fireEvent(
      shown.view.getByLabelText(countsLabel),
      "valueChange",
      false,
    );
    await fireEvent.press(shown.view.getByText("Enregistrer"));
    await shown.view.findByText("Séparer Compte courant du budget ?");
    return shown;
  }

  it("CA1 announces the server's figures and writes nothing yet", async () => {
    const { view } = await separateCourant();

    expect(fetchAssetBudgetImpact).toHaveBeenCalledWith(COMPTE_COURANT, true);
    expect(
      view.getByText("3 mouvements d'octobre à novembre quittent ton budget."),
    ).toBeTruthy();
    expect(
      view.getByText("Ton disponible de novembre passe de 11’000 à 6’000."),
    ).toBeTruthy();
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("CA1 cancel changes nothing and returns to the form", async () => {
    const { view, onDismiss } = await separateCourant();

    await fireEvent.press(view.getByText("Annuler"));

    await waitFor(() =>
      expect(view.queryByText("Séparer Compte courant du budget ?")).toBeNull(),
    );
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
    expect(view.getByText("Enregistrer")).toBeTruthy();
    expect(view.getByTestId("counts-in-budget").props.on).toBe(false);
    expect(view.getByDisplayValue(courant.name)).toBeTruthy();
  });

  it("CA2 confirming saves the side, then closes the form", async () => {
    mockMutation.mutateAsync.mockResolvedValue({});
    const { view, onDismiss } = await separateCourant();

    await fireEvent.press(view.getByText("Confirmer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith({
      assetId: COMPTE_COURANT,
      changes: { separatedFromBudget: true },
    });
  });

  it("CA4 announces the way back", async () => {
    jest.mocked(fetchAssetBudgetImpact).mockResolvedValue({
      ...impact,
      available: { before: 6_000, after: 11_000 },
    });
    const { view } = await editAccount(dupont);

    await fireEvent(view.getByLabelText(countsLabel), "valueChange", true);
    await fireEvent.press(view.getByText("Enregistrer"));

    expect(
      await view.findByText("Remettre Chantier Dupont dans le budget ?"),
    ).toBeTruthy();
    expect(fetchAssetBudgetImpact).toHaveBeenCalledWith(dupont.id, false);
    expect(
      view.getByText(
        "3 mouvements d'octobre à novembre reviennent dans ton budget.",
      ),
    ).toBeTruthy();
    expect(
      view.getByText("Ton disponible de novembre passe de 6’000 à 11’000."),
    ).toBeTruthy();
  });

  it("CA5 ends with the default account sentence", async () => {
    const { view } = await separateCourant(true);

    expect(
      view.getByText("Compte courant ne sera plus ton compte par défaut."),
    ).toBeTruthy();
  });

  it("CA8 saves straight away when no movement changes side", async () => {
    jest
      .mocked(fetchAssetBudgetImpact)
      .mockResolvedValue({ ...impact, movementCount: 0 });
    mockMutation.mutateAsync.mockResolvedValue({});
    const { view, onDismiss } = await editAccount(courant);

    await fireEvent(view.getByLabelText(countsLabel), "valueChange", false);
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(view.queryByText("Séparer Compte courant du budget ?")).toBeNull();
  });

  it("asks for no announcement when the side does not change", async () => {
    mockMutation.mutateAsync.mockResolvedValue({});
    const { view, onDismiss } = await editAccount(courant);

    await fireEvent(
      view.getByLabelText("Solde négatif (découvert)"),
      "valueChange",
      true,
    );
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(fetchAssetBudgetImpact).not.toHaveBeenCalled();
  });

  it("locks the setting while the budget impact is being read", async () => {
    jest.mocked(fetchAssetBudgetImpact).mockReturnValue(new Promise(() => {}));
    const { view } = await editAccount(courant);

    await fireEvent(view.getByLabelText(countsLabel), "valueChange", false);
    await fireEvent.press(view.getByText("Enregistrer"));

    expect(view.getByTestId("counts-in-budget")).toBeDisabled();
  });

  it("shows an error and cannot confirm when the dry run fails", async () => {
    jest.mocked(fetchAssetBudgetImpact).mockRejectedValue(new Error("down"));
    const { view } = await editAccount(courant);

    await fireEvent(view.getByLabelText(countsLabel), "valueChange", false);
    await fireEvent.press(view.getByText("Enregistrer"));
    await view.findByText("Séparer Compte courant du budget ?");
    expect(
      view.getByText(
        "Impossible de calculer l'effet sur ton budget. Réessaie.",
      ),
    ).toBeTruthy();
    await fireEvent.press(view.getByText("Confirmer"));

    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
  });
});

describe("the question « Cet argent est sur un de tes comptes ? » (PUL-393 CA11 to CA13)", () => {
  const question = "Cet argent est sur un de tes comptes ?";
  const worth = {
    totals: { baseCurrency: "CHF" },
    categories: [],
    assets: transferAccounts(),
    rates: { EUR: 0.94 },
  } as unknown as NetWorth;

  beforeEach(() => {
    mockState.isFlagOn = true;
    mockState.defaultAccountId = null;
    mockMutation.mutateAsync
      .mockReset()
      .mockResolvedValue({ id: "00000000-0000-4000-8000-0000000000aa" });
  });

  async function create(netWorth: NetWorth | undefined = worth) {
    const onDismiss = jest.fn();
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          netWorth={netWorth}
          baseCurrency="CHF"
          onDismiss={onDismiss}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );
    await fireEvent.changeText(view.getByLabelText(/^Valeur actuelle/), "3000");
    await fireEvent.changeText(view.getByDisplayValue(""), "Chantier Martin");
    return { view, onDismiss };
  }
  const setApart = (view: Awaited<ReturnType<typeof create>>["view"]) =>
    fireEvent(
      view.getByLabelText("Compter dans mon budget du mois"),
      "valueChange",
      false,
    );
  async function fund(view: Awaited<ReturnType<typeof create>>["view"]) {
    await fireEvent.press(
      view.getByRole("button", { name: `${question}, Non` }),
    );
    await fireEvent.press(view.getByTestId(`account-${COMPTE_COURANT}`));
  }
  const created = () =>
    mockMutation.mutateAsync.mock.calls
      .map(([payload]) => payload)
      .find((payload) => payload.name === "Chantier Martin");

  it("is absent while the account counts in the budget", async () => {
    const { view } = await create();

    expect(view.queryByText(question)).toBeNull();
    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();
  });

  it("keeps the value field as typed when the account is set apart", async () => {
    const { view } = await create();
    await fireEvent.changeText(
      view.getByLabelText(/^Valeur actuelle/),
      "3000.",
    );

    await setApart(view);

    expect(view.getByLabelText(/^Valeur actuelle/)).toHaveDisplayValue("3000.");
  });

  it("starts on « Non » for a separated account and says what the choice does", async () => {
    const { view } = await create();
    await setApart(view);

    expect(view.getByRole("button", { name: `${question}, Non` })).toBeTruthy();
    await fund(view);

    expect(
      view.getByText("Compte courant passera de 5’000.00 à 2’000.00"),
    ).toBeTruthy();
  });

  it("sends the account it comes from", async () => {
    const { view, onDismiss } = await create();
    await setApart(view);
    await fund(view);
    await fireEvent.press(view.getByText("Non"));

    await fireEvent.press(view.getByText("Ajouter"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(created()).toMatchObject({
      separatedFromBudget: true,
      value: 3000,
      fundedFromAssetId: COMPTE_COURANT,
    });
  });

  it("sends nothing for « Non »", async () => {
    const { view, onDismiss } = await create();
    await setApart(view);

    await fireEvent.press(view.getByText("Ajouter"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(created()).not.toHaveProperty("fundedFromAssetId");
  });

  it("drops a choice once the value goes back to zero", async () => {
    const { view, onDismiss } = await create();
    await setApart(view);
    await fund(view);
    await fireEvent.changeText(view.getByLabelText(/^Valeur actuelle/), "0");

    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();
    await fireEvent.press(view.getByText("Ajouter"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(created()).not.toHaveProperty("fundedFromAssetId");
  });

  describe("« Cet argent compte-t-il déjà dans ton budget ? » and « Son argent est sur » (PUL-388)", () => {
    const budgetQuestion = "Cet argent compte-t-il déjà dans ton budget ?";
    const holdingField = "Son argent est sur";
    // The effect line is read as part of its answer's name, so the screen reader skips it as text.
    const HIDDEN = { includeHiddenElements: true };
    const yesEffect = (amount: string) =>
      `Je le note en Dépense ce mois-ci : ton disponible baisse de ${amount}.`;
    type View = Awaited<ReturnType<typeof create>>["view"];
    const add = (view: View) => view.getByRole("button", { name: "Ajouter" });
    const isChecked = (view: View, name: string) =>
      view.getByRole("radio", { name: new RegExp(`^${name}\\.`) }).props
        .accessibilityState?.checked;

    it("asks with no answer chosen, the effect under each, and keeps « Ajouter » off", async () => {
      const { view } = await create();
      await setApart(view);
      await fund(view);

      expect(view.getByText(budgetQuestion)).toBeTruthy();
      expect(isChecked(view, "Oui")).toBeFalsy();
      expect(isChecked(view, "Non")).toBeFalsy();
      expect(view.getByText(yesEffect("3’000.00 CHF"), HIDDEN)).toBeTruthy();
      expect(
        view.getByText("Ton disponible ne bouge pas", HIDDEN),
      ).toBeTruthy();
      expect(add(view)).toBeDisabled();
    });

    it("names the group by its question and each answer by its effect", async () => {
      const { view } = await create();
      await setApart(view);
      await fund(view);

      expect(
        view.getByLabelText("Cet argent compte-t-il déjà dans ton budget ?")
          .props.accessibilityRole,
      ).toBe("radiogroup");
      expect(
        view.getByRole("radio", {
          name: `Oui. ${yesEffect("3’000.00 CHF")}`,
        }),
      ).toBeTruthy();
      expect(
        view.getByRole("radio", { name: "Non. Ton disponible ne bouge pas" }),
      ).toBeTruthy();
    });

    it("words the effect with the amount typed", async () => {
      const { view } = await create();
      await setApart(view);
      await fund(view);
      await fireEvent.changeText(
        view.getByLabelText(/^Valeur actuelle/),
        "3500",
      );

      expect(view.getByText(yesEffect("3’500.00 CHF"), HIDDEN)).toBeTruthy();
    });

    it("sends « Oui » with the holder prefilled by the source, and reads the budget through the hook", async () => {
      const { view, onDismiss } = await create();
      await setApart(view);
      await fund(view);
      expect(
        view.getByRole("button", {
          name: `${holdingField}, Compte courant`,
        }),
      ).toBeTruthy();

      await fireEvent.press(view.getByText("Oui"));
      expect(isChecked(view, "Oui")).toBe(true);
      expect(isChecked(view, "Non")).toBeFalsy();
      expect(add(view)).toBeEnabled();
      await fireEvent.press(view.getByText("Ajouter"));

      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
      expect(created()).toMatchObject({
        fundedFromAssetId: COMPTE_COURANT,
        fundedFromBudget: true,
        holdingAccountId: COMPTE_COURANT,
      });
    });

    it("sends « Non » as false", async () => {
      const { view, onDismiss } = await create();
      await setApart(view);
      await fund(view);

      await fireEvent.press(view.getByText("Non"));
      await fireEvent.press(view.getByText("Ajouter"));

      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
      expect(created()).toMatchObject({ fundedFromBudget: false });
    });

    it("says the month has no budget, and keeps what was typed, when the server refuses « Oui »", async () => {
      mockMutation.mutateAsync.mockRejectedValue(
        new ApiError(
          "no budget",
          API_ERROR_CODES.ASSET_FUNDING_NEEDS_BUDGET,
          422,
          undefined,
        ),
      );
      const { view, onDismiss } = await create();
      await setApart(view);
      await fund(view);
      await fireEvent.press(view.getByText("Oui"));
      await fireEvent.press(view.getByText("Ajouter"));

      expect(
        await view.findByText(
          "Ce mois n'a pas encore de budget : crée-le d'abord, ou réponds « Non ».",
        ),
      ).toBeTruthy();
      expect(onDismiss).not.toHaveBeenCalled();
      expect(view.getByDisplayValue("Chantier Martin")).toBeTruthy();
    });

    it("lets the holder differ from the source", async () => {
      const { view, onDismiss } = await create();
      await setApart(view);
      await fund(view);
      await fireEvent.press(view.getByText("Non"));

      await fireEvent.press(view.getByTestId("holding-account"));
      await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));
      await fireEvent.press(view.getByText("Ajouter"));

      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
      expect(created()).toMatchObject({
        fundedFromAssetId: COMPTE_COURANT,
        holdingAccountId: REVOLUT,
      });
    });

    it("clears the answer when the source changes, then drops the question with the source and keeps the holder", async () => {
      const { view } = await create();
      await setApart(view);
      await fund(view);
      await fireEvent.press(view.getByText("Oui"));

      await fireEvent.press(
        view.getByRole("button", { name: `${question}, Compte courant` }),
      );
      await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));
      expect(isChecked(view, "Oui")).toBeFalsy();
      expect(add(view)).toBeDisabled();
      expect(
        view.getByRole("button", { name: `${holdingField}, Revolut` }),
      ).toBeTruthy();

      await fireEvent.press(
        view.getByRole("button", { name: `${question}, Revolut` }),
      );
      await fireEvent.press(view.getByTestId("account-none"));
      expect(view.queryByText(budgetQuestion)).toBeNull();
      expect(
        view.getByRole("button", { name: `${holdingField}, Revolut` }),
      ).toBeTruthy();
      expect(add(view)).toBeEnabled();
    });

    it("sends the holder of a separated account that has no source", async () => {
      const { view, onDismiss } = await create();
      await setApart(view);
      expect(
        view.getByRole("button", { name: `${holdingField}, Aucun` }),
      ).toBeTruthy();

      await fireEvent.press(view.getByTestId("holding-account"));
      await fireEvent.press(view.getByTestId(`account-${COMPTE_COURANT}`));
      await fireEvent.press(view.getByText("Ajouter"));

      await waitFor(() => expect(onDismiss).toHaveBeenCalled());
      expect(created()).toMatchObject({ holdingAccountId: COMPTE_COURANT });
      expect(created()).not.toHaveProperty("fundedFromBudget");
    });

    it("asks nothing once the money is in another currency", async () => {
      const { view } = await create();
      await setApart(view);
      await fund(view);

      await fireEvent.press(view.getByText("EUR"));

      expect(view.queryByText(budgetQuestion)).toBeNull();
      expect(add(view)).toBeEnabled();
    });

    it("hides the field for an account in the budget and for a debt", async () => {
      const { view } = await create();
      expect(view.queryByTestId("holding-account")).toBeNull();

      await setApart(view);
      await fireEvent.press(view.getByText("Ce que je dois"));
      expect(view.queryByTestId("holding-account")).toBeNull();
    });
  });

  it("is absent for a debt and for an overdraft", async () => {
    const { view } = await create();
    await setApart(view);
    await fireEvent.press(view.getByText("Ce que je dois"));
    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();

    await fireEvent.press(view.getByText("Ce que j'ai"));
    expect(view.getByLabelText(new RegExp(`^${question}`))).toBeTruthy();
    await fireEvent(
      view.getByLabelText("Solde négatif (découvert)"),
      "valueChange",
      true,
    );
    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();
  });

  it("is absent when no account can be offered", async () => {
    const [, , dupont] = transferAccounts();
    const { view } = await create({ ...worth, assets: [dupont] } as NetWorth);
    await setApart(view);

    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();
  });

  it("is absent when editing an account", async () => {
    const [, , dupont] = transferAccounts();
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          asset={dupont}
          netWorth={worth}
          baseCurrency="CHF"
          onDismiss={jest.fn()}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );

    expect(view.getByTestId("counts-in-budget").props.on).toBe(false);
    expect(view.queryByLabelText(new RegExp(`^${question}`))).toBeNull();
  });
});

describe("the guide « Séparé du budget » at the setting (PUL-394 CA1, CA5, CA6)", () => {
  const COUNTS = "Compter dans mon budget du mois";
  const LINK_ID = "separated-guide-link";

  beforeEach(() => {
    mockState.isFlagOn = true;
    mockState.defaultAccountId = null;
    mockHasSeenGuide = false;
    mockMarkGuideSeen.mockClear();
    mockMutation.mutateAsync.mockReset();
    jest.mocked(fetchAssetBudgetImpact).mockReset();
  });
  afterAll(() => {
    mockHasSeenGuide = true;
  });

  const turnOff = (view: Awaited<ReturnType<typeof edit>>) =>
    fireEvent(view.getByLabelText(COUNTS), "valueChange", false);

  it("opens over the form when I move the setting to no the first time, and marks it seen", async () => {
    const view = await edit([{}]);

    await turnOff(view);

    expect(view.getByText("guide:auto")).toBeTruthy();
    expect(view.queryByLabelText(COUNTS)).toBeNull();
    expect(mockMarkGuideSeen).toHaveBeenCalledTimes(1);
  });

  it("opens the same way on the form that adds an account", async () => {
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          netWorth={undefined}
          baseCurrency="CHF"
          onDismiss={jest.fn()}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );

    await turnOff(view);

    expect(view.getByText("guide:auto")).toBeTruthy();
  });

  it("gives the form back as I left it, setting on no, with nothing saved", async () => {
    const view = await edit([{}]);
    await fireEvent.changeText(
      view.getByDisplayValue("Compte courant"),
      "Compte commun",
    );
    await turnOff(view);

    await fireEvent.press(view.getByLabelText("guide-finish"));

    expect(view.queryByText("guide:auto")).toBeNull();
    expect(view.getByLabelText(COUNTS).props.on).toBe(false);
    expect(view.getByDisplayValue("Compte commun")).toBeTruthy();
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
    expect(fetchAssetBudgetImpact).not.toHaveBeenCalled();
  });

  it("does not open again by itself once seen: no, yes, no", async () => {
    const view = await edit([{}]);
    await turnOff(view);
    await fireEvent.press(view.getByLabelText("guide-finish"));

    await fireEvent(view.getByLabelText(COUNTS), "valueChange", true);
    await turnOff(view);

    expect(view.queryByText(/^guide:/)).toBeNull();
    expect(mockMarkGuideSeen).toHaveBeenCalledTimes(1);
  });

  it("never opens by itself on yes, or on a form that starts on no", async () => {
    const view = await edit([{ separatedFromBudget: true }]);
    expect(view.queryByText(/^guide:/)).toBeNull();

    await fireEvent(view.getByLabelText(COUNTS), "valueChange", true);

    expect(view.queryByText(/^guide:/)).toBeNull();
    expect(mockMarkGuideSeen).not.toHaveBeenCalled();
  });

  it("reopens at will from the link, on yes as on no, once seen", async () => {
    mockHasSeenGuide = true;
    const view = await edit([{}]);

    await fireEvent.press(view.getByTestId(LINK_ID));
    expect(view.getByText("guide:help")).toBeTruthy();
    await fireEvent.press(view.getByLabelText("guide-finish"));

    await turnOff(view);
    expect(view.queryByText(/^guide:/)).toBeNull();
    await fireEvent.press(view.getByTestId(LINK_ID));
    expect(view.getByText("guide:help")).toBeTruthy();
  });

  it("has neither the setting nor the link with the flag off", async () => {
    mockState.isFlagOn = false;
    const view = await edit([{}]);

    expect(view.queryByLabelText(COUNTS)).toBeNull();
    expect(view.queryByTestId(LINK_ID)).toBeNull();
  });
});

describe("« Son argent est sur » and the bank breakdown (PUL-388)", () => {
  const accounts = transferAccounts().map((account) =>
    account.id === DUPONT
      ? { ...account, holdingAccountId: COMPTE_COURANT }
      : account,
  );
  const worth = {
    totals: { baseCurrency: "CHF" },
    categories: [],
    assets: accounts,
    rates: {},
  } as unknown as NetWorth;
  const field = "Son argent est sur";

  beforeEach(() => {
    mockState.isFlagOn = true;
    mockState.defaultAccountId = null;
    mockMutation.mutateAsync.mockReset().mockResolvedValue({});
  });

  async function editOf(id: string, overrides: Partial<Asset> = {}) {
    const asset = {
      ...(accounts.find((account) => account.id === id) as Asset),
      ...overrides,
    };
    const onDismiss = jest.fn();
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          asset={asset}
          netWorth={worth}
          baseCurrency="CHF"
          onDismiss={onDismiss}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );
    return { view, onDismiss };
  }

  it("puts the account's own value back when « Compter dans mon budget du mois » goes off on the untouched bank figure, and the bank figure back when it goes on", async () => {
    const { view, onDismiss } = await editOf(COMPTE_COURANT);
    const toggle = view.getByLabelText("Compter dans mon budget du mois");
    const amount = () => view.getByLabelText(/(À la banque|Valeur actuelle)/);
    expect(amount()).toHaveDisplayValue(/^25.?000/);

    await fireEvent(toggle, "valueChange", false);
    expect(amount()).toHaveDisplayValue(/^5.?000/);
    expect(view.queryByTestId("bank-breakdown")).toBeNull();

    await fireEvent(toggle, "valueChange", true);
    expect(view.getByTestId("bank-breakdown")).toBeTruthy();
    expect(amount()).toHaveDisplayValue(/^25.?000/);
    await fireEvent.press(view.getByText("Enregistrer"));
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalled();
  });

  it("offers the field on a separated account of mine, set on its holder", async () => {
    const { view } = await editOf(DUPONT);

    expect(
      view.getByRole("button", { name: `${field}, Compte courant` }),
    ).toBeTruthy();
    expect(
      view.getByText(
        "Le compte du budget où cet argent se trouve à la banque.",
      ),
    ).toBeTruthy();
  });

  it.each([
    ["an account in the budget", COMPTE_COURANT, {}, true],
    ["a debt", DUPONT, { direction: "owe" as const }, true],
    ["a separated account with the flag off", DUPONT, {}, false],
  ])("hides the field on %s", async (_, id, overrides, isFlagOn) => {
    mockState.isFlagOn = isFlagOn;
    const { view } = await editOf(id, overrides);

    expect(view.queryByTestId("holding-account")).toBeNull();
  });

  it("hides the field when no account can hold the money", async () => {
    const asset = accounts.find(({ id }) => id === DUPONT) as Asset;
    const view = await render(
      <PaperProvider>
        <AssetFormSheet
          asset={asset}
          netWorth={{ ...worth, assets: [asset] }}
          baseCurrency="CHF"
          onDismiss={jest.fn()}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>,
    );

    expect(view.queryByTestId("holding-account")).toBeNull();
  });

  it("sends the holder alone when it changes, then null for « Aucun »", async () => {
    const { view, onDismiss } = await editOf(DUPONT);

    await fireEvent.press(view.getByTestId("holding-account"));
    await fireEvent.press(view.getByTestId(`account-${REVOLUT}`));
    await fireEvent.press(view.getByText("Enregistrer"));
    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith({
      assetId: DUPONT,
      changes: { holdingAccountId: REVOLUT },
    });

    mockMutation.mutateAsync.mockClear();
    const second = await editOf(DUPONT);
    await fireEvent.press(second.view.getByTestId("holding-account"));
    await fireEvent.press(second.view.getByTestId("account-none"));
    await fireEvent.press(second.view.getByText("Enregistrer"));
    await waitFor(() => expect(second.onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith({
      assetId: DUPONT,
      changes: { holdingAccountId: null },
    });
  });

  it("writes no value on a rename when the net worth loads after the form opened", async () => {
    const asset = accounts.find(({ id }) => id === COMPTE_COURANT) as Asset;
    const sheet = (netWorth: NetWorth | undefined) => (
      <PaperProvider>
        <AssetFormSheet
          asset={asset}
          netWorth={netWorth}
          baseCurrency="CHF"
          onDismiss={jest.fn()}
          onToggleArchive={jest.fn()}
          onDelete={jest.fn()}
        />
      </PaperProvider>
    );
    const view = await render(sheet(undefined));
    await view.rerender(sheet(worth));
    await fireEvent.changeText(view.getByDisplayValue(asset.name), "Renommé");
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(mockMutation.mutateAsync).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledTimes(1);
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith({
      assetId: COMPTE_COURANT,
      changes: { name: "Renommé" },
    });
  });

  it("sends nothing when the holder is left as it was", async () => {
    const { view, onDismiss } = await editOf(DUPONT);

    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();
  });

  it("shows what the bank holds and what is for the budget on the holder", async () => {
    const { view } = await editOf(COMPTE_COURANT);

    expect(view.getByLabelText(/^À la banque/)).toBeTruthy();
    expect(view.getByText("Dont Chantier Dupont")).toBeTruthy();
    expect(view.getByText("−20’000.00 CHF")).toBeTruthy();
    expect(view.getByText("Pour ton budget")).toBeTruthy();
    expect(view.getByText("5’000.00 CHF")).toBeTruthy();
  });

  it("saves the budget's part of what the bank shows, and nothing while intact", async () => {
    const intact = await editOf(COMPTE_COURANT);
    await fireEvent.press(intact.view.getByText("Enregistrer"));
    await waitFor(() => expect(intact.onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).not.toHaveBeenCalled();

    const { view, onDismiss } = await editOf(COMPTE_COURANT);
    await fireEvent.changeText(view.getByLabelText(/^À la banque/), "26000");
    expect(view.getByText("6’000.00 CHF")).toBeTruthy();
    await fireEvent.press(view.getByText("Enregistrer"));

    await waitFor(() => expect(onDismiss).toHaveBeenCalled());
    expect(mockMutation.mutateAsync).toHaveBeenCalledWith({
      items: [{ assetId: COMPTE_COURANT, value: 6000 }],
    });
  });

  it("goes back to the plain value once the account leaves the budget", async () => {
    const { view } = await editOf(COMPTE_COURANT);

    await fireEvent(
      view.getByLabelText("Compter dans mon budget du mois"),
      "valueChange",
      false,
    );

    expect(view.queryByText("Dont Chantier Dupont")).toBeNull();
    expect(view.getByLabelText(/^Valeur actuelle/)).toBeTruthy();
  });

  it("keeps the form of today for an account that holds nothing", async () => {
    const { view } = await editOf(REVOLUT);

    expect(view.queryByText("Pour ton budget")).toBeNull();
    expect(view.getByLabelText(/^Valeur actuelle/)).toBeTruthy();
  });
});
