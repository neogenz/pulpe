import { fireEvent, render } from "@testing-library/react-native";
import type { AssetBudgetImpact } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import { DUPONT, separatedAccounts } from "@/core/testing/net-worth-accounts";

import { DeleteAssetDialog } from "./delete-asset-dialog";

type ImpactState =
  | {
      isSuccess: true;
      isError: false;
      isPending: false;
      data: AssetBudgetImpact;
    }
  | { isSuccess: false; isError: true; isPending: false; data: undefined };

const november = { month: 11, year: 2026 };
const returning: AssetBudgetImpact = {
  movementCount: 3,
  firstMonth: { month: 10, year: 2026 },
  lastMonth: november,
  currentMonth: november,
  available: { before: 6_000, after: 11_000 },
};
const success = (data: AssetBudgetImpact): ImpactState => ({
  isSuccess: true,
  isError: false,
  isPending: false,
  data,
});

const mockImpact = jest.fn();
jest.mock("../net-worth-queries", () => ({
  useAssetBudgetImpact: (...args: unknown[]) => mockImpact(...args),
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

const [courant, dupont] = separatedAccounts();
const handlers = {
  onDismiss: jest.fn(),
  onConfirm: jest.fn(),
  onArchive: jest.fn(),
};

function open(asset = dupont) {
  return render(
    <PaperProvider>
      <DeleteAssetDialog asset={asset} baseCurrency="CHF" {...handlers} />
    </PaperProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockImpact.mockReturnValue(success(returning));
});

describe("deleting a separated account (CA10)", () => {
  it("announces the return of its movements, then the history sentence", async () => {
    const view = await open();

    expect(mockImpact).toHaveBeenCalledWith(DUPONT, false);
    expect(view.getByText("Supprimer Chantier Dupont ?")).toBeTruthy();
    expect(
      view.getByText(
        "3 mouvements d'octobre à novembre reviennent dans ton budget.",
      ),
    ).toBeTruthy();
    expect(
      view.getByText("Ton disponible de novembre passe de 6’000 à 11’000."),
    ).toBeTruthy();
    expect(view.getByText(/Tout son historique de valeurs/)).toBeTruthy();
  });

  it("archives instead", async () => {
    const view = await open();

    await fireEvent.press(view.getByText("Archiver plutôt"));

    expect(handlers.onArchive).toHaveBeenCalledWith(dupont);
    expect(handlers.onConfirm).not.toHaveBeenCalled();
  });

  it("deletes on « Supprimer »", async () => {
    const view = await open();

    await fireEvent.press(view.getByText("Supprimer"));

    expect(handlers.onConfirm).toHaveBeenCalledWith(dupont);
    expect(handlers.onArchive).not.toHaveBeenCalled();
  });

  it("offers no « Archiver plutôt » for an archived account, but still announces", async () => {
    const view = await open({ ...dupont, archivedAt: "2026-11-01T10:00:00Z" });

    expect(view.queryByText("Archiver plutôt")).toBeNull();
    expect(
      view.getByText(
        "3 mouvements d'octobre à novembre reviennent dans ton budget.",
      ),
    ).toBeTruthy();
  });

  it("cannot delete when the dry run failed", async () => {
    mockImpact.mockReturnValue({
      isSuccess: false,
      isError: true,
      isPending: false,
      data: undefined,
    } satisfies ImpactState);
    const view = await open();

    expect(
      view.getByText(
        "Impossible de calculer l'effet sur ton budget. Réessaie.",
      ),
    ).toBeTruthy();
    await fireEvent.press(view.getByText("Supprimer"));

    expect(handlers.onConfirm).not.toHaveBeenCalled();
  });

  it("falls back to today's dialog for a separated account without movement", async () => {
    mockImpact.mockReturnValue(success({ ...returning, movementCount: 0 }));
    const view = await open();

    expect(view.queryByText("Archiver plutôt")).toBeNull();
    expect(view.getByText(/Tout son historique de valeurs/)).toBeTruthy();
    await fireEvent.press(view.getByText("Supprimer"));
    expect(handlers.onConfirm).toHaveBeenCalledWith(dupont);
  });

  it("shows no announcement while the dry run is pending, and cannot delete yet", async () => {
    mockImpact.mockReturnValue({
      isSuccess: false,
      isError: false,
      isPending: true,
      data: undefined,
    });
    const view = await open();

    expect(view.queryByText("Archiver plutôt")).toBeNull();
    await fireEvent.press(view.getByText("Supprimer"));
    expect(handlers.onConfirm).not.toHaveBeenCalled();
  });

  it("asks for no dry run for an account in the budget", async () => {
    mockImpact.mockReturnValue({
      isSuccess: false,
      isError: false,
      isPending: false,
      data: undefined,
    });
    const view = await open(courant);

    expect(mockImpact).toHaveBeenCalledWith(null, false);
    expect(view.queryByText("Archiver plutôt")).toBeNull();
    expect(view.getByText(/Tout son historique de valeurs/)).toBeTruthy();
  });
});
