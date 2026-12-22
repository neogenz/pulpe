import { act, fireEvent, render } from "@testing-library/react-native";
import { Linking } from "react-native";
import { PaperProvider } from "react-native-paper";

import SettingsScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/index";
import { fetchLatestWhatsNew } from "@/core/system/whats-new-store";

const mockIsFocused = jest.fn(() => true);

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useNavigation: () => ({ isFocused: mockIsFocused }),
}));
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ user: { email: "max@example.com" }, signOut: jest.fn() }),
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
jest.mock("@/core/ui/screen-app-bar", () => ({ ScreenAppBar: () => null }));
jest.mock("@/core/ui/pull-to-refresh", () => ({
  usePullToRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock("@/features/connections/connections-queries", () => ({
  useConnections: () => ({ data: [] }),
}));
jest.mock("@/features/tags/tag-queries", () => ({
  useTags: () => ({ data: [] }),
}));
jest.mock("@/features/account/account-queries", () => ({
  useUserProfile: () => ({ data: undefined, refetch: jest.fn() }),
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
});

it("asks for the release notes once however often the row is tapped", async () => {
  const { view, fail } = await tapWhileLoading();
  await fireEvent.press(view.getByText(ROW));
  expect(fetchLatestWhatsNew).toHaveBeenCalledTimes(1);

  await fail();
  expect(openURL).toHaveBeenCalledTimes(1);
});

it("opens nothing over the screen the user moved on to meanwhile", async () => {
  const { fail } = await tapWhileLoading();
  mockIsFocused.mockReturnValue(false);

  await fail();
  expect(openURL).not.toHaveBeenCalled();
});
