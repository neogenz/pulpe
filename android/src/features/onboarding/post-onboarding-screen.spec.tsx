import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import PostOnboardingScreen from "@/app/(main)/post-onboarding";

jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ replace: jest.fn() }),
}));
jest.mock("@/core/i18n/locale-store", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock("@/core/observability/product-events", () => ({
  captureOnboardingHandoffCompleted: jest.fn(),
}));
jest.mock("@/features/onboarding/onboarding-store", () => ({
  acknowledgeHandoff: jest.fn(),
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));

it("scrolls its last step into view when large text pushes it under the button", async () => {
  const view = await render(
    <PaperProvider>
      <PostOnboardingScreen />
    </PaperProvider>,
  );

  const scrollAround = (text: string) => {
    let node = view.getByText(text).parent;
    while (node !== null && node.type !== "RCTScrollView") node = node.parent;
    return node;
  };
  const scroll = scrollAround("main.handoff.future.description");
  // `flex` would hold the content to the screen: nothing left to scroll.
  expect(
    StyleSheet.flatten(scroll?.props.contentContainerStyle),
  ).not.toHaveProperty("flex");
  expect(scrollAround("main.handoff.start")).toBeNull();
});
