import { render } from "@testing-library/react-native";
import { PaperProvider } from "react-native-paper";

import { TOUCH_TARGET } from "@/core/ui/theme";

import { CurrencyChip } from "./currency-picker";

it("answers over its own 48dp, not over a slop its anchor would clip", async () => {
  const view = await render(
    <PaperProvider>
      <CurrencyChip selected="CHF" onSelect={jest.fn()} />
    </PaperProvider>,
  );

  const chip = view.getByRole("button");
  expect(chip).toHaveStyle({ height: TOUCH_TARGET });
  expect(chip.props.hitSlop).toBeUndefined();
});
