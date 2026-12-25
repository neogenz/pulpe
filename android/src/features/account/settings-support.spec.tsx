import { fireEvent, render } from "@testing-library/react-native";
import { Linking } from "react-native";
import { PaperProvider } from "react-native-paper";

import SettingsScreen from "@/app/(main)/(tabs)/(home,budgets,goals,templates)/settings/index";
import { APP_URLS } from "@/core/ui/app-urls";

jest.mock("expo-router", () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useNavigation: () => ({ isFocused: () => true }),
}));
jest.mock("@expo/vector-icons/MaterialCommunityIcons", () => () => null);
jest.mock("@/core/system/whats-new-sheet", () => ({
  WhatsNewModal: () => null,
}));
jest.mock("@/core/system/whats-new-store", () => ({
  fetchLatestWhatsNew: jest.fn(),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/auth/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ user: { email: "max@example.com" }, signOut: jest.fn() }),
}));
jest.mock("@/core/observability/feature-flags", () => ({
  useFeatureFlag: () => false,
}));
jest.mock("@/core/observability/product-events", () => ({
  captureStoreReviewRequested: jest.fn(),
}));
jest.mock("@/core/ui/pull-to-refresh", () => ({
  usePullToRefresh: () => ({ refreshing: false, onRefresh: jest.fn() }),
}));
jest.mock("@/core/ui/screen-app-bar", () => ({
  ScreenAppBar: ({ children }: { children: React.ReactNode }) => children,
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
jest.mock("@/features/account/components/profile-sheet", () => ({
  ProfileSheet: () => null,
}));
jest.mock("@/features/feedback/components/feedback-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return { FeedbackSheet: () => <Text>feedback-sheet-open</Text> };
});
jest.mock("@/features/suggestion/components/suggestion-sheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    SuggestionSheet: ({ onSent }: { onSent: () => void }) => (
      <Text onPress={onSent}>suggestion-sheet-open</Text>
    ),
  };
});

async function open() {
  return await render(
    <PaperProvider>
      <SettingsScreen />
    </PaperProvider>,
  );
}

const SUPPORT_ROWS = [
  "settings-suggestion",
  "settings-faq",
  "settings-feedback",
  "settings-rate-app",
  "settings-whats-new",
];

it("lists the support rows with the suggestion first", async () => {
  const view = await open();

  const ids = view
    .getAllByTestId(/^settings-(suggestion|faq|feedback|rate-app|whats-new)$/)
    .map((node) => node.props.testID as string);

  expect([...new Set(ids)]).toEqual(SUPPORT_ROWS);
});

it("opens the suggestion sheet from its row", async () => {
  const view = await open();
  expect(view.queryByText("suggestion-sheet-open")).toBeNull();

  await fireEvent.press(view.getByTestId("settings-suggestion"));

  expect(view.getByText("suggestion-sheet-open")).toBeTruthy();
});

it("closes the suggestion sheet and says thanks once the message is sent", async () => {
  const view = await open();
  await fireEvent.press(view.getByTestId("settings-suggestion"));

  await fireEvent.press(view.getByText("suggestion-sheet-open"));

  expect(view.queryByText("suggestion-sheet-open")).toBeNull();
  expect(view.getByText("settings.suggestion.sent")).toBeTruthy();
});

it("still opens the feedback sheet from « Donner mon avis »", async () => {
  const view = await open();

  await fireEvent.press(view.getByTestId("settings-feedback"));

  expect(view.getByText("feedback-sheet-open")).toBeTruthy();
});

it("still opens the Play Store review from « Noter Pulpe »", async () => {
  const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  const view = await open();

  await fireEvent.press(view.getByTestId("settings-rate-app"));

  expect(openURL).toHaveBeenCalledWith(APP_URLS.playStoreReview);
});
