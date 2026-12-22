import { act, fireEvent, render } from "@testing-library/react-native";
import type { Asset, NetWorth } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import NetWorthScreen from "@/app/(main)/(tabs)/(net-worth)/net-worth";
import { contractAssets } from "@/core/testing/net-worth-accounts";
import { ArchivedAccountProvider } from "@/features/net-worth/archived-account-context";
import { useNetWorth } from "@/features/net-worth/net-worth-queries";

let mockHasSeenIntro = false;

// The official mock pulls react-native-worklets' native module, which Jest 29 cannot load.
jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  const passThrough = (value: unknown) => value;
  return {
    __esModule: true,
    default: { View, createAnimatedComponent: passThrough },
    Easing: { out: passThrough, cubic: passThrough },
    useReducedMotion: () => true,
    useSharedValue: (value: number) => ({ value }),
    useEvent: () => undefined,
    useAnimatedStyle: (style: () => object) => style(),
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values.at(-1),
    withSpring: passThrough,
    withTiming: passThrough,
  };
});

let mockIsFocused = true;
jest.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useIsFocused: () => mockIsFocused,
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/features/net-worth/net-worth-intro-gate", () => ({
  hasSeenNetWorthIntro: () => mockHasSeenIntro,
  markNetWorthIntroSeen: () => {
    mockHasSeenIntro = true;
  },
}));
const mockUpdateAsset = { mutate: jest.fn(), mutateAsync: jest.fn() };
const mockUpdateSettings = { mutate: jest.fn() };
const mockInvalidateSettings = jest.fn();
let mockDefaultAccountId: string | null = null;
jest.mock("@/features/net-worth/net-worth-queries", () => {
  const mutation = () => ({ mutate: jest.fn() });
  return {
    refetchStaleNetWorth: jest.fn(),
    useNetWorth: jest.fn(),
    useDeleteAsset: mutation,
    useAssetBudgetImpact: () => ({ isSuccess: false, isPending: false }),
    useUpdateAsset: () => mockUpdateAsset,
  };
});
jest.mock("@/core/user-settings/user-settings-queries", () => ({
  useUserSettings: () => ({ data: { defaultAccountId: mockDefaultAccountId } }),
  invalidateUserSettings: () => mockInvalidateSettings(),
}));
jest.mock("@/features/account/account-queries", () => ({
  useUpdateUserSettings: () => mockUpdateSettings,
}));
// The rows are tested on their own; here they only hand back what the screen
// wires: the actions on the first element.
jest.mock("@/features/net-worth/components/asset-group-card", () => {
  const { Pressable: Press } = jest.requireActual("react-native");
  return {
    AssetGroupCard: ({
      group,
      actions,
    }: {
      group: { assets: object[] };
      actions: Record<string, (asset: object) => void>;
    }) => (
      <>
        <Press
          testID="row-archive"
          onPress={() => actions.toggleArchive(group.assets[0])}
        />
        <Press
          testID="row-default"
          onPress={() => actions.toggleDefault(group.assets[0])}
        />
        <Press
          testID="row-transfer"
          onPress={() => actions.transfer(group.assets[0])}
        />
      </>
    ),
    AssetRows: () => null,
  };
});
jest.mock("@/features/net-worth/components/transfer-sheet", () => {
  const { Text: Label } = jest.requireActual("react-native");
  return {
    TransferSheet: ({ fromId }: { fromId: string }) => (
      <Label>{`transfer-sheet:${fromId}`}</Label>
    ),
  };
});
// The sheets are tested on their own; here they only say they are open and
// hand back the outcome the tab reacts to.
jest.mock("@/features/net-worth/components/net-worth-intro-sheet", () => {
  const { Pressable: Press, Text: Label } = jest.requireActual("react-native");
  return {
    NetWorthIntroSheet: ({
      source,
      isEmpty,
      onFinish,
    }: {
      source: string;
      isEmpty: boolean;
      onFinish: (outcome: object) => void;
    }) => (
      <>
        <Label>{`intro:${source}`}</Label>
        <Press
          testID="intro-primary"
          onPress={() =>
            onFinish({ kind: "completed", action: isEmpty ? "add" : "done" })
          }
        />
        <Press
          testID="intro-later"
          onPress={() => onFinish({ kind: "skipped", step: 0 })}
        />
      </>
    ),
  };
});
jest.mock("@/features/net-worth/components/asset-form-sheet", () => {
  const { Text: Label } = jest.requireActual("react-native");
  return { AssetFormSheet: () => <Label>asset-form</Label> };
});
jest.mock("@/features/net-worth/components/net-worth-hero", () => ({
  NetWorthHero: () => null,
}));
jest.mock("@/features/net-worth/components/net-worth-allocation", () => ({
  NetWorthAllocation: () => null,
}));

const CATEGORY = "00000000-0000-4000-8000-000000000001";

const account: Asset = {
  id: "00000000-0000-4000-8000-0000000000aa",
  categoryId: CATEGORY,
  name: "Compte",
  currency: "CHF",
  direction: "own",
  inPulpe: false,
  separatedFromBudget: false,
  archivedAt: null,
  latestValue: 100,
  recordedValue: 100,
  latestRecordedAt: "2026-11-01T10:00:00.000Z",
  convertedValue: 100,
  suggestion: null,
};

function netWorth(assets: Asset[]): NetWorth {
  const gross = assets.reduce((sum, a) => sum + (a.convertedValue ?? 0), 0);
  return {
    totals: {
      baseCurrency: "CHF",
      gross,
      debts: 0,
      net: gross,
      incomplete: false,
    },
    categories: [{ id: CATEGORY, name: "Comptes", total: gross }],
    assets,
    rates: {},
  };
}

function serve(data: NetWorth | undefined, isPending = false) {
  jest.mocked(useNetWorth).mockReturnValue({
    data,
    isPending,
    refetch: jest.fn(),
  } as unknown as ReturnType<typeof useNetWorth>);
}

const renderTab = () =>
  render(
    <PaperProvider>
      <NetWorthScreen />
    </PaperProvider>,
    { wrapper: ArchivedAccountProvider },
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockDefaultAccountId = null;
  mockHasSeenIntro = false;
  mockIsFocused = true;
});

it("opens the explainer by itself once the net worth has loaded, then never again", async () => {
  serve(undefined, true);
  const view = await renderTab();
  expect(view.queryByText("intro:auto")).toBeNull();

  serve(netWorth([account]));
  await view.rerender(
    <PaperProvider>
      <NetWorthScreen />
    </PaperProvider>,
  );
  expect(view.getByText("intro:auto")).toBeTruthy();

  await fireEvent.press(view.getByTestId("intro-later"));
  expect(view.queryByText("intro:auto")).toBeNull();

  await view.unmount();
  const again = await renderTab();
  expect(again.queryByText("intro:auto")).toBeNull();
});

it("waits for the tab to be back in front when the net worth lands after the user left", async () => {
  mockIsFocused = false;
  serve(netWorth([account]));
  const view = await renderTab();
  expect(view.queryByText("intro:auto")).toBeNull();

  mockIsFocused = true;
  await view.rerender(
    <PaperProvider>
      <NetWorthScreen />
    </PaperProvider>,
  );
  expect(view.getByText("intro:auto")).toBeTruthy();
});

it("reopens from « ? » once already seen", async () => {
  mockHasSeenIntro = true;
  serve(netWorth([account]));
  const view = await renderTab();
  expect(view.queryByText("intro:help")).toBeNull();

  await fireEvent.press(view.getByLabelText("netWorth.intro.help"));

  expect(view.getByText("intro:help")).toBeTruthy();
});

it("leads an empty net worth from the explainer to the creation form", async () => {
  serve(netWorth([]));
  const view = await renderTab();
  expect(view.queryByText("asset-form")).toBeNull();

  await fireEvent.press(view.getByTestId("intro-primary"));

  expect(view.queryByText("intro:auto")).toBeNull();
  expect(view.getByText("asset-form")).toBeTruthy();
});

it("closes on « Compris » without opening the form when accounts exist", async () => {
  serve(netWorth([account]));
  const view = await renderTab();

  await fireEvent.press(view.getByTestId("intro-primary"));

  expect(view.queryByText("intro:auto")).toBeNull();
  expect(view.queryByText("asset-form")).toBeNull();
});

describe("the default account from « Mon patrimoine » (PUL-378)", () => {
  const compteCourant = contractAssets()[0];
  const revolut = contractAssets()[1];
  const assets = contractAssets().slice(0, 2);

  beforeEach(() => {
    mockHasSeenIntro = true;
    serve({
      ...netWorth(assets),
      categories: [
        { id: compteCourant.categoryId, name: "Comptes", total: 5400 },
      ],
    });
  });

  it("CA47 takes the first element as default after the dialog, then lets it go", async () => {
    const view = await renderTab();
    await fireEvent.press(view.getByTestId("row-default"));
    expect(mockUpdateSettings.mutate).not.toHaveBeenCalled();
    await fireEvent.press(view.getByText("netWorth.defaultDialog.confirm"));
    expect(mockUpdateSettings.mutate.mock.calls[0][0]).toEqual({
      defaultAccountId: compteCourant.id,
    });

    mockDefaultAccountId = compteCourant.id;
    await view.rerender(
      <PaperProvider>
        <NetWorthScreen />
      </PaperProvider>,
    );
    await fireEvent.press(view.getByTestId("row-default"));
    await fireEvent.press(view.getByText("netWorth.account.unsetDefault"));
    expect(mockUpdateSettings.mutate.mock.calls[1][0]).toEqual({
      defaultAccountId: null,
    });
    expect(revolut.id).not.toBe(compteCourant.id);
  });

  it("CA35 reads the setting again once an element is archived", async () => {
    const view = await renderTab();
    let land = () => {};
    mockUpdateAsset.mutateAsync.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        land = resolve;
      }),
    );
    await fireEvent.press(view.getByTestId("row-archive"));

    expect(mockUpdateAsset.mutateAsync).toHaveBeenCalledWith(
      { assetId: compteCourant.id, changes: { archived: true } },
      expect.anything(),
    );
    expect(mockInvalidateSettings).not.toHaveBeenCalled();
    await act(async () => land());
    expect(mockInvalidateSettings).toHaveBeenCalledTimes(1);
    expect(view.getByText("netWorth.account.archivedNotice")).toBeTruthy();
  });
});

it("PUL-393 CA1 opens « Noter un virement » on the account of the row", async () => {
  mockHasSeenIntro = true;
  const assets = contractAssets().slice(0, 2);
  serve({
    ...netWorth(assets),
    categories: [{ id: assets[0].categoryId, name: "Comptes", total: 5400 }],
  });
  const view = await renderTab();
  expect(view.queryByText(/^transfer-sheet:/)).toBeNull();

  await fireEvent.press(view.getByTestId("row-transfer"));

  expect(view.getByText(`transfer-sheet:${assets[0].id}`)).toBeTruthy();
});

it("PUL-396 renders NetWorthSkeleton with progressbar role during initial load", async () => {
  jest.mocked(useNetWorth).mockReturnValue({
    isPending: true,
    data: undefined,
    refetch: jest.fn(),
  } as unknown as ReturnType<typeof useNetWorth>);

  const view = await renderTab();
  const skeleton = view.getByTestId("net-worth-skeleton");
  expect(skeleton.props.accessibilityRole).toBe("progressbar");
});
