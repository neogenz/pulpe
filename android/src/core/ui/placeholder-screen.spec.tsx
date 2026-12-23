import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { PlaceholderScreen } from "./placeholder-screen";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  SafeAreaView: jest.requireActual("react-native").View,
}));

it("scrolls what it says when large text makes it taller than the screen", async () => {
  const view = await render(
    <PaperProvider>
      <PlaceholderScreen icon="link-variant" title="Titre" hint="Suite" />
    </PaperProvider>,
  );

  let node = view.getByText("Suite").parent;
  while (node !== null && node.type !== "RCTScrollView") node = node.parent;
  expect(node).not.toBeNull();
});
