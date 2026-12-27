import { fireEvent, render, within } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import {
  COMPTE_COURANT,
  contractAssets,
  LIVRET,
  REVOLUT,
  transferAccounts,
} from "@/core/testing/net-worth-accounts";

import { AssetGroupCard, AssetRows } from "./asset-group-card";

jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({
    locale: "fr",
    t: (key: string, options?: Record<string, unknown>) =>
      jest
        .requireActual("@/core/i18n/i18n")
        .translateForLocale("fr", key, options),
  }),
}));
jest.mock("../net-worth-api", () => ({ fetchAssetHistory: jest.fn() }));
const mockPrefetch = jest.fn();
jest.mock("@/core/query/query-client", () => ({
  queryClient: {
    prefetchInfiniteQuery: (...args: unknown[]) => mockPrefetch(...args),
  },
}));
jest.mock("@/core/ui/ripple", () => ({ useRipple: () => ({}) }));
// Paper's Menu mounts its items through a Portal and an animation loop that finish at the
// mercy of what ran before in the same process: this spec reads the items, not the animation.
jest.mock("@/core/ui/menu", () => {
  const { Pressable, Text, View } = jest.requireActual("react-native");
  const Menu = ({
    visible,
    anchor,
    children,
  }: {
    visible: boolean;
    anchor: React.ReactNode;
    children: React.ReactNode;
  }) => (
    <View>
      {anchor}
      {visible && children}
    </View>
  );
  function MenuItem({
    title,
    onPress,
  }: {
    title: string;
    onPress: () => void;
  }) {
    return (
      <Pressable onPress={onPress}>
        <Text>{title}</Text>
      </Pressable>
    );
  }
  Menu.Item = MenuItem;
  return { ...jest.requireActual("@/core/ui/menu"), Menu };
});
let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({
    width: 411,
    height: 891,
    scale: 1,
    fontScale: mockFontScale,
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const NOW = new Date("2026-11-24T12:00:00.000Z");
const actions = {
  open: jest.fn(),
  edit: jest.fn(),
  toggleArchive: jest.fn(),
  remove: jest.fn(),
  toggleDefault: jest.fn(),
  transfer: jest.fn(),
};

function card(
  overrides: Parameters<typeof contractAssets>[0] = [],
  defaultAccountId: string | null = null,
) {
  const assets = contractAssets(overrides);
  return render(
    <PaperProvider>
      <AssetGroupCard
        group={{
          id: "own",
          name: "Comptes",
          total: 15_400,
          assets: assets.slice(0, 3),
          isType: true,
        }}
        baseCurrency="CHF"
        accounts={assets}
        actions={actions}
        defaultAccountId={defaultAccountId}
      />
    </PaperProvider>,
  );
}

describe("what moved since my last entry (PUL-377)", () => {
  beforeEach(() => jest.useFakeTimers({ now: NOW, advanceTimers: true }));
  afterEach(() => jest.useRealTimers());

  const livretMoved = {
    recordedValue: 10_000,
    latestValue: 10_500,
    latestRecordedAt: "2026-11-24T08:00:00.000Z",
  };

  it("CA9 says +500 CHF since the entry of the day, signed", async () => {
    const view = await card([{}, {}, livretMoved]);
    const hidden = { includeHiddenElements: true };

    expect(
      view.getByText("+500 CHF depuis ta saisie du 24 novembre", hidden),
    ).toBeTruthy();
  });

  it("CA9 keeps the age when nothing was checked since the entry", async () => {
    const view = await card([
      {},
      {},
      { latestRecordedAt: "2026-11-24T08:00:00.000Z" },
    ]);

    expect(
      view.getByText("Mis à jour aujourd'hui", { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      view.queryByText(/depuis ta saisie/, { includeHiddenElements: true }),
    ).toBeNull();
  });

  it("CA8 offers no proposal to apply or dismiss", async () => {
    const view = await card([
      {},
      {},
      {
        ...livretMoved,
        suggestion: { delta: 500, proposedValue: 10_500 },
      },
    ]);

    expect(view.queryByText(/Je propose|Appliquer|Écarter/)).toBeNull();
  });
});

describe("a row opens the element's detail (PUL-379)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("CA1 opens the detail on a tap, and says so to TalkBack", async () => {
    const view = await card();
    const row = view.getByRole("button", { name: /^Compte courant, / });

    expect(row.props.accessibilityHint).toBe(
      "Ouvre le détail de Compte courant",
    );
    await fireEvent.press(row);

    expect(actions.open).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Compte courant" }),
    );
    expect(actions.edit).not.toHaveBeenCalled();
  });

  it("starts reading the history on press-in, with the detail's own query options", async () => {
    const view = await card();
    const [compteCourant] = contractAssets();

    await fireEvent(
      view.getByRole("button", { name: /^Compte courant, / }),
      "pressIn",
    );

    expect(mockPrefetch).toHaveBeenCalledTimes(1);
    const options = mockPrefetch.mock.calls[0][0];
    expect(options.queryKey).toEqual([
      "net-worth",
      "history",
      compteCourant.id,
    ]);
    expect(options.initialPageParam).toBeNull();
  });

  it("CA15 leaves an archived row inert", async () => {
    const [, , livret] = contractAssets();
    const view = await render(
      <PaperProvider>
        <AssetRows
          assets={[{ ...livret, archivedAt: "2026-11-20T10:00:00.000Z" }]}
          baseCurrency="CHF"
          accounts={[livret]}
          actions={actions}
          defaultAccountId={null}
        />
      </PaperProvider>,
    );

    expect(view.getByLabelText(/^Livret, /)).toBeTruthy();
    expect(view.queryByRole("button", { name: /^Livret, / })).toBeNull();
  });
});

describe("default account in the row (PUL-378)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("CA47 leaves « Utiliser par défaut… » off the menu of the default one", async () => {
    const view = await card([], LIVRET);
    await fireEvent.press(view.getByLabelText("Actions pour Livret"));

    expect(view.queryByText("Utiliser par défaut…")).toBeNull();
    expect(view.queryByText("Ne plus utiliser par défaut")).toBeNull();
  });

  it("CA47 offers « Utiliser par défaut… » on another element", async () => {
    const view = await card([], COMPTE_COURANT);
    await fireEvent.press(view.getByLabelText("Actions pour Revolut"));
    await fireEvent.press(view.getByText("Utiliser par défaut…"));

    expect(actions.toggleDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: REVOLUT }),
    );
  });

  it("CA35 neither badges nor offers the entry on an archived element", async () => {
    const view = await card(
      [{ archivedAt: "2026-11-02T00:00:00.000Z" }],
      COMPTE_COURANT,
    );
    await fireEvent.press(view.getByLabelText("Actions pour Compte courant"));

    expect(view.queryByText("Par défaut")).toBeNull();
    expect(view.queryByText("Utiliser par défaut…")).toBeNull();
  });

  it("CA47 badges the default account and no other", async () => {
    const view = await card([], COMPTE_COURANT);

    expect(view.getAllByText("Par défaut")).toHaveLength(1);
  });

  it("makes the « Par défaut » badge its own button, which opens the dialog", async () => {
    const view = await card([], LIVRET);

    const badge = view.getByTestId("default-badge");
    expect(badge.props.accessibilityRole).toBe("button");
    expect(badge.props.accessibilityLabel).toBe("Compte par défaut, changer");
    await fireEvent.press(badge);

    expect(actions.toggleDefault).toHaveBeenCalledWith(
      expect.objectContaining({ id: LIVRET }),
    );
  });

  it("CA30 sets the badge beside the name, outside the row's button", async () => {
    const view = await card([], LIVRET);
    const hidden = { includeHiddenElements: true };

    const badge = view.getByTestId("default-badge");
    // The nearest view holding both the badge and the name lays them out side by side.
    let line = badge.parent;
    while (line !== null && !within(line).queryByText("Livret", hidden)) {
      line = line.parent;
    }
    expect(StyleSheet.flatten(line?.props.style)?.flexDirection).toBe("row");
    const row = view.getByLabelText(/^Livret, /);
    expect(within(row).queryByTestId("default-badge")).toBeNull();
  });

  it("keeps the badge out of the row's own label", async () => {
    const view = await card([], LIVRET);

    const row = view.getByLabelText(/^Livret, /);
    expect(row.props.accessibilityLabel).not.toMatch(/Par défaut/);
  });
});

describe("the row menu next to the detail (PUL-379)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("CA12 keeps Modifier, Archiver and Supprimer in the row's menu", async () => {
    const view = await card();

    await fireEvent.press(view.getByLabelText("Actions pour Compte courant"));
    expect(view.getByText("Archiver")).toBeTruthy();
    expect(view.getByText("Supprimer")).toBeTruthy();
    await fireEvent.press(view.getByText("Modifier"));

    expect(actions.edit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Compte courant" }),
    );
    expect(actions.open).not.toHaveBeenCalled();
  });
});

describe("a separated account (PUL-389 CA3, CA5)", () => {
  const separated = [{}, { separatedFromBudget: true }];

  it("CA3 wears « Séparé du budget », said to TalkBack too", async () => {
    const view = await card(separated);

    expect(
      view.getAllByText("Séparé du budget", { includeHiddenElements: true }),
    ).toHaveLength(1);
    expect(
      view.getByRole("button", { name: /^Revolut, .*Séparé du budget/ }),
    ).toBeTruthy();
    expect(
      view.queryAllByText("Séparé du budget", { includeHiddenElements: true }),
    ).toHaveLength(1);
  });

  it("CA5 offers « Utiliser par défaut… » to every account but it", async () => {
    const view = await card(separated);

    await fireEvent.press(view.getByLabelText("Actions pour Revolut"));
    expect(view.queryByText("Utiliser par défaut…")).toBeNull();

    await fireEvent.press(view.getByLabelText("Actions pour Compte courant"));
    expect(view.getByText("Utiliser par défaut…")).toBeTruthy();
  });
});

describe("« Noter un virement » in the menu (PUL-393 CA1)", () => {
  const accounts = transferAccounts();
  const menuOf = async (name: string, all: typeof accounts = accounts) => {
    const view = await render(
      <PaperProvider>
        <AssetRows
          assets={all}
          baseCurrency="CHF"
          accounts={all}
          actions={actions}
          defaultAccountId={null}
        />
      </PaperProvider>,
    );
    await fireEvent.press(view.getByLabelText(`Actions pour ${name}`));
    return view;
  };

  beforeEach(() => jest.clearAllMocks());

  it("comes right after « Modifier »", async () => {
    const view = await menuOf("Compte courant");

    expect(
      view
        .getAllByText(/^(Modifier|Noter un virement|Archiver|Supprimer)$/)
        .map((item) => item.props.children),
    ).toEqual(["Modifier", "Noter un virement", "Archiver", "Supprimer"]);
  });

  it("says under « Archiver » and « Supprimer » what each does (PUL-398 CA31)", async () => {
    const view = await menuOf("Compte courant");

    expect(
      view.getByText(
        "Ne compte plus dans ta fortune. Tu le retrouves dans Archives.",
      ),
    ).toBeTruthy();
    expect(view.getByText("Disparaît avec tout son historique.")).toBeTruthy();
  });

  it("opens the transfer of that account", async () => {
    const view = await menuOf("Revolut");

    await fireEvent.press(view.getByText("Noter un virement"));

    expect(actions.transfer).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Revolut" }),
    );
  });

  it.each(["Chantier Dupont", "Chantier Martin"])(
    "is offered on %s",
    async (name) => {
      const view = await menuOf(name);

      expect(view.getByText("Noter un virement")).toBeTruthy();
    },
  );

  it.each(["Crédit auto", "Chantier Lyon", "Ancien"])(
    "is absent on %s",
    async (name) => {
      const view = await menuOf(name);

      expect(view.queryByText("Noter un virement")).toBeNull();
    },
  );
});

describe("a row at large text", () => {
  afterEach(() => {
    mockFontScale = 1;
  });

  it.each([1, 1.5, 2])(
    "puts the value under the whole name from the accessible scale (scale: %s)",
    async (fontScale) => {
      mockFontScale = fontScale;
      const view = await card();
      const name = view.getByText("Compte courant", {
        includeHiddenElements: true,
      });
      const value = view.getByText(/^5.000 CHF$/, {
        includeHiddenElements: true,
      });
      const stacked = fontScale >= 1.5;

      expect(name.props.numberOfLines).toBe(stacked ? undefined : 2);
      expect(value.props.numberOfLines).toBe(1);
      // The nearest view holding both: a row side by side, a column stacked.
      let line = value.parent;
      while (
        line !== null &&
        !within(line).queryByText("Compte courant", {
          includeHiddenElements: true,
        })
      ) {
        line = line.parent;
      }
      expect(StyleSheet.flatten(line?.props.style)?.flexDirection).toBe(
        stacked ? undefined : "row",
      );
    },
  );

  it.each([1, 2])(
    "never lets the badge spill over the lines around it once it wraps (scale: %s)",
    async (fontScale) => {
      mockFontScale = fontScale;
      const view = await card([], COMPTE_COURANT);

      const margin = StyleSheet.flatten(
        view.getByTestId("default-badge").props.style,
      )?.marginVertical;
      if (fontScale === 1) expect(margin).toBeLessThan(0);
      else expect(margin).toBe(0);
    },
  );
});
