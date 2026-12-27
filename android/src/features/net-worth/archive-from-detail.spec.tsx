import { QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import type { Asset } from "pulpe-shared";
import { PaperProvider } from "react-native-paper";

import NetWorthStackLayout from "@/app/(main)/(tabs)/(net-worth)/_layout";
import { api } from "@/core/api/api";
import { ApiError } from "@/core/api/api-error";
import { queryClient } from "@/core/query/query-client";
import {
  COMPTE_COURANT,
  contractAssets,
  REVOLUT,
} from "@/core/testing/net-worth-accounts";
import { netWorthKeys } from "@/features/net-worth/net-worth-keys";

// The tab's stack, reduced to what matters here: the list stays mounted under the detail.
let mockDetailId: string | null = null;
let mockRedrawStack: () => void = () => undefined;
function mockShowDetail(id: string | null) {
  mockDetailId = id;
  mockRedrawStack();
}
jest.mock("expo-router", () => {
  const React = jest.requireActual("react");
  return {
    router: {
      push: jest.fn((path: string) =>
        mockShowDetail(path.split("/").at(-1) ?? null),
      ),
      back: jest.fn(() => mockShowDetail(null)),
    },
    Stack: () => {
      const List = jest.requireActual(
        "@/app/(main)/(tabs)/(net-worth)/net-worth",
      ).default;
      const Detail = jest.requireActual(
        "@/app/(main)/(tabs)/(net-worth)/asset/[id]",
      ).default;
      const [, redraw] = React.useReducer((count: number) => count + 1, 0);
      mockRedrawStack = redraw;
      return (
        <>
          <List />
          {mockDetailId !== null && <Detail />}
        </>
      );
    },
    useLocalSearchParams: () => ({ id: mockDetailId }),
    useFocusEffect: () => undefined,
    useIsFocused: () => mockDetailId === null,
  };
});
jest.mock("@/core/api/api", () => ({
  api: { get: jest.fn(), patch: jest.fn(), put: jest.fn() },
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: { user: unknown }) => unknown) =>
    select({ user: null }),
}));
jest.mock("@/core/vault/vault-store", () => ({
  useVaultStore: (select: (state: { status: string }) => unknown) =>
    select({ status: "unlocked" }),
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
  SafeAreaView: jest.requireActual("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock("@/features/net-worth/net-worth-intro-gate", () => ({
  hasSeenNetWorthIntro: () => true,
  markNetWorthIntroSeen: jest.fn(),
}));
jest.mock("@/features/net-worth/components/net-worth-intro-sheet", () => ({
  NetWorthIntroSheet: () => null,
}));
jest.mock("@/features/net-worth/components/net-worth-hero", () => ({
  NetWorthHero: () => null,
}));
jest.mock("@/features/net-worth/components/net-worth-allocation", () => ({
  NetWorthAllocation: () => null,
}));
jest.mock("@/features/net-worth/components/default-account-dialog", () => ({
  DefaultAccountDialog: () => null,
}));
jest.mock("@/features/net-worth/components/transfer-sheet", () => ({
  TransferSheet: () => null,
}));
// The sheet and the dialog are tested on their own; here they only hand back
// what the detail wires.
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
      onArchive,
    }: {
      asset: Asset | null;
      onArchive: (asset: Asset) => void;
    }) =>
      asset === null ? null : (
        <Text onPress={() => onArchive(asset)}>dialog:archive</Text>
      ),
  };
});

const NOTICE = "Compte courant est dans les archives.";
const WRITE_ERROR = "L'enregistrement a échoué. Réessaie.";
const NOT_FOUND = "Cet élément n'est plus disponible";

/** What the server holds: archiving the default account clears the setting. */
let archivedAt: string | null;
let defaultAccountId: string | null;

const accounts = () => contractAssets([{ archivedAt }]).slice(0, 2);

beforeEach(() => {
  // TanStack keeps a finished mutation five minutes: on a real timer, Jest waits for it before it exits.
  jest.useFakeTimers({ advanceTimers: true });
  archivedAt = null;
  defaultAccountId = null;
  mockDetailId = null;
  queryClient.clear();
  jest.clearAllMocks();
  jest.mocked(api.get).mockImplementation(async (path) => {
    if (path === "/assets") {
      const [{ categoryId }] = accounts();
      return {
        data: {
          totals: { baseCurrency: "CHF", gross: 5400, debts: 0, net: 5400 },
          categories: [{ id: categoryId, name: "Comptes", total: 5400 }],
          assets: accounts(),
          rates: {},
        },
      };
    }
    if (path.endsWith("/history")) {
      if (archivedAt !== null) {
        throw new ApiError("Not found", "ERR_ASSET_NOT_FOUND", 404, null);
      }
      return { data: { asset: accounts()[0], entries: [], nextCursor: null } };
    }
    return { data: { defaultAccountId } };
  });
  jest.mocked(api.patch).mockImplementation(async (_path, changes) => {
    const { archived } = changes as { archived: boolean };
    archivedAt = archived ? "2026-12-21T08:00:00.000Z" : null;
    if (archived && defaultAccountId === COMPTE_COURANT) {
      defaultAccountId = null;
    }
    return { data: accounts()[0] };
  });
  jest.mocked(api.put).mockImplementation(async (_path, settings) => {
    ({ defaultAccountId } = settings as { defaultAccountId: string });
    return { data: { defaultAccountId } };
  });
});

afterEach(() => jest.useRealTimers());

async function openDetail() {
  await render(
    <QueryClientProvider client={queryClient}>
      <PaperProvider>
        <NetWorthStackLayout />
      </PaperProvider>
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByLabelText(/^Compte courant, /));
  await fireEvent.press(await screen.findByLabelText("Modifier"));
}

/** The second step lets the screen draw what the first one triggered, a fade-out included. */
async function elapse(ms: number) {
  await act(async () => jest.advanceTimersByTime(ms));
  await act(async () => jest.advanceTimersByTime(300));
}

const isOnDetail = () => screen.queryByTestId("asset-history") !== null;

describe.each([
  ["« Archiver » in the form", ["sheet:archive"]],
  ["« Archiver plutôt » in the deletion", ["sheet:delete", "dialog:archive"]],
])("archiving from the detail with %s (PUL-398 CA32)", (_name, steps) => {
  async function archive() {
    await openDetail();
    for (const step of steps) await fireEvent.press(screen.getByText(step));
  }

  // The first test to run loads both screens: more than Jest's five seconds on a busy machine.
  it("names the account on the list, and « Annuler » takes it back", async () => {
    defaultAccountId = REVOLUT;
    await archive();

    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(isOnDetail()).toBe(false);
    expect(router.back).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText("Annuler"));

    await waitFor(() => expect(archivedAt).toBeNull());
    expect(await screen.findByLabelText(/^Compte courant, /)).toBeTruthy();
    expect(api.put).not.toHaveBeenCalled();
  }, 30_000);

  it("gives the default role back with « Annuler »", async () => {
    defaultAccountId = COMPTE_COURANT;
    await archive();
    await screen.findByText(NOTICE);
    expect(defaultAccountId).toBeNull();

    await fireEvent.press(screen.getByText("Annuler"));

    await waitFor(() => expect(defaultAccountId).toBe(COMPTE_COURANT));
    expect(archivedAt).toBeNull();
    expect(await screen.findByTestId("default-badge")).toBeTruthy();
  });

  it("stays on the detail and says so when the write fails", async () => {
    jest.mocked(api.patch).mockRejectedValue(new Error("offline"));
    await archive();

    expect(await screen.findByText(WRITE_ERROR)).toBeTruthy();
    expect(isOnDetail()).toBe(true);
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

it("still announces the archiving, without going back twice, when I left before it landed", async () => {
  let land = () => {};
  const write = jest.mocked(api.patch).getMockImplementation();
  jest.mocked(api.patch).mockImplementation(async (...args) => {
    await new Promise<void>((resolve) => {
      land = resolve;
    });
    return write?.(...args);
  });
  await openDetail();
  await fireEvent.press(screen.getByText("sheet:archive"));

  await act(async () => mockShowDetail(null));
  await act(async () => land());

  expect(await screen.findByText(NOTICE)).toBeTruthy();
  expect(router.back).not.toHaveBeenCalled();
});

it("does not say the account is gone while the list is still being read again", async () => {
  const read = jest.mocked(api.get).getMockImplementation();
  let land = () => {};
  await openDetail();
  jest.mocked(api.get).mockImplementation(async (...args) => {
    if (args[0] === "/assets") {
      await new Promise<void>((resolve) => {
        land = resolve;
      });
    }
    return read?.(...args);
  });
  await fireEvent.press(screen.getByText("sheet:archive"));
  await waitFor(() =>
    expect(
      queryClient.getQueryState(netWorthKeys.history(COMPTE_COURANT))?.status,
    ).toBe("error"),
  );
  await elapse(0);

  expect(isOnDetail()).toBe(true);
  expect(screen.queryByText(NOT_FOUND)).toBeNull();

  await act(async () => land());
  expect(await screen.findByText(NOTICE)).toBeTruthy();
});

it("leaves the second archived account its full time to be taken back", async () => {
  await openDetail();
  await fireEvent.press(screen.getByText("sheet:archive"));
  await screen.findByText(NOTICE);
  await elapse(5000);

  await fireEvent.press(screen.getByLabelText("Actions pour Revolut"));
  await fireEvent.press(await screen.findByText("Archiver"));
  await screen.findByText("Revolut est dans les archives.");
  await elapse(5000);

  expect(screen.getByText("Revolut est dans les archives.")).toBeTruthy();
  await elapse(3000);
  expect(screen.queryByText("Revolut est dans les archives.")).toBeNull();
});

it("opens the account again after « Annuler » without saying it is gone", async () => {
  await openDetail();
  await fireEvent.press(screen.getByText("sheet:archive"));
  await screen.findByText(NOTICE);
  await fireEvent.press(screen.getByText("Annuler"));
  const row = await screen.findByLabelText(/^Compte courant, /);

  // The history is still being read when the detail opens.
  jest.mocked(api.get).mockReturnValue(new Promise(() => undefined));
  await fireEvent.press(row);

  expect(screen.queryByText(NOT_FOUND)).toBeNull();
  expect(screen.getByTestId("asset-detail-skeleton")).toBeTruthy();
});

it("still shows at once the history already read when archived from the list then taken back", async () => {
  await openDetail();
  await act(async () => mockShowDetail(null));
  await fireEvent.press(screen.getByLabelText("Actions pour Compte courant"));
  await fireEvent.press(await screen.findByText("Archiver"));
  await screen.findByText(NOTICE);
  await fireEvent.press(screen.getByText("Annuler"));
  const row = await screen.findByLabelText(/^Compte courant, /);

  jest.mocked(api.get).mockReturnValue(new Promise(() => undefined));
  await fireEvent.press(row);

  expect(isOnDetail()).toBe(true);
  expect(screen.queryByTestId("asset-detail-skeleton")).toBeNull();
});
