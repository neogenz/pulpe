import { fireEvent, render, waitFor } from "@testing-library/react-native";
import type { Asset, AssetBudgetImpact } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  contractAssets,
  REVOLUT,
  separatedAccounts,
} from "@/core/testing/net-worth-accounts";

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
