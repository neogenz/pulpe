import { render } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { PaperProvider } from "react-native-paper";

import { ChoiceChip } from "./choice-chip";
import { TOUCH_TARGET } from "./theme";

it("answers over 48 dp though the pill is drawn lower", async () => {
  const view = await render(
    <PaperProvider>
      <ChoiceChip label="À pointer" onPress={jest.fn()} testID="chip" />
    </PaperProvider>,
  );

  const { hitSlop, style } = view.getByTestId("chip").props;
  const { minHeight } = StyleSheet.flatten(style);
  expect(minHeight + hitSlop.top + hitSlop.bottom).toBeGreaterThanOrEqual(
    TOUCH_TARGET,
  );
});
