import { act, fireEvent, render, within } from "@testing-library/react-native";
import { Linking, StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import SettingsScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/index";
import { fetchLatestWhatsNew } from "@/core/system/whats-new-store";

let mockFontScale = 1;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 800, fontScale: mockFontScale }),
}));

const mockIsFocused = jest.fn(() => true);

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useNavigation: () => ({ isFocused: mockIsFocused }),
}));
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
const mockSignOut = jest.fn(async () => undefined);
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ user: { email: "max@example.com" }, signOut: mockSignOut }),
}));
jest.mock("@/core/system/whats-new-sheet", () => ({
  WhatsNewModal: () => null,
}));
jest.mock("@/core/system/whats-new-store", () => ({
  fetchLatestWhatsNew: jest.fn(),
}));
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => false,
}));
jest.mock("@/core/observability/product-events", () => ({
  captureStoreReviewRequested: jest.fn(),
}));
jest.mock("@/core/ui/screen-app-bar", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    ScreenAppBar: ({ largeTitle }: { largeTitle: string }) => (
      <Text>{largeTitle}</Text>
    ),
  };
});
jest.mock("@/core/ui/pull-to-refresh", () => ({
  usePullToRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock("@/features/connections/connections-queries", () => ({
  useConnections: () => ({ data: [] }),
}));
jest.mock("@/features/tags/tag-queries", () => ({
  useTags: () => ({ data: [] }),
}));
let mockProfile: unknown;
jest.mock("@/features/account/account-queries", () => ({
  useUserProfile: () => ({ data: mockProfile, refetch: jest.fn() }),
}));
jest.mock("@/features/feedback/components/feedback-sheet", () => ({
  FeedbackSheet: () => null,
}));
jest.mock("@/features/suggestion/components/suggestion-sheet", () => ({
  SuggestionSheet: () => null,
}));
jest.mock("@/features/account/components/profile-sheet", () => ({
  ProfileSheet: () => null,
}));

const ROW = "settings.account.rows.whatsNew.title";

async function tapWhileLoading() {
  let answer: (entry: undefined) => void = () => undefined;
  jest.mocked(fetchLatestWhatsNew).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const view = await render(
    <PaperProvider>
      <SettingsScreen />
    </PaperProvider>,
  );
  await fireEvent.press(view.getByText(ROW));
  return { view, fail: () => act(async () => answer(undefined)) };
}

const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);

beforeEach(() => {
  jest.mocked(fetchLatestWhatsNew).mockReset();
  openURL.mockClear();
  mockIsFocused.mockReturnValue(true);
  mockFontScale = 1;
  mockProfile = undefined;
});

it("asks for the release notes once however often the row is tapped", async () => {
  const { view, fail } = await tapWhileLoading();
  await fireEvent.press(view.getByText(ROW));
  expect(fetchLatestWhatsNew).toHaveBeenCalledTimes(1);

  await fail();
  expect(openURL).toHaveBeenCalledTimes(1);
});

it("signs out only once the user has read what it does", async () => {
  const view = await render(
    <PaperProvider>
      <SettingsScreen />
    </PaperProvider>,
  );
  expect(view.getByText("settings.account.title")).toBeTruthy();

  await fireEvent.press(view.getByText("common.signOut"));
  expect(view.getByText("settings.account.signOut.description")).toBeTruthy();
  expect(mockSignOut).not.toHaveBeenCalled();

  await fireEvent.press(view.getAllByText("common.signOut").at(-1)!);
  expect(mockSignOut).toHaveBeenCalledTimes(1);
});

it("opens nothing over the screen the user moved on to meanwhile", async () => {
  const { fail } = await tapWhileLoading();
  mockIsFocused.mockReturnValue(false);

  await fail();
  expect(openURL).not.toHaveBeenCalled();
});

it.each([
  [1, 1, false],
  [2, undefined, true],
])(
  "gives the name and email the whole row in very large text (×%s)",
  async (fontScale, lines, isUnder) => {
    mockFontScale = fontScale;
    mockProfile = { firstName: "Nadine", email: "nadine@example.com" };
    const view = await render(
      <PaperProvider>
        <SettingsScreen />
      </PaperProvider>,
    );

    expect(view.getByText("Nadine").props.numberOfLines).toBe(lines);
    expect(view.getByText("nadine@example.com").props.numberOfLines).toBe(
      lines,
    );
    view.getByText("settings.account.editProfile");
    const identity = within(view.getByTestId("settings-identity"));
    expect(identity.queryByText("settings.account.editProfile") !== null).toBe(
      isUnder,
    );
  },
);

it("keeps the room of « Modifier » until the profile is read", async () => {
  mockFontScale = 2;
  const view = await render(
    <PaperProvider>
      <SettingsScreen />
    </PaperProvider>,
  );

  expect(view.queryByText("settings.account.editProfile")).toBeNull();
  const room = within(view.getByTestId("settings-identity")).getByTestId(
    "settings-edit-room",
  );
  expect(StyleSheet.flatten(room.props.style).minHeight).toBe(52);
});
