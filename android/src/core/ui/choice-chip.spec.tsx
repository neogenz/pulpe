import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { ChoiceChip } from "./choice-chip";
import { TOUCH_TARGET } from "./theme";

it("answers over 48 dp even when the pill is drawn at 32", async () => {
  const view = await render(
    <PaperProvider>
      <ChoiceChip label="À pointer" onPress={jest.fn()} testID="chip" />
    </PaperProvider>,
  );

  const slop = view.getByTestId("chip").props.hitSlop;
  expect(32 + slop.top + slop.bottom).toBeGreaterThanOrEqual(TOUCH_TARGET);
});
