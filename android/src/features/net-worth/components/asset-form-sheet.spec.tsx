import { fireEvent, render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { contractAssets, REVOLUT } from "@/core/testing/net-worth-accounts";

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
