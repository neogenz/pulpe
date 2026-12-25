import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import type { Asset, AssetHistory, AssetHistoryEntry } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import AssetDetailScreen from "@/app/(main)/(tabs)/(net-worth)/asset/[id]";
import { api } from "@/core/api/api";
import { ApiError } from "@/core/api/api-error";
import { queryClient } from "@/core/query/query-client";
import { AmountMaskBoundary } from "@/core/ui/amount-mask-boundary";
import { useAmountVisibility } from "@/core/ui/amount-visibility";
import {
  CARTE,
  COMPTE_COURANT,
  contractAssets,
  LIVRET,
} from "@/core/testing/net-worth-accounts";
import { invalidateAfterBudgetWrite } from "@/features/budgets/budget-queries";

import { netWorthKeys } from "./net-worth-keys";

let mockFocus: () => void = () => undefined;
let mockAssetId = "";
let mockLocale = "fr";
jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => ({ id: mockAssetId }),
  useFocusEffect: (effect: () => void) => {
    const React = jest.requireActual("react");
    mockFocus = effect;
    React.useEffect(effect, [effect]);
  },
}));
jest.mock("@/core/api/api", () => ({
  api: { get: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
}));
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
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  invalidateUserSettings: jest.fn(),
  useUserSettings: () => ({ data: undefined }),
}));
// The sheet and the dialog are tested on their own; here they only say they
// opened, on what, and hand back archive or delete.
jest.mock("@/features/net-worth/components/asset-form-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    AssetFormSheet: ({
      asset,
      onToggleArchive,
      onDelete,
    }: {
      asset: Asset;
      onToggleArchive: (asset: Asset) => void;
      onDelete: (asset: Asset) => void;
    }) => (
      <>
        <Text>{`sheet:${asset.name}`}</Text>
        <Text onPress={() => onToggleArchive(asset)}>sheet:archive</Text>
        <Text onPress={() => onDelete(asset)}>sheet:delete</Text>
      </>
    ),
  };
});
jest.mock("@/features/net-worth/components/delete-asset-dialog", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    DeleteAssetDialog: ({
      asset,
      onConfirm,
      onArchive,
    }: {
      asset: Asset | null;
      onConfirm: (asset: Asset) => void;
      onArchive: (asset: Asset) => void;
    }) =>
      asset === null ? null : (
        <>
          <Text onPress={() => onConfirm(asset)}>dialog:confirm</Text>
          <Text onPress={() => onArchive(asset)}>dialog:archive</Text>
        </>
      ),
  };
});

jest.mock("@/features/net-worth/components/transfer-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    TransferSheet: ({
      fromId,
      transfer,
    }: {
      fromId?: string;
      transfer?: { id: string };
    }) => <Text>{`transfer-sheet:${transfer?.id ?? fromId}`}</Text>,
  };
});

const NOW = new Date("2026-11-24T12:00:00.000Z");
const NBSP = " ";
const NOV_1 = "2026-11-01T10:00:00.000Z";

const id = (n: number) =>
  `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;
const snapshot = (n: number, at: string, value: number): AssetHistoryEntry => ({
  type: "snapshot",
  id: id(n),
  at,
  value,
});
const movement = (
  n: number,
  name: string,
  at: string,
  effect: number | null,
  supersededAt: string | null = null,
): AssetHistoryEntry => ({
  type: "movement",
  id: id(n),
  at,
  name,
  effect,
  supersededAt,
});

/** The jeu d'essai of PUL-379, newest first. */
const SALAIRE = movement(1, "Salaire", "2026-11-10T09:00:00.000Z", 6000);
const RESTAURANT = movement(2, "Restaurant", "2026-11-05T09:00:00.000Z", -80);
const LOYER = movement(3, "Loyer", "2026-11-03T09:00:00.000Z", -1500);
const ENTRY_NOV = snapshot(4, NOV_1, 5000);
const ASSURANCE = movement(
  5,
  "Assurance",
  "2026-10-28T09:00:00.000Z",
  -300,
  NOV_1,
);
const ENTRY_OCT = snapshot(6, "2026-10-01T10:00:00.000Z", 4800);
const COMPTE_ENTRIES = [
  SALAIRE,
  RESTAURANT,
  LOYER,
  ENTRY_NOV,
  ASSURANCE,
  ENTRY_OCT,
];

const [compteCourant, , livret, , carte] = contractAssets([
  { latestValue: 9420, recordedValue: 5000, convertedValue: 9420 },
  {},
  {},
  {},
  { latestValue: 100, convertedValue: 100 },
]);

let pages: Record<string, AssetHistory | ApiError>;

function page(
  asset: Asset,
  entries: AssetHistoryEntry[],
  nextCursor: string | null = null,
): AssetHistory {
  return { asset, entries, nextCursor };
}

async function open(assetId: string) {
  mockAssetId = assetId;
  await render(
    <QueryClientProvider client={queryClient}>
      <PaperProvider>
        <AmountMaskBoundary>
          <AssetDetailScreen />
        </AmountMaskBoundary>
      </PaperProvider>
    </QueryClientProvider>,
  );
}

const historyCalls = () =>
  jest.mocked(api.get).mock.calls.filter(([path]) => path.endsWith("/history"));

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  mockLocale = "fr";
  queryClient.clear();
  jest.mocked(api.get).mockReset();
  jest.mocked(router.back).mockClear();
  jest.mocked(api.get).mockImplementation(async (path, _schema, query) => {
    if (path === "/assets") {
      return {
        data: {
          totals: {},
          categories: [{ id: compteCourant.categoryId, name: "Comptes" }],
          assets: [compteCourant, livret],
        },
      };
    }
    const assetId = path.split("/")[2];
    const result = pages[`${assetId}:${query?.cursor ?? ""}`];
    if (result instanceof ApiError) throw result;
    return { data: result };
  });
  pages = { [`${COMPTE_COURANT}:`]: page(compteCourant, COMPTE_ENTRIES) };
});
afterEach(() => jest.useRealTimers());

const rowTitles = () =>
  screen
    .getAllByText(
      /^(Salaire|Restaurant|Loyer|Assurance|Courses|Valeur enregistrée)$/,
    )
    .map((node) => node.props.children as string);

describe("the detail of an element (PUL-379)", () => {
  it("CA2 shows the name, the type, the value today and my last entry", async () => {
    await open(COMPTE_COURANT);

    expect(await screen.findByText("Compte courant")).toBeTruthy();
    expect(screen.getByLabelText("Comptes 9’420 CHF")).toBeTruthy();
    expect(
      screen.getByText(`Ta dernière saisie : 5’000 CHF, le 1er${NBSP}novembre`),
    ).toBeTruthy();
  });

  it("CA3 lists entries and movements in one list, newest first", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    expect(rowTitles()).toEqual([
      "Salaire",
      "Restaurant",
      "Loyer",
      "Valeur enregistrée",
      "Assurance",
      "Valeur enregistrée",
    ]);
  });

  it("CA4 signs each movement's effect and shows each entry's value", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    for (const amount of [
      "+6’000 CHF",
      "−80 CHF",
      "−1’500 CHF",
      "5’000 CHF",
      "−300 CHF",
      "4’800 CHF",
    ]) {
      expect(screen.getByText(amount)).toBeTruthy();
    }
  });

  it("CA6 says Assurance no longer counts, and only Assurance", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    expect(
      screen.getAllByText(`Déjà compris dans ta saisie du 1er${NBSP}novembre`),
    ).toHaveLength(1);
  });

  it("CA18 reads each entry as its name, its date, its amount and the legend", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    expect(
      screen.getByLabelText(`Salaire, 10${NBSP}novembre, +6’000 CHF`),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        `Valeur enregistrée, 1er${NBSP}novembre, 5’000 CHF`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        `Assurance, 28${NBSP}octobre, −300 CHF, Déjà compris dans ta saisie du 1er${NBSP}novembre`,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Retour à Mon patrimoine")).toBeTruthy();
  });

  it("CA18 reads no amount while amounts are hidden, nor one with no rate", async () => {
    pages[`${COMPTE_COURANT}:`] = page(compteCourant, [
      movement(9, "Courses", "2026-11-12T09:00:00.000Z", null),
      ENTRY_NOV,
    ]);
    await open(COMPTE_COURANT);

    expect(await screen.findByText("—")).toBeTruthy();
    expect(screen.getByLabelText(`Courses, 12${NBSP}novembre`)).toBeTruthy();

    await act(async () =>
      useAmountVisibility.setState({ areAmountsHidden: true }),
    );
    expect(
      await screen.findByLabelText(`Valeur enregistrée, 1er${NBSP}novembre`),
    ).toBeTruthy();
    await act(async () =>
      useAmountVisibility.setState({ areAmountsHidden: false }),
    );
  });

  it("CA8 drops an unchecked movement when the tab is shown again", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Restaurant");
    pages[`${COMPTE_COURANT}:`] = page(
      { ...compteCourant, latestValue: 9500 },
      COMPTE_ENTRIES.filter((entry) => entry !== RESTAURANT),
    );

    // What unchecking it in a budget does to this read, then coming back.
    await act(() => invalidateAfterBudgetWrite(queryClient));
    expect(historyCalls()).toHaveLength(1);
    await act(async () => mockFocus());

    expect(await screen.findByLabelText("Comptes 9’500 CHF")).toBeTruthy();
    expect(screen.queryByText("Restaurant")).toBeNull();
  });

  it("CA9 puts a new entry on top and keeps the movements under it", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");
    pages[`${COMPTE_COURANT}:`] = page(
      { ...compteCourant, latestValue: 9000, recordedValue: 9000 },
      [snapshot(7, "2026-11-24T08:00:00.000Z", 9000), ...COMPTE_ENTRIES],
    );

    // What every write on « Mon patrimoine » does once it settles.
    await act(() =>
      queryClient.invalidateQueries({ queryKey: netWorthKeys.all }),
    );

    expect(
      await screen.findByLabelText(
        `Valeur enregistrée, 24${NBSP}novembre, 9’000 CHF`,
      ),
    ).toBeTruthy();
    expect(rowTitles().slice(0, 4)).toEqual([
      "Valeur enregistrée",
      "Salaire",
      "Restaurant",
      "Loyer",
    ]);
  });

  it("CA10 says nothing was checked since the Livret's only entry", async () => {
    pages[`${LIVRET}:`] = page(livret, [snapshot(8, NOV_1, 10_000)]);
    await open(LIVRET);

    expect(
      await screen.findByText(
        `Tu n'as rien pointé depuis ta saisie du 1er${NBSP}novembre.`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        `Valeur enregistrée, 1er${NBSP}novembre, 10’000 CHF`,
      ),
    ).toBeTruthy();
  });

  it("CA10 stays silent while movements sit above the last entry", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    expect(screen.queryByText(/Tu n'as rien pointé/)).toBeNull();
  });

  it("CA11 opens on the newest page and loads the next one going down", async () => {
    pages[`${COMPTE_COURANT}:`] = page(
      compteCourant,
      COMPTE_ENTRIES.slice(0, 2),
      "page-2",
    );
    pages[`${COMPTE_COURANT}:page-2`] = page(
      compteCourant,
      COMPTE_ENTRIES.slice(2),
    );
    await open(COMPTE_COURANT);
    await screen.findByText("Restaurant");
    expect(screen.queryByText("Loyer")).toBeNull();

    await act(async () => {
      screen.getByTestId("asset-history").props.onEndReached();
    });

    expect(await screen.findByText("Assurance")).toBeTruthy();
    expect(historyCalls().map(([, , query]) => query?.cursor)).toEqual([
      undefined,
      "page-2",
    ]);
    expect(rowTitles()).toHaveLength(6);
  });

  it("CA12 opens the existing sheet from « Modifier »", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    await fireEvent.press(screen.getByLabelText("Modifier"));

    expect(screen.getByText("sheet:Compte courant")).toBeTruthy();
  });

  it("CA13 shows what a debt kept: −200 down to zero, 0 at zero, +100 after", async () => {
    // Carte de crédit 200: 300 repaid, a further repayment, then a purchase.
    pages[`${CARTE}:`] = page(carte, [
      movement(10, "Achat", "2026-11-05T09:00:00.000Z", 100),
      movement(11, "Virement", "2026-11-04T09:00:00.000Z", 0),
      movement(12, "Remboursement", "2026-11-03T09:00:00.000Z", -200),
      snapshot(13, NOV_1, 200),
    ]);
    await open(CARTE);

    expect(
      await screen.findByLabelText(`Achat, 5${NBSP}novembre, +100 CHF`),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(`Virement, 4${NBSP}novembre, 0 CHF`),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(`Remboursement, 3${NBSP}novembre, −200 CHF`),
    ).toBeTruthy();
    expect(screen.getByLabelText("Comptes 100 CHF")).toBeTruthy();
  });

  it("CA14 shows each effect in the element's own currency", async () => {
    const euros = { ...compteCourant, currency: "EUR" as const };
    pages[`${COMPTE_COURANT}:`] = page(euros, [RESTAURANT, ENTRY_NOV]);
    await open(COMPTE_COURANT);

    expect(await screen.findByText(/^−80\s€$/)).toBeTruthy();
    expect(screen.getByText(/^5\s000\s€$/)).toBeTruthy();
  });

  it("CA19 shows « Courses » once per period, both under the same id", async () => {
    const courses = (at: string, effect: number, supersededAt: string | null) =>
      movement(14, "Courses", at, effect, supersededAt);
    pages[`${COMPTE_COURANT}:`] = page(
      { ...compteCourant, latestValue: 9140 },
      [
        SALAIRE,
        RESTAURANT,
        courses("2026-11-04T09:00:00.000Z", -280, null),
        LOYER,
        ENTRY_NOV,
        ASSURANCE,
        courses("2026-10-28T08:00:00.000Z", -120, NOV_1),
        ENTRY_OCT,
      ],
    );
    await open(COMPTE_COURANT);

    expect(
      await screen.findByLabelText(`Courses, 4${NBSP}novembre, −280 CHF`),
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        `Courses, 28${NBSP}octobre, −120 CHF, Déjà compris dans ta saisie du 1er${NBSP}novembre`,
      ),
    ).toBeTruthy();
    expect(rowTitles().filter((title) => title === "Courses")).toHaveLength(2);
    expect(screen.getByLabelText("Comptes 9’140 CHF")).toBeTruthy();
  });

  it("CA15 says an archived or unknown element is no longer there", async () => {
    pages[`${COMPTE_COURANT}:`] = new ApiError(
      "Not found",
      "ERR_ASSET_NOT_FOUND",
      404,
      null,
    );
    await open(COMPTE_COURANT);

    expect(
      await screen.findByText("Cet élément n'est plus disponible"),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Modifier")).toBeNull();
    await fireEvent.press(screen.getByText("Retour à Mon patrimoine"));
    expect(router.back).toHaveBeenCalled();
  });

  describe("leaving after archiving or deleting it here", () => {
    const gone = new ApiError("Not found", "ERR_ASSET_NOT_FOUND", 404, null);

    beforeEach(() => {
      jest.mocked(api.patch).mockResolvedValue({ data: compteCourant });
      jest.mocked(api.delete).mockResolvedValue({ success: true });
      jest.mocked(api.patch).mockClear();
      jest.mocked(api.delete).mockClear();
    });

    async function removeWith(...steps: string[]) {
      await open(COMPTE_COURANT);
      await screen.findByText("Salaire");
      // What the server answers once the element is archived or deleted.
      pages[`${COMPTE_COURANT}:`] = gone;
      await fireEvent.press(screen.getByLabelText("Modifier"));
      for (const step of steps) await fireEvent.press(screen.getByText(step));
      await waitFor(() => expect(router.back).toHaveBeenCalled());
      // The refetch saw the 404, and the screen has drawn what came of it.
      expect(
        queryClient.getQueryState(netWorthKeys.history(COMPTE_COURANT))?.status,
      ).toBe("error");
      await act(() => jest.advanceTimersByTimeAsync(0));
    }

    it("Q29 goes back after archiving without saying the element is gone", async () => {
      await removeWith("sheet:archive");

      expect(
        screen.queryByText("Cet élément n'est plus disponible"),
      ).toBeNull();
    });

    it("CA10 archives from the deletion confirmation, then goes back", async () => {
      await removeWith("sheet:delete", "dialog:archive");

      expect(api.patch).toHaveBeenCalledWith(
        expect.stringContaining(COMPTE_COURANT),
        { archived: true },
        expect.anything(),
        expect.anything(),
      );
      expect(api.delete).not.toHaveBeenCalled();
    });

    it("Q29 goes back after deleting without saying the element is gone", async () => {
      await removeWith("sheet:delete", "dialog:confirm");

      expect(
        screen.queryByText("Cet élément n'est plus disponible"),
      ).toBeNull();
    });
  });
});

describe("« Noter un virement » in the detail (PUL-393 CA1, CA8)", () => {
  const TRANSFER_ID = "00000000-0000-4000-8000-0000000000f1";
  const transferLine: AssetHistoryEntry = {
    type: "movement",
    id: TRANSFER_ID,
    at: "2026-11-12T09:00:00.000Z",
    name: "Virement vers Livret",
    effect: -600,
    supersededAt: null,
    transfer: {
      id: TRANSFER_ID,
      fromAssetId: COMPTE_COURANT,
      toAssetId: LIVRET,
      amount: 600,
      transferredAt: "2026-11-12T09:00:00.000Z",
      isCreation: false,
      label: { kind: "to", name: "Livret", nameStartsWithVowel: false },
    },
  };

  it("sits right after « Modifier » in the bar and opens the sheet on this account", async () => {
    await open(COMPTE_COURANT);
    await screen.findByText("Salaire");

    const labels = screen
      .getAllByLabelText(/^(Modifier|Noter un virement)$/)
      .map((node) => node.props.accessibilityLabel);
    expect(labels).toEqual(["Modifier", "Noter un virement"]);
    await fireEvent.press(screen.getByLabelText("Noter un virement"));

    expect(screen.getByText(`transfer-sheet:${COMPTE_COURANT}`)).toBeTruthy();
  });

  it("is absent on a debt", async () => {
    pages[`${CARTE}:`] = page(carte, [snapshot(13, NOV_1, 200)]);
    await open(CARTE);
    await screen.findByLabelText("Modifier");

    expect(screen.queryByLabelText("Noter un virement")).toBeNull();
  });

  it("opens a transfer line on a tap, and leaves the other lines inert", async () => {
    pages[`${COMPTE_COURANT}:`] = page(compteCourant, [transferLine, LOYER]);
    await open(COMPTE_COURANT);
    await screen.findByText("Virement vers Livret");

    expect(screen.queryByRole("button", { name: /^Loyer, / })).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: /^Virement vers Livret, / }),
    );

    expect(screen.getByText(`transfer-sheet:${TRANSFER_ID}`)).toBeTruthy();
  });
});

describe("the month-end projection in the detail (PUL-380)", () => {
  // Compte courant 3 800 with Loyer 1 500, Assurance 300 and Salaire 6 000
  // still to come this November.
  const current = { ...compteCourant, latestValue: 3800 };
  const NOVEMBER = { month: 11, year: 2026, value: 8000 };
  const withProjection = (
    monthEndProjection: AssetHistory["monthEndProjection"],
  ) => ({ ...page(current, [ENTRY_NOV]), monthEndProjection });

  it("CA1 shows « Fin novembre : 8’000 CHF » beside the value", async () => {
    pages[`${COMPTE_COURANT}:`] = withProjection(NOVEMBER);
    await open(COMPTE_COURANT);

    expect(await screen.findByText(`Fin novembre : 8’000 CHF`)).toBeTruthy();
    expect(screen.getByLabelText("Comptes 3’800 CHF")).toBeTruthy();
  });

  it("CA1 reads the line with what it assumes", async () => {
    pages[`${COMPTE_COURANT}:`] = withProjection(NOVEMBER);
    await open(COMPTE_COURANT);

    expect(
      await screen.findByLabelText(
        `Fin novembre : 8’000 CHF, si tout se passe comme prévu ce mois-ci`,
      ),
    ).toBeTruthy();
  });

  it("signs a negative projection like the value", async () => {
    pages[`${COMPTE_COURANT}:`] = withProjection({ ...NOVEMBER, value: -250 });
    await open(COMPTE_COURANT);

    expect(await screen.findByText(`Fin novembre : −250 CHF`)).toBeTruthy();
  });

  it("CA6 CA7 shows no line when nothing is to come", async () => {
    pages[`${COMPTE_COURANT}:`] = withProjection(null);
    await open(COMPTE_COURANT);
    await screen.findByLabelText("Comptes 3’800 CHF");

    expect(screen.queryByText(/^Fin /)).toBeNull();
  });

  it("shows no line when a server without the field answers", async () => {
    pages[`${COMPTE_COURANT}:`] = page(current, [ENTRY_NOV]);
    await open(COMPTE_COURANT);
    await screen.findByLabelText("Comptes 3’800 CHF");

    expect(screen.queryByText(/^Fin /)).toBeNull();
  });

  it("hides the amount like the value while amounts are hidden", async () => {
    pages[`${COMPTE_COURANT}:`] = withProjection(NOVEMBER);
    await open(COMPTE_COURANT);
    await screen.findByText(`Fin novembre : 8’000 CHF`);

    await act(async () =>
      useAmountVisibility.setState({ areAmountsHidden: true }),
    );
    expect(await screen.findByText(`Fin novembre : •••`)).toBeTruthy();
    expect(screen.getByLabelText("Comptes ••• CHF")).toBeTruthy();
    expect(
      screen.getByLabelText(
        `Fin novembre : •••, si tout se passe comme prévu ce mois-ci`,
      ),
    ).toBeTruthy();
    await act(async () =>
      useAmountVisibility.setState({ areAmountsHidden: false }),
    );
  });

  it("names the month in the interface language", async () => {
    mockLocale = "en";
    pages[`${COMPTE_COURANT}:`] = withProjection(NOVEMBER);
    await open(COMPTE_COURANT);

    expect(await screen.findByText("End of November: 8’000 CHF")).toBeTruthy();
  });

  it("reads the projection from the first page, like the asset", async () => {
    pages[`${COMPTE_COURANT}:`] = {
      ...page(current, [SALAIRE], "page-2"),
      monthEndProjection: NOVEMBER,
    };
    pages[`${COMPTE_COURANT}:page-2`] = {
      ...page(current, [ENTRY_NOV]),
      monthEndProjection: { ...NOVEMBER, value: 7900 },
    };
    await open(COMPTE_COURANT);
    await screen.findByText(`Fin novembre : 8’000 CHF`);

    await act(async () => {
      screen.getByTestId("asset-history").props.onEndReached();
    });

    expect(await screen.findByText("Valeur enregistrée")).toBeTruthy();
    expect(screen.queryByText(`Fin novembre : 7’900 CHF`)).toBeNull();
    expect(screen.getByText(`Fin novembre : 8’000 CHF`)).toBeTruthy();
  });
});

it("PUL-396 renders AssetDetailSkeleton with progressbar role while initial history is pending", async () => {
  let resolve!: (value: unknown) => void;
  jest.mocked(api.get).mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  await open(COMPTE_COURANT);

  const skeleton = screen.getByTestId("asset-detail-skeleton");
  expect(skeleton.props.accessibilityRole).toBe("progressbar");

  await act(async () => {
    resolve(page(contractAssets()[0], []));
  });
  queryClient.clear();
});
