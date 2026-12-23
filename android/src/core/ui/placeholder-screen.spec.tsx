import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { PlaceholderScreen } from "./placeholder-screen";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));

it("scrolls what it says when large text makes it taller than the screen", async () => {
  const view = await render(
    <PaperProvider>
      <PlaceholderScreen
        icon="link-variant"
        title="Titre"
        hint="Suite"
        action={{ label: "Agir", onPress: jest.fn() }}
      />
    </PaperProvider>,
  );

  const scrollAround = (text: string) => {
    let node = view.getByText(text).parent;
    while (node !== null && node.type !== "RCTScrollView") node = node.parent;
    return node;
  };
  const scroll = scrollAround("Suite");
  // `flex` would hold the content to the screen: nothing left to scroll.
  const content = StyleSheet.flatten(scroll?.props.contentContainerStyle);
  expect(content.flexGrow).toBe(1);
  expect(content).not.toHaveProperty("flex");
  expect(scrollAround("Agir")).toBeNull();
});
