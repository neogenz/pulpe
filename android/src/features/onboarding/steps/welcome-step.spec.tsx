import { fireEvent, render } from "@testing-library/react-native";
import { StyleSheet, useWindowDimensions } from "react-native";
import { PaperProvider } from "react-native-paper";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { WelcomeStep } from "./welcome-step";

jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: jest.fn(),
}));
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
jest.mock("../components/onboarding-budget-ring", () => ({
  OnboardingBudgetRing: () => null,
}));

const INSETS = { top: 24, left: 0, right: 0, bottom: 48 };
const BRAND = 44;
const FULL_STAGE = 316;

/** The height left to the illustration once each part reported its own. */
async function stageHeight(sizes: {
  fontScale: number;
  viewport: number;
  words: number;
  buttons: number;
}) {
  jest.mocked(useWindowDimensions).mockReturnValue({
    width: 411,
    height: sizes.viewport,
    scale: 2.625,
    fontScale: sizes.fontScale,
  });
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
  const stage = view.getByTestId("welcome-stage", {
    includeHiddenElements: true,
  });
  return StyleSheet.flatten(stage.props.style).height as number;
}

it("gives larger text its room, so the sign-in link stays above the system bar", async () => {
  const sizes = { fontScale: 1.3, viewport: 731, words: 193, buttons: 245 };

  const stage = await stageHeight(sizes);

  const linkBottom = INSETS.top + BRAND + stage + sizes.words + sizes.buttons;
  expect(linkBottom).toBeLessThanOrEqual(sizes.viewport - INSETS.bottom);
});

it("keeps the illustration whole where the larger text fits beside it", async () => {
  expect(
    await stageHeight({
      fontScale: 1.3,
      viewport: 1000,
      words: 193,
      buttons: 245,
    }),
  ).toBe(FULL_STAGE);
});

it("moves nothing at the normal text size", async () => {
  expect(
    await stageHeight({
      fontScale: 1,
      viewport: 731,
      words: 150,
      buttons: 240,
    }),
  ).toBe(FULL_STAGE);
});

it("lets the page scroll rather than shrink the illustration to nothing", async () => {
  expect(
    await stageHeight({
      fontScale: 2,
      viewport: 731,
      words: 420,
      buttons: 420,
    }),
  ).toBeCloseTo(FULL_STAGE * 0.4);
});
