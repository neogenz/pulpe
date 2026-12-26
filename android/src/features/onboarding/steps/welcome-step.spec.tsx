import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { WelcomeStep } from "./welcome-step";

jest.mock("react-native-reanimated", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View },
    FadeInDown: { delay: () => undefined },
    useReducedMotion: () => true,
  };
});
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock("@/core/auth/google-sign-in", () => ({
  isGoogleSignInAvailable: true,
  signInWithGoogle: jest.fn(),
}));
jest.mock("@/core/system/system-store", () => ({
  useSystemStore: () => "ok",
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ locale: "fr", t: (key: string) => key }),
}));
jest.mock("@/core/observability/product-events", () => ({
  captureLoginFailed: jest.fn(),
  captureSignupStarted: jest.fn(),
}));
jest.mock("../onboarding-analytics", () => ({
  captureWelcomeViewed: jest.fn(),
}));
jest.mock("../onboarding-store", () => ({
  beginOnboarding: jest.fn(),
  configureSocialUser: jest.fn(),
}));

const INSETS = { top: 24, left: 0, right: 0, bottom: 48 };
const BRAND = 44;
const FULL_STAGE = 316;

/** The page once each part reported its height, and what is left to the illustration. */
async function welcome(sizes: {
  viewport: number;
  words: number;
  buttons: number;
}) {
  const view = await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 411, height: sizes.viewport },
        insets: INSETS,
      }}
    >
      <PaperProvider>
        <WelcomeStep />
      </PaperProvider>
    </SafeAreaProvider>,
  );
  for (const [testID, height] of [
    ["welcome-scroll", sizes.viewport],
    ["welcome-words", sizes.words],
    ["welcome-buttons", sizes.buttons],
  ] as const)
    await fireEvent(view.getByTestId(testID), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 411, height } },
    });
  const stage = view.queryByTestId("welcome-stage", {
    includeHiddenElements: true,
  });
  const stageHeight: number =
    stage === null ? 0 : StyleSheet.flatten(stage.props.style).height;
  return {
    view,
    stageHeight,
    linkBottom: INSETS.top + BRAND + stageHeight + sizes.words + sizes.buttons,
  };
}

// 411×731 dp with Google, the size of the CI's phone.
it.each([
  { fontScale: 1, words: 150, buttons: 240 },
  { fontScale: 1.3, words: 193, buttons: 245 },
])(
  "keeps the sign-in link above the system bar of a small phone at $fontScale",
  async ({ words, buttons }) => {
    const { stageHeight, linkBottom } = await welcome({
      viewport: 731,
      words,
      buttons,
    });

    expect(stageHeight).toBeGreaterThan(0);
    expect(linkBottom).toBeLessThanOrEqual(731 - INSETS.bottom);
  },
);

it("shows the illustration whole on a taller phone", async () => {
  const { stageHeight } = await welcome({
    viewport: 914,
    words: 150,
    buttons: 240,
  });

  expect(stageHeight).toBe(FULL_STAGE);
});

it("leaves the illustration out rather than under half its size", async () => {
  const { stageHeight } = await welcome({
    viewport: 731,
    words: 260,
    buttons: 255,
  });

  expect(stageHeight).toBe(0);
});

it("keeps the illustration's words at its own size, and lets the page's grow", async () => {
  const { view } = await welcome({ viewport: 914, words: 150, buttons: 240 });
  const isFixed = (text: string | RegExp) =>
    view.getByText(text, { includeHiddenElements: true }).props
      .allowFontScaling === false;

  for (const key of ["rent", "merchant", "pointed", "encrypted"])
    expect(isFixed(`onboarding.welcome.stickers.${key}`)).toBe(true);
  // The ring's own three: what is left, its figure, the sample month.
  for (const text of ["onboarding.ring.available", "2’590.50", /^CHF · /])
    expect(isFixed(text)).toBe(true);
  expect(isFixed("onboarding.welcome.title")).toBe(false);
});
